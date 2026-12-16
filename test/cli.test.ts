import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { fixture, text, toolCall } from './fixture-provider.js';

test('PH-01 top-level help uses pc and preserves the Pi profile override', async (t) => {
  const f = await fixture(t);
  for (const color of ['0', '1']) {
    const run = await f.command(['--help'], { env: { FORCE_COLOR: color } });
    assert.equal(run.code, 0, run.stderr);
    if (color === '1') assert.match(run.stdout, /\x1b\[[\d;]*mBuilt-in Tool Names:/);
    const help = run.stdout.replace(/\x1b\[[\d;]*m/g, '').replace(/\r\n/g, '\n');
    assert.match(help, /^pc - Pilcrow\b/m);
    assert.match(help, /^  pc \[options\]/m);
    assert.match(help, /^  pc mcp <command>/m);
    assert.match(help, /PI_CODING_AGENT_DIR/);
    assert.doesNotMatch(help, /^  (?:pi|ph|pilcrow) \[options\]/m);
    const toolNames = help.match(/^Built-in Tool Names:\n((?: {2}[^\n]+\n)+)/m)?.[1];
    assert.deepEqual(toolNames?.trim().split('\n').map(line => line.trim().split(/\s+/)[0]), ['bash', 'codemode']);
    assert.match(help, /^  pc --no-mcp --tools bash,codemode$/m);
    assert.match(help, /^  pc --tools bash,codemode,"mcp__radius__\*"$/m);
    assert.doesNotMatch(help, /Read-only mode|--tools read,|--tools \+codemode/);
  }
});

const manifest = async () => JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));

test('PH-19 Bun entry reports the package version without starting workers', async (t) => {
  const f = await fixture(t);
  const path = join(f.root, 'empty-path');
  await mkdir(path);
  const bun = spawnSync('bun', ['-e', 'console.log(process.execPath)'], { encoding: 'utf8' });
  assert.equal(bun.status, 0, bun.stderr);
  const cli = new URL('../bin/pilcrow.js', import.meta.url);
  const expected = (await manifest()).version;
  for (const flag of ['--version', '-v']) {
    const run = spawnSync(bun.stdout.trim(), ['--no-env-file', fileURLToPath(cli), flag], {
      cwd: f.cwd, env: { ...f.env, PATH: path }, encoding: 'utf8', timeout: 4000,
    });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, expected + '\n');
    assert.equal(run.stderr, '');
  }
  assert.equal(f.requests.length, 0);
});

function assertVersionSignals(stderr: string, outcome: 'success' | 'error') {
  const records = stderr.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line));
  assert.deepEqual(records.map(r => r.signal), ['span', 'metric', 'metric', 'log']);
  assert.equal(new Set(records.map(r => r.run_id)).size, 1);
  assert.equal(new Set(records.map(r => r.operation_id)).size, 1);
  for (const r of records) {
    assert.equal(r.operation, 'cli.version');
    assert.equal(r.outcome, outcome);
    assert.ok(Object.keys(r).every(field => [
      'signal', 'operation', 'run_id', 'operation_id', 'outcome', 'reason', 'duration_ms', 'name', 'value', 'event',
    ].includes(field)));
  }
  assert.ok(records[0].duration_ms >= 0);
  assert.equal(records[1].name, 'pilcrow_operations_total');
  assert.equal(records[1].value, 1);
  assert.equal(records[2].name, 'pilcrow_operation_duration_ms');
  assert.equal(records[2].value, records[0].duration_ms);
  assert.equal(records[3].event, 'operation_finished');
  if (outcome === 'error') assert.equal(records[3].reason, 'invalid_manifest');
}

test('version diagnostics stay on stderr and correlate successful outcomes', async (t) => {
  const f = await fixture(t);
  const run = await f.command(['--version'], { env: { PILCROW_DIAGNOSTICS: '1' } });
  assert.equal(run.code, 0, run.stderr);
  assert.equal(run.stdout, (await manifest()).version + '\n');
  assertVersionSignals(run.stderr, 'success');
});

test('version diagnoses invalid package identity without leaking the manifest', async (t) => {
  const f = await fixture(t);
  const token = 'PRIVATE_VERSION_SENTINEL';
  await writeFile(join(f.cwd, 'package.json'), JSON.stringify({ type: 'module', name: '@bamanoz/pilcrow', version: token }));
  for (const file of ['bin/pilcrow.js', 'src/startup/version.js', 'src/startup/runtime-launch.js', 'src/diagnostics.js']) {
    await mkdir(join(f.cwd, 'dist', file.slice(0, file.lastIndexOf('/'))), { recursive: true });
    await copyFile(new URL('../' + file, import.meta.url), join(f.cwd, 'dist', file));
  }
  const result = spawnSync('bun', ['--no-env-file', join(f.cwd, 'dist/bin/pilcrow.js'), '-v'], {
    cwd: f.cwd, env: { ...f.env, PILCROW_DIAGNOSTICS: '1' }, encoding: 'utf8', timeout: 4000,
  });
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Cannot read a valid Pilcrow package version/);
  assert.ok(!result.stderr.includes(token));
  assertVersionSignals(result.stderr, 'error');
});

test('release installed pc runs Bash and Eval', async (t) => {
  const f = await fixture(t);
  if (process.env.PILCROW_RELEASE_SMOKE === '1') assert.ok(process.env.PILCROW_BIN, 'must use the installed entry point');
  f.script(
    request => {
      assert.deepEqual(request.tools?.map(t => t.function.name), ['bash', 'codemode']);
      return toolCall('release_bash', 'bash', { command: 'pilcrow_release_value=42; printf "bash:%s" "$pilcrow_release_value"' });
    },
    request => {
      assert.match(request.messages.find(m => m.tool_call_id === 'release_bash')?.content as string, /bash:42/);
      return toolCall('release_eval', 'codemode', { language: 'js', code: 'print(await sh(' + JSON.stringify('printf "eval:%s" "$pilcrow_release_value"') + '))' });
    },
    request => {
      assert.match(request.messages.find(m => m.tool_call_id === 'release_eval')?.content as string, /eval:42/);
      return text('release-smoke-ok');
    },
  );
  const run = await f.run('Verify Bash and Eval.', ['--no-approve', '--no-context-files']);
  assert.equal(run.code, 0, run.stderr);
  assert.equal(f.requests.length, 3);
  assert.ok(run.events.some(event => event.type === 'message_end' && event.message.role === 'assistant' &&
    event.message.content.some(block => block.type === 'text' && block.text.includes('release-smoke-ok'))),
  'expected the final assistant message');
});


test('PH-11 enables branded diagnostics only with the canonical opt-in', async t => {
  const f = await fixture(t);
  const former = ['PI', 'HAND', '_DIAGNOSTICS'].join('');
  for (const [env, enabled] of [
    [{ [former]: '1' }, false],
    [{ PILCROW_DIAGNOSTICS: '1', [former]: '0' }, true],
    [{ PILCROW_DIAGNOSTICS: '0', [former]: '1' }, false],
    [{ PILCROW_DIAGNOSTICS: '', [former]: '1' }, false],
  ] as const) {
    const run = await f.command(['--version'], { env });
    assert.equal(run.code, 0, run.stderr);
    assert.equal(run.stdout, (await manifest()).version + '\n');
    if (enabled) assertVersionSignals(run.stderr, 'success');
    else assert.equal(run.stderr, '');
  }
  f.script(text('DIAGNOSTICS_OK'));
  const run = await f.command([...f.modelArgs, '--no-session', '-p', '--', 'Check run diagnostics.'], { env: { PILCROW_DIAGNOSTICS: '1' } });
  assert.equal(run.code, 0, run.stderr);
  assert.equal(run.stdout, 'DIAGNOSTICS_OK\n');
  const records = run.stderr.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line));
  const signals = records.filter(record => record.operation === 'pilcrow.run');
  assert.deepEqual(signals.map(record => record.signal), ['span', 'metric', 'metric', 'log']);
  assert.equal(new Set(signals.map(record => record.run_id)).size, 1);
  assert.equal(new Set(signals.map(record => record.operation_id)).size, 1);
  assert.deepEqual(signals.filter(record => record.signal === 'metric').map(record => record.name),
    ['pilcrow_operations_total', 'pilcrow_operation_duration_ms']);
  const formerPrefix = ['pi', 'hand'].join('');
  assert.ok(records.every(record => !record.operation?.startsWith(formerPrefix) && !record.name?.startsWith(formerPrefix)));
});
