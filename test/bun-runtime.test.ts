import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createConnection, type AddressInfo } from 'node:net';
import { once } from 'node:events';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { evalCell, fixture, text, toolCall, type FixtureRun } from './fixture-provider.js';

const bash = (id: string, command: string, timeout?: number) => toolCall(id, 'bash', { command, timeout });
function result(run: FixtureRun, id: string, error = false) {
  const event = run.events.find(e => e.type === 'tool_execution_end' && e.toolCallId === id);
  assert.ok(event?.type === 'tool_execution_end', id);
  assert.equal(event.isError, error, JSON.stringify(event.result.content));
  return event.result.content.find(p => p.type === 'text')?.text.trim();
}

test('PH-27 in-process Bash strips launch IPC environment', { skip: process.platform === 'win32' }, async t => {
  const f = await fixture(t, { env: { NODE_CHANNEL_SERIALIZATION_MODE: 'foreign-probe', RETAINED_CANARY: 'legitimate' } });
  const inspect = 'printf "%s|%s|%s\n" "${NODE_CHANNEL_FD-unset}" "${NODE_CHANNEL_SERIALIZATION_MODE-unset}" "$RETAINED_CANARY"; ' +
    'node -e '+ JSON.stringify('if (process.env.NODE_CHANNEL_FD || process.env.NODE_CHANNEL_SERIALIZATION_MODE) process.exit(4); console.log("CHILD_OK")') + ' && printf NEXT';
  f.script(bash('direct', inspect + '; export RETAINED_CANARY=mutated'),
    evalCell('nested', 'print(await sh(' + JSON.stringify(inspect) + '))'),
    bash('slow', 'sleep 2', 0.1), bash('fresh', inspect), text('DONE'));
  const run = await f.run('Check exact launch metadata removal.', [], { env: { PILCROW_DIAGNOSTICS: '1' } });
  assert.equal(run.code, 0, run.stderr);
  assert.equal(result(run, 'direct'), 'unset|unset|legitimate\nCHILD_OK\nNEXT');
  assert.match(result(run, 'nested')!, /unset\|unset\|mutated\nCHILD_OK\nNEXT/);
  assert.match(result(run, 'slow', true)!, /timed out/);
  assert.equal(result(run, 'fresh'), 'unset|unset|legitimate\nCHILD_OK\nNEXT');
  const spans = run.stderr.split('\n').filter(l => l.startsWith('{')).map(l => JSON.parse(l));
  assert.equal(spans.filter(e => e.signal === 'span' && e.operation === 'bash.init' && e.outcome === 'success').length, 2);
  assert.ok(spans.some(e => e.signal === 'span' && e.operation === 'bash.run' && e.reason === 'timeout'));
  assert.doesNotMatch(run.stderr, /foreign-probe|legitimate|RETAINED_CANARY/);
});

test('PH-27 cancellation resets active but not idle Bash', { skip: process.platform === 'win32' }, async t => {
  const f = await fixture(t);
  f.script(bash('seed', 'retained=OK; false'),
    toolCall('eval-timeout', 'codemode', { language: 'js', code: 'await new Promise(r=>setTimeout(r,5000))', timeout: 0.35 }),
    bash('idle', 'printf "%s" "$retained"'), bash('active', 'sleep 2', 0.1),
    bash('reset', 'printf "%s" "${retained-gone}"'), text('DONE'));
  const run = await f.run('Observe shell state after Eval and Bash deadlines.');
  assert.equal(run.code, 0, run.stderr);
  result(run, 'seed', true);
  result(run, 'eval-timeout', true);
  assert.equal(result(run, 'idle'), 'OK');
  result(run, 'active', true);
  assert.equal(result(run, 'reset'), 'gone');
  assert.doesNotMatch(run.stderr, /"operation":"bash.init"/);
});

test('PH-28 the Bun build exposes the installed CLI without Node on PATH', { skip: process.platform === 'win32' }, async t => {
  const f = await fixture(t);
  const bin = join(f.root, 'only-bun');
  await mkdir(bin);
  const bun = spawnSync('bun', ['-e', 'console.log(process.execPath)'], { encoding: 'utf8' });
  assert.equal(bun.status, 0, bun.stderr);
  await symlink(bun.stdout.trim(), join(bin, 'bun'));
  await writeFile(join(f.cwd, '.env'), 'PILCROW_BUN_TEST_DOTENV=must-not-load\n');
  const opts = { env: { PATH: bin } };
  const help = await f.command(['--help'], opts);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /^pc - Pilcrow/m);
  const mcp = await f.command(['mcp', '--help'], opts);
  assert.equal(mcp.code, 0, mcp.stderr);
  assert.match(mcp.stdout, /pc mcp tools/);
  f.script(bash('bash', 'printf "%s" "${PILCROW_BUN_TEST_DOTENV-clean}"; value=42'),
    evalCell('eval', 'print(await sh(' + JSON.stringify('printf "%s" "$value"') + '))'), text('DONE'));
  const run = await f.run('Check the restricted PATH.', [], opts);
  assert.equal(run.code, 0, run.stderr);
  assert.equal(result(run, 'bash'), 'clean');
  assert.match(result(run, 'eval')!, /42/);
});


test('PH-28 Bun honors proxy bypass and idle timeout', async t => {
  let routed = 0;
  const proxy = createServer();
  proxy.on('connect', (req, downstream, head) => {
    routed++;
    const port = Number(req.url?.split(':').at(-1));
    const upstream = createConnection(port, '127.0.0.1', () => {
      downstream.write('HTTP/1.1 200 Connection established\r\n\r\n');
      if (head.length) upstream.write(head);
      downstream.pipe(upstream).pipe(downstream);
    });
    downstream.on('close', () => upstream.destroy());
    upstream.on('error', () => downstream.destroy());
  });
  proxy.listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  t.after(() => { proxy.close(); });
  const f = await fixture(t, { settings: { httpProxy: 'http://127.0.0.1:' + (proxy.address() as AddressInfo).port, httpIdleTimeoutMs: 200 } });
  for (const [bypass, count] of [['', 1], ['127.0.0.1', 1]] as const) {
    f.script(text('NETWORK_OK'));
    const run = await f.command([...f.modelArgs, '--no-session', '--print', '--', 'network'], { env: { no_proxy: bypass, NO_PROXY: bypass } });
    assert.equal(run.code, 0, run.stderr);
    assert.equal(run.stdout, 'NETWORK_OK\n');
    assert.equal(routed, count);
  }
  const stalled = createServer((req, res) => {
    req.resume(); req.on('end', () => { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write(': heartbeat\n\n'); });
  });
  stalled.listen(0, '127.0.0.1');
  await once(stalled, 'listening');
  t.after(() => { stalled.closeAllConnections(); stalled.close(); });
  await writeFile(join(f.agentDir, 'models.json'), JSON.stringify({ providers: { fixture: {
    baseUrl: 'http://127.0.0.1:' + (stalled.address() as AddressInfo).port + '/v1', api: 'openai-completions',
    apiKey: 'fixture-only', models: [{ id: 'probe', contextWindow: 16384, maxTokens: 1024 }],
  } } }));
  const failed = await f.command([...f.modelArgs, '--no-session', '--print', '--', 'stall'],
    { env: { no_proxy: '127.0.0.1', NO_PROXY: '127.0.0.1' }, timeout: 5000 });
  assert.equal(failed.code, 1, failed.stderr);
  assert.equal(failed.stdout, '');
  assert.match(failed.stderr, /timeout|timed out|terminated/i);
});
