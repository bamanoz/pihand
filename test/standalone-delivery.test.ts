import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import test, { type TestContext } from 'node:test';
import { fixture, evalCell, text, toolCall } from './fixture-provider.js';

const archive = process.env.PILCROW_STANDALONE_ARCHIVE;
const targets: Record<string, string> = { 'darwin-arm64': 'darwin-arm64', 'linux-arm64': 'linux-arm64-gnu' };
const target = targets[`${process.platform}-${process.arch}`];
const absent = !archive && 'exact standalone archive not selected';

async function candidate(t: TestContext, hidePython = false) {
  assert.ok(archive && target, 'Select an archive on its native target');
  if (process.platform === 'linux') assert.ok((process.report.getReport() as { header: { glibcVersionRuntime?: string } }).header.glibcVersionRuntime, 'Linux target requires glibc');
  const source = await realpath(archive);
  const build = JSON.parse(await readFile(source + '.json', 'utf8'));
  assert.equal(build.target, target);
  assert.equal(resolve(dirname(source), build.artifact), source);
  assert.ok(['candidate', 'preview'].includes(build.mode));
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(source)) hash.update(chunk);
  assert.equal(hash.digest('hex'), build.sha256);
  const f = await fixture(t);
  const install = join(f.root, 'extracted archive with spaces');
  const path = join(f.root, 'isolated executable path');
  await Promise.all([mkdir(install), mkdir(path)]);
  const unpack = spawnSync('tar', ['-xf', source, '-C', install], { encoding: 'utf8', timeout: 60_000 });
  assert.equal(unpack.status, 0, unpack.error?.message ?? unpack.stderr);
  const executable = join(install, 'pc');
  // OMP also probes Xcode's Python on macOS, regardless of PATH.
  const candidateWrapper = hidePython && process.platform === 'darwin' ? {
    executable: '/usr/bin/sandbox-exec', args: ['-p', String.raw`(version 1) (allow default) (deny process-exec (regex #"/python([0-9.]*)?$"))`],
  } : undefined;
  const app = await fixture(t, { candidate: executable, candidateWrapper, env: { PATH: path, VIRTUAL_ENV: '',
  } });
  const canary = join(app.agentDir, 'existing-profile-canary.txt');
  await writeFile(canary, 'original profile data\n');
  return { app, build, canary, install };
}
const bash = (id: string, value: string) => toolCall(id, 'bash', { command: `printf ${value}` });
const py = (id: string) => toolCall(id, 'codemode', { language: 'py', code: 'print(6 * 7)' });
type App = Awaited<ReturnType<typeof fixture>>;
const result = (app: App, id: string): string | undefined => {
  const message = app.requests.flatMap(r => r.messages).find(m => m.role === 'tool' && m.tool_call_id === id);
  return message?.role === 'tool' ? message.content : undefined;
};
const flags = (app: App) => [...app.modelArgs, '--session-dir', app.sessionDir, '--session', app.session];

async function rpc(t: TestContext, app: App) {
  const child = spawn(app.executable, [...flags(app), '--mode', 'rpc'], { cwd: app.cwd, env: app.env, stdio: 'pipe', timeout: 15_000 });
  const closed = once(child, 'close');
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill(); await closed; });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
  async function until(type: string, id?: string) {
    for (;;) {
      const line = await lines.next();
      assert.ok(!line.done, stderr);
      const value = JSON.parse(line.value);
      if (value.type === type && (!id || value.id === id)) return value;
    }
  }
  child.stdin.write(JSON.stringify({ type: 'prompt', id: 'standalone-rpc', message: 'RPC_PROMPT' }) + '\n');
  assert.equal((await until('response', 'standalone-rpc')).success, true);
  assert.match(JSON.stringify(await until('agent_end')), /RPC_ANSWER/);
  child.stdin.end();
  assert.deepEqual(await closed, [0, null], stderr);
}

test('PH-33 extracted standalone runs a retained session without external runtimes', { skip: absent }, async t => {
  const { app, build, canary } = await candidate(t);
  for (const flag of ['--version', '-v']) {
    const run = await app.command([flag]);
    assert.deepEqual([run.code, run.stdout.trim(), run.stderr], [0, build.version, '']);
  }
  const help = await app.command(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /^pc - Pilcrow\b/m);
  for (const args of [['__pilcrow_worker_v1', 'eval'], ['__pilcrow_supervised_v1', '00000000-0000-0000-0000-000000000000']]) {
    const denied = await app.command(args);
    assert.equal(denied.code, 1, denied.stderr);
    assert.match(denied.stderr, /Invalid internal (worker|supervisor) invocation/);
  }
  app.script(bash('bash', 'STANDALONE_BASH'), evalCell('js', 'print(["bun","node","npm","pi","omp"].map(name => Bun.which(name))); print(6 * 7)'),
    text('ORIGINAL_ANSWER'), text('REOPEN_ANSWER'), text('PRINT_ANSWER'), text('RPC_ANSWER'));
  const initial = await app.run('ORIGINAL_PROMPT');
  assert.equal(initial.code, 0, initial.stderr);
  assert.equal(result(app, 'bash'), 'STANDALONE_BASH');
  assert.match(result(app, 'js') ?? '', /null,\s*null,\s*null,\s*null,\s*null[\s\S]*42/);
  const reopened = await app.run('REOPEN_PROMPT');
  assert.equal(reopened.code, 0, reopened.stderr);
  assert.match(JSON.stringify(app.requests.at(-1)), /ORIGINAL_PROMPT[\s\S]*ORIGINAL_ANSWER[\s\S]*REOPEN_PROMPT/);
  const print = await app.command([...flags(app), '--print', '--', 'PRINT_PROMPT']);
  assert.equal(print.code, 0, print.stderr);
  assert.equal(print.stdout.trim(), 'PRINT_ANSWER');
  await rpc(t, app);
  assert.equal(app.requests.length, 6);
  assert.match(JSON.stringify(app.requests.at(-1)), /RPC_PROMPT/);
  assert.equal(await readFile(canary, 'utf8'), 'original profile data\n');
});

test('PH-33 missing Python does not disable standalone Bash and JS', { skip: absent }, async t => {
  const { app } = await candidate(t, true);
  app.script(py('missing-py'), bash('bash-after-py', 'STILL_BASH'), evalCell('js-after-py', 'print(6 * 7)'), text('CONTINUED'));
  const run = await app.run('Use all three tools.');
  assert.equal(run.code, 0, run.stderr);
  assert.match(result(app, 'missing-py') ?? '', /Python unavailable: provide Python 3\.9\+/);
  assert.ok(run.events.some(e => e.type === 'tool_execution_end' && e.toolCallId === 'missing-py' && e.isError));
  assert.equal(result(app, 'bash-after-py'), 'STILL_BASH');
  assert.equal(result(app, 'js-after-py')?.trim(), '42');
  const python = process.env.PILCROW_STANDALONE_PYTHON_DIR;
  if (python) {
    const positive = (await candidate(t)).app;
    positive.script(py('available-py'), text('PYTHON_WORKS'));
    const run = await positive.run('Explicit interpreter; same archive.', [], { env: { PATH: resolve(python) } });
    assert.equal(run.code, 0, run.stderr);
    assert.equal(result(positive, 'available-py')?.trim(), '42');
  }
});
