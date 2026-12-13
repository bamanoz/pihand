import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fixture, text, toolCall } from './fixture-provider.js';

type Fixture = Awaited<ReturnType<typeof fixture>>;
const windows = process.platform === 'win32';

// The pinned native PTY (ConPTY on Windows) drives the real launcher without
// replacing the platform, IPC transport or terminal detection in the product.
async function terminal(f: Fixture, args: string[], actions: [string, string][]) {
  const driver = join(f.root, 'drive-pty.mjs');
  await writeFile(driver, String.raw`
    const { PtySession } = await import(process.argv[2]);
    const { application, args, actions } = JSON.parse(process.argv[3]);
    const pty = new PtySession();
    let pending = '', i = 0;
    const result = await pty.startArgv({ application, args, cwd: process.cwd(), cols: 110, rows: 35, timeoutMs: 20000 }, (err,s) => {
      if (err) throw err;
      process.stdout.write(s);
      pending += s;
      const action = actions[i];
      if (action && pending.includes(action[0])) { pending = ''; i++; setTimeout(() => pty.write(action[1]), 250); }
    });
    process.stderr.write(JSON.stringify({ result, completed: i }) + '\n');
  `);
  const bun = spawnSync('bun', ['-e', 'console.log(process.execPath)'], { encoding: 'utf8' });
  assert.equal(bun.status, 0, bun.stderr);
  const module = import.meta.resolve('@oh-my-pi/pi-natives');
  const application = f.executable === 'bun' ? bun.stdout.trim() : f.executable;
  const proc = spawn(bun.stdout.trim(), ['--no-env-file', driver, module, JSON.stringify({ application, args: [...f.args,...args], actions })],
    { cwd: f.cwd, env: { ...f.env, PILCROW_DIAGNOSTICS: '1' }, stdio: ['ignore','pipe','pipe'], timeout: 24000 });
  let out = '', err = '';
  proc.stdout!.on('data', x => { out += x; });
  proc.stderr!.on('data', x => { err += x; });
  const [code] = await once(proc, 'close');
  assert.equal(code, 0, out + err);
  const settled = JSON.parse(err.trim());
  assert.equal(settled.completed, actions.length, out + err);
  assert.equal(settled.result.exitCode, 0, out + err);
  return out;
}

const launch = (f: Fixture) => [...f.modelArgs, '--approve', '--session-dir', f.sessionDir, '--session', f.session];
const stop: [string, string] = ['SUPERVISOR_FIXTURE_READY', '/quit\r'];

test('PH-29 Windows TTY alone starts one restart supervisor', async t => {
  const f = await fixture(t);
  f.script(text(stop[0]));
  const tty = await terminal(f, [...launch(f), '--', 'Start a terminal session'], [stop]);
  if (windows) {
    // One attach and one outer child-lifetime record share the same run ID.
    const spans = [...tty.matchAll(/"signal":"span","run_id":"([^"]+)"[^\r\n]+"operation":"supervisor.run"/g)];
    assert.equal(spans.length, 2, tty);
    assert.equal(spans[0][1], spans[1][1]);
  } else assert.doesNotMatch(tty, /supervisor\.run/);
  for (const flags of [['--help'], ['--version'], ['mcp', '--help'], ['--mode', 'rpc'], ['--print', '--', 'print'], ['--mode','json','--','json']]) {
    if (flags.includes('--print') || flags.includes('json')) f.script(text('HEADLESS'));
    const args = flags[0] === 'mcp' || flags.length === 1 ? flags : [...launch(f), ...flags];
    const run = await f.command(args, { env: { PILCROW_DIAGNOSTICS: '1' }, timeout: 5000 });
    assert.equal(run.code, 0, run.stderr);
    assert.doesNotMatch(run.stderr + run.stdout, /supervisor\.run/);
  }
});

test('PH-29 Windows restart reopens one durable session without replay', { skip: !windows && 'requires a real Windows ConPTY' }, async t => {
  const f = await fixture(t);
  const extension = join(f.root, 'session-check.mjs');
  const trace = join(f.root, 'restart-trace.jsonl');
  await writeFile(extension, `import { appendFileSync } from 'node:fs';
    export default pi => {
      const log = (event,ctx) => appendFileSync(${JSON.stringify(trace)}, JSON.stringify({event,pid: process.pid, parent: process.ppid,
        cwd: ctx.cwd, id: ctx.sessionManager.getSessionId(), file: ctx.sessionManager.getSessionFile(),
        ipc: process.env.NODE_CHANNEL_FD ?? process.env.NODE_CHANNEL_SERIALIZATION_MODE ?? null})+'\\n');
      pi.on('session_start', (_,ctx) => { log('start',ctx); if (ctx.sessionManager.getEntries().some(e => e.type === 'message')) ctx.ui.notify('SUPERVISOR_REPLACEMENT_READY', 'info'); });
      pi.on('session_shutdown', (_,ctx) => log('stop',ctx));
    };
  `);
  f.script(toolCall('seed', 'bash', { command: 'retained=old; printf "%s" "${NODE_CHANNEL_FD-clean}"' }), text(stop[0]),
    toolCall('fresh', 'bash', { command: 'printf "%s" "${retained-fresh}"' }), text('RESTART_VERIFIED'));
  const out = await terminal(f, [...launch(f), '--extension', extension, '--', 'ORIGINAL_RESTART_PROMPT'],
    [[stop[0], '/restart\r'], ['SUPERVISOR_REPLACEMENT_READY', 'POST_RESTART_CHECK\r'], ['RESTART_VERIFIED', '/quit\r']]);
  assert.match(out, /supervisor\.restart/);
  const rows = (await readFile(trace,'utf8')).trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(rows.map(x => x.event), ['start','stop','start','stop']);
  assert.notEqual(rows[0].pid, rows[2].pid);
  assert.equal(new Set(rows.map(x => x.parent)).size, 1);
  for (const key of ['cwd','id','file']) assert.equal(new Set(rows.map(x => x[key])).size, 1);
  assert.ok(rows.every(x => x.ipc === null));
  assert.equal(f.requests.length, 4);
  assert.match(JSON.stringify(f.requests.at(-1)), /fresh/);
  assert.equal(f.requests.at(-1)?.messages.filter(m => m.role === 'user' && JSON.stringify(m).includes('ORIGINAL_RESTART_PROMPT')).length, 1);
});
