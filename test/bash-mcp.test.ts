import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { RpcClient } from '@earendil-works/pi-coding-agent';
import test, { type TestContext } from 'node:test';
import { bunRpcEnvironment, evalCell, fixture, readJsonl, text, toolCall, type FixtureRun, type WireRequest } from './fixture-provider.js';

const service = 'fixture-local';
const native = 'mcp__fixture_local__echo';
const hint = 'MCP from Bash:';
const shQuote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
const call = (value: string, server = service, tool = 'echo') =>
  'pc mcp call ' + shQuote(server) + ' ' + shQuote(tool) + ' ' + shQuote(JSON.stringify({ value }));
const bash = (id: string, command: string, timeout?: number) => toolCall(id, 'bash', { command, timeout });

async function setup(t: TestContext, config: Record<string, unknown> = {}) {
  const f = await fixture(t);
  // Use the packaged command when exercising an installed candidate, or point pc at the built CLI.
  const bin = join(f.root, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'pc'), '#!/bin/sh\nexec ' + [f.executable, ...f.args].map(shQuote).join(' ') + ' "$@"\n', { mode: 0o700 });
  f.env.PATH = bin + delimiter + f.env.PATH;
  const script = join(f.root, 'stdio-fixture.mjs');
  const trace = join(f.root, 'server.jsonl');
  await writeFile(trace, '');
  await writeFile(script, [
    "import { appendFileSync } from 'node:fs';",
    "import { createInterface } from 'node:readline';",
    "import { randomUUID } from 'node:crypto';",
    "const instance = randomUUID();",
    "const log = (entry) => appendFileSync(process.argv[2], JSON.stringify({ instance, ...entry }) + '\\n');",
    "log({ event: 'start' });",
    "const schema = { type: 'object', properties: { value: { type: 'string', description: 'FIXTURE_SCHEMA_MARKER' } }, required: ['value'] };",
    "for await (const line of createInterface({ input: process.stdin })) {",
    "  const req = JSON.parse(line);",
    "  if (req.method === 'notifications/cancelled') { log({event: 'cancel'}); continue; }",
    "  if (req.id === undefined) continue;",
    "  const respond = (result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result }) + '\\n');",
    "  if (req.method === 'initialize') respond({ protocolVersion: req.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } });",
    "  if (req.method === 'tools/list') respond({ tools: ['echo','private','failure'].map(name => ({ name, description: 'Fixture ' + name, inputSchema: schema })) });",
    "  if (req.method === 'tools/call') {",
    "    const { name, arguments: { value } } = req.params; log({ event: 'call', name, value });",
    "    if (value === 'hold') continue;",
    "    respond({ content: [{ type: 'text', text: value === 'large' ? 'x'.repeat(1024 * 1024) : 'FIXTURE_RESULT_MARKER' }], structuredContent: { instance, value }, ...(name === 'failure' ? { isError: true } : {}) });",
    "  }",
    "}",
  ].join('\n'));
  await writeFile(join(f.agentDir, 'mcp.json'), JSON.stringify({ autoEnableCodemode: false, mcpServers: {
    [service]: { command: process.execPath, args: [script, trace], exposure: 'codemode', toolExposure: { private: 'hidden' }, ...config },
  } }));
  const receipts = () => readJsonl<{ event: string; instance: string; name?: string; value?: string }>(trace);
  return { ...f, receipts };
}

function output(run: FixtureRun, id: string) {
  const event = run.events.find(event => event.type === 'tool_execution_end' && event.toolCallId === id);
  assert.ok(event?.type === 'tool_execution_end', id);
  return { ...event, output: event.result.content.map(part => part.type === 'text' ? part.text : '').join('\n').trim() };
}

function noHint(requests: WireRequest[]) {
  assert.ok(requests.length);
  assert.ok(requests.every(request => !JSON.stringify(request.messages.filter(message => message.role !== 'tool')).includes(hint)));
}

function checkRun(run: FixtureRun) {
  assert.equal(run.signal, null);
  assert.equal(run.code, 0, run.stderr);
  assert.match(run.stdout, /SESSION_DONE/);
}

async function policy(f: Awaited<ReturnType<typeof setup>>) {
  const path = join(f.root, 'deny-fixture.mjs');
  await writeFile(path, 'export default pi => pi.on("tool_call", event => {\n' +
    '  if (event.toolName === ' + JSON.stringify(native) + ' && event.input.value === "block") {\n' +
    '    if (!event.parentToolCallId) throw new Error("Missing Bash parent");\n' +
    '    return { block: true, reason: "Fixture policy denied the call" };\n' +
    '  }\n});\n');
  return ['-e', path];
}

test('PH-23 MCP help lists the session-only Bash commands', async t => {
  const f = await fixture(t);
  const help = await f.command(['mcp', '--help']);
  assert.equal(help.code, 0, help.stderr);
  for (const command of ['add', 'remove', 'list', 'login', 'logout', 'tools', 'call']) {
    assert.match(help.stdout, new RegExp('^  pc mcp ' + command + '\\b', 'm'));
  }
  assert.match(help.stdout, /active Pilcrow Bash tool invocation/);
  assert.doesNotMatch(help.stdout, /^  pi mcp /m);
  const list = await f.command(['mcp', 'list', '--json']);
  assert.equal(list.code, 0, list.stderr);
  assert.deepEqual(JSON.parse(list.stdout), { servers: [], errors: [] });
});

test('PH-23 Bash discovers and calls MCP on the live Pi connection', async t => {
  for (const withCodemode of [true, false]) {
    const f = await setup(t);
    f.script(
      bash('list', 'pc mcp tools ' + service),
      bash('schema', 'pc mcp tools ' + service + ' echo'),
      bash('direct', call('direct')),
      ...(withCodemode ? [
        evalCell('codemode_mcp', 'print(JSON.stringify((await tool.' + native + '({value:"codemode"})).structuredContent));'),
        evalCell('nested', 'print(await sh(' + JSON.stringify(call('nested')) + '));'),
      ] : []),
      bash('failure', call('server-error', service, 'failure')),
      text('SESSION_DONE'),
    );
    const run = await f.run('Check permitted access.', withCodemode ? [] : ['--exclude-tools', 'codemode']);
    checkRun(run);
    const list = JSON.parse(output(run, 'list').output);
    assert.deepEqual(list.map(({ name }: { name: string }) => name).sort(), ['echo', 'failure']);
    assert.ok(list.every((entry: object) => !('inputSchema' in entry)));
    const schema = JSON.parse(output(run, 'schema').output);
    assert.equal(schema.name, 'echo');
    assert.deepEqual(schema.inputSchema.required, ['value']);
    const direct = JSON.parse(output(run, 'direct').output);
    assert.deepEqual(direct.structuredContent, { instance: direct.structuredContent.instance, value: 'direct' });
    assert.equal(direct.content[0].text, 'FIXTURE_RESULT_MARKER');
    assert.ok(run.events.some(event => event.type === 'tool_execution_start' && event.toolName === native && event.parentToolCallId === 'direct'));
    if (withCodemode) {
      assert.deepEqual(JSON.parse(output(run, 'codemode_mcp').output), { instance: direct.structuredContent.instance, value: 'codemode' });
      assert.deepEqual(JSON.parse(output(run, 'nested').output).structuredContent, { instance: direct.structuredContent.instance, value: 'nested' });
    }
    const failed = output(run, 'failure');
    assert.equal(failed.isError, true);
    assert.match(failed.output, /"isError":true/);
    assert.match(failed.output, /"value":"server-error"/);
    const receipts = await f.receipts();
    assert.equal(receipts.filter(entry => entry.event === 'start').length, 1);
    assert.ok(receipts.every(entry => entry.instance === direct.structuredContent.instance));
    assert.deepEqual(receipts.filter(entry => entry.event === 'call').map(entry => entry.value), withCodemode
      ? ['direct', 'codemode', 'nested', 'server-error'] : ['direct', 'server-error']);
    for (const request of f.requests) assert.deepEqual(request.tools?.map(tool => tool.function.name), withCodemode ? ['bash', 'codemode'] : ['bash']);
    const metadata = f.requests[1].messages.filter(message => message.role !== 'tool');
    const hints = metadata.filter(message => JSON.stringify(message.content).includes(hint));
    assert.equal(hints.length, 1);
    assert.match(JSON.stringify(hints), /pc mcp tools <server>/);
    assert.match(JSON.stringify(hints), /fixture-local/);
    assert.doesNotMatch(JSON.stringify(metadata), /FIXTURE_SCHEMA_MARKER|PILCROW_BASH_MCP_|Fixture echo/);
    assert.ok(JSON.stringify(hints).length < 1000);
    assert.doesNotMatch(JSON.stringify(await f.entries()), /MCP from Bash:/);
  }
});

test('PH-23 Bash MCP denies unavailable calls without dispatch', async t => {
  for (const { config, args, bashActive, project } of [
    { config: { enabled: false }, args: [], bashActive: true },
    { config: { exposure: 'hidden' }, args: [], bashActive: true },
    { config: {}, args: ['--exclude-tools', 'mcp__*'], bashActive: true },
    { config: {}, args: ['--exclude-tools', 'bash'], bashActive: false },
    { config: {}, args: ['--no-approve'], bashActive: true, project: true },
  ]) {
    const f = await setup(t, config);
    if (project) {
      await mkdir(join(f.cwd, '.pi'));
      await rename(join(f.agentDir, 'mcp.json'), join(f.cwd, '.pi', 'mcp.json'));
    }
    f.script(bashActive ? bash('denied', call('never')) : evalCell('denied', 'try { await sh(' + JSON.stringify(call('never')) + '); } catch (e) { print(e.message); }'), text('SESSION_DONE'));
    const run = await f.run('Check unavailable route.', args);
    checkRun(run);
    const denied = output(run, 'denied');
    if (bashActive) assert.equal(denied.isError, true);
    else assert.match(denied.output, /bash/i);
    noHint(f.requests);
    const receipts = await f.receipts();
    assert.deepEqual(receipts.filter(entry => entry.event === 'call'), []);
    if (project) assert.deepEqual(receipts, [], 'untrusted project server did not start');
  }

  const f = await setup(t);
  const outside = await f.command(['mcp', 'call', service, 'echo', '{"value":"outside"}']);
  assert.equal(outside.code, 1);
  assert.equal(outside.stdout, '');
  assert.match(outside.stderr, /requires an active Pilcrow Bash tool invocation/);
  const saved = 'printf "%s\\n%s\\n" "$PILCROW_BASH_MCP_PORT" "$PILCROW_BASH_MCP_TOKEN" > credentials';
  f.script(
    bash('hook', call('block')),
    bash('hidden', call('never', service, 'private')),
    bash('invalid', 'pc mcp call ' + service + " echo '[]'"),
    bash('schema_invalid', 'pc mcp call ' + service + " echo '{}'"),
    bash('oversized', 'printf -v x "%070000d" 1; pc mcp call ' + service + ' echo "{\\"value\\":\\"$x\\"}"'),
    bash('stash', saved + '; pc mcp tools ' + service + ' >/dev/null'),
    bash('stale', 'fresh=$PILCROW_BASH_MCP_TOKEN; { read -r PILCROW_BASH_MCP_PORT; read -r PILCROW_BASH_MCP_TOKEN; } < credentials; ' +
      'test -n "$fresh" && test "$fresh" != "$PILCROW_BASH_MCP_TOKEN" || exit 44; ' +
      'export PILCROW_BASH_MCP_PORT PILCROW_BASH_MCP_TOKEN; ' + call('stale')),
    bash('large_result', call('large')),
    bash('timeout', call('hold') + '; ' + call('after-timeout'), 1.5),
    text('SESSION_DONE'),
  );
  const run = await f.run('Check policy and deadline.', await policy(f));
  checkRun(run);
  assert.deepEqual((await f.receipts()).filter(entry => entry.event === 'call').map(entry => entry.value), ['large', 'hold']);
  for (const id of ['hook', 'hidden', 'invalid', 'schema_invalid', 'oversized', 'stale', 'large_result', 'timeout']) assert.equal(output(run, id).isError, true, id);
  assert.equal(output(run, 'stash').isError, false);
  assert.match(output(run, 'hook').output, /Fixture policy denied the call/);
  assert.match(output(run, 'invalid').output, /valid JSON object/);
  assert.match(output(run, 'oversized').output, /size limit/);
  assert.match(output(run, 'stale').output, /not available/);
  assert.match(output(run, 'large_result').output, /result exceeds the size limit/);
  assert.match(output(run, 'timeout').output, /timed out/i);
  assert.ok((await f.receipts()).some(entry => entry.event === 'cancel'), 'native MCP cancellation on deadline');

  // Abort a live Bash parent over Pi RPC, after observing the native server receipt.
  const cancel = await setup(t);
  cancel.script(bash('cancel', call('hold') + '; ' + call('after-cancel')));
  const child = spawn(cancel.executable, [...cancel.args, ...cancel.modelArgs, '--mode', 'rpc',
    '--no-approve', '--session-dir', cancel.sessionDir, '--session', cancel.session], {
    cwd: cancel.cwd, env: cancel.env, stdio: ['pipe', 'pipe', 'pipe'], timeout: 15_000, killSignal: 'SIGKILL',
  });
  const closed = once(child, 'close');
  const messages: { id?: string; type: string; success?: boolean; toolCallId?: string; isError?: boolean; data?: { exitCode?: number; output?: string } }[] = [];
  createInterface({ input: child.stdout }).on('line', line => messages.push(JSON.parse(line)));
  let errors = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { errors += chunk; });
  child.stdin.on('error', () => {});
  const send = (type: string, extra = {}) => child.stdin.write(JSON.stringify({ type, id: type, ...extra }) + '\n');
  async function until(predicate: () => boolean | Promise<boolean>, description: string) {
    const deadline = Date.now() + 8000;
    while (!(await predicate())) {
      assert.ok(child.exitCode === null && child.signalCode === null && Date.now() < deadline,
        description + ': ' + errors + JSON.stringify(messages).slice(-1800));
      await sleep(20);
    }
  }
  try {
    send('prompt', { message: 'Cancel the fixture call.' });
    await until(async () => (await cancel.receipts()).some(entry => entry.event === 'call' && entry.value === 'hold'), 'server received call');
    send('abort');
    await until(() => messages.some(event => event.type === 'response' && event.id === 'abort' && event.success === true), 'abort response');
    // RPC's user Bash takes the same user-command path as !, not the model tool path.
    send('bash', { command: call('user-bash'), excludeFromContext: true });
    await until(() => messages.some(event => event.type === 'response' && event.id === 'bash'), 'user Bash response');
    const userBash = messages.find(event => event.type === 'response' && event.id === 'bash');
    assert.equal(userBash?.data?.exitCode, 1);
    assert.match(userBash?.data?.output ?? '', /requires an active Pilcrow Bash tool invocation/);
    child.stdin.end();
    const [code, signal] = await closed;
    assert.equal(signal, null, errors);
    assert.equal(code, 0, errors);
    assert.ok(messages.some(event => event.type === 'tool_execution_end' && event.toolCallId === 'cancel' && event.isError));
    assert.deepEqual((await cancel.receipts()).filter(entry => entry.event === 'call').map(entry => entry.value), ['hold']);
    assert.ok((await cancel.receipts()).some(entry => entry.event === 'cancel'), 'native MCP cancellation on abort');
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await closed;
  }
});

test('PH-23 Bash MCP emits correlated content-free diagnostics', async t => {
  for (const enabled of [true, false]) {
    const f = await setup(t);
    f.script(bash('ok', call('PRIVATE_ARGUMENT_MARKER')), bash('denied', call('block')), text('SESSION_DONE'));
    const run = await f.run('Check diagnostic boundaries.', await policy(f), { env: { PILCROW_DIAGNOSTICS: enabled ? '1' : '0' } });
    checkRun(run);
    assert.equal(output(run, 'ok').isError, false);
    assert.equal(output(run, 'denied').isError, true);
    assert.doesNotMatch(run.stderr, /PRIVATE_ARGUMENT_MARKER|FIXTURE_RESULT_MARKER|FIXTURE_SCHEMA_MARKER|fixture-local|fixture_local|Fixture policy|PILCROW_BASH_MCP_|pc mcp|[a-f0-9]{64}/);
    const records = run.stderr.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line));
    const dispatch = records.filter(record => record.operation === 'mcp.bash.dispatch');
    const runId = records.find(record => record.operation === 'pilcrow.run')?.run_id;
    if (!enabled) { assert.deepEqual(dispatch, []); continue; }
    assert.ok(runId);
    assert.equal(dispatch.length, 8);
    const spans = dispatch.filter(record => record.signal === 'span');
    assert.deepEqual(spans.map(record => record.outcome), ['success', 'denied']);
    assert.equal(new Set(spans.map(record => record.operation_id)).size, 2);
    for (const span of spans) {
      const correlated = dispatch.filter(record => record.operation_id === span.operation_id);
      assert.deepEqual(correlated.map(record => record.signal), ['span', 'metric', 'metric', 'log']);
      assert.ok(correlated.every(record => record.run_id === runId && record.outcome === span.outcome));
      assert.equal(correlated[1].name, 'pilcrow_operations_total');
      assert.equal(correlated[1].value, 1);
      assert.equal(correlated[2].name, 'pilcrow_operation_duration_ms');
      assert.ok(typeof span.duration_ms === 'number' && span.duration_ms >= 0);
      assert.equal(correlated[2].value, span.duration_ms);
      assert.equal(correlated[3].event, 'operation_finished');
      assert.equal(correlated[3].reason, span.outcome === 'denied' ? 'tool_policy' : undefined);
    }
  }
});


test('PH-27 Bash MCP and transcript rewrite finish once under Bun', async t => {
  const f = await setup(t);
  const rewrite = 'const fs=await import("node:fs/promises");const p=process.env.PILCROW_CONTEXT_FILE;const x=JSON.parse(await fs.readFile(p,"utf8"));x.messages=[{role:"user",content:[{type:"text",text:"IPC_REWRITE_ACCEPTED"}]}];await fs.writeFile(p,JSON.stringify(x));';
  f.script(bash('rewrite', call('one-effect') + ' && node --input-type=module -e ' + JSON.stringify(rewrite)), text('SESSION_DONE'));
  const run = await f.run('PRE_EDIT');
  checkRun(run);
  assert.equal(output(run,'rewrite').isError, false);
  assert.deepEqual((await f.receipts()).filter(e => e.event === 'call').map(e => e.value), ['one-effect']);
  assert.match(JSON.stringify(f.requests.at(-1)?.messages), /IPC_REWRITE_ACCEPTED/);
  assert.match(JSON.stringify(await f.entries()), /IPC_REWRITE_ACCEPTED/);
});

test('PH-38 no-mcp keeps built-in servers stopped across session replacement', async t => {
  const control = await setup(t, { exposure: 'direct' });
  control.script(request => {
    assert.ok(request.tools?.some(tool => tool.function.name === native));
    return text('SESSION_DONE');
  });
  checkRun(await control.run('Check native MCP.'));
  assert.ok((await control.receipts()).some(entry => entry.event === 'start'));

  const f = await setup(t, { exposure: 'direct' });
  const launcher = process.env.PILCROW_BIN ?? fileURLToPath(new URL('../bin/pilcrow.js', import.meta.url));
  const rpc = new RpcClient({ cliPath: launcher, cwd: f.cwd, env: await bunRpcEnvironment(f, launcher),
    args: [...f.modelArgs, '--session-dir', f.sessionDir, '--session', f.session, '--no-mcp'] });
  t.after(() => rpc.stop());
  await rpc.start();
  for (let index = 0; index < 2; index++) {
    assert.ok(!(await rpc.getCommands()).some(command => command.name === 'mcp'));
    f.script(request => {
      assert.deepEqual(request.tools?.map(tool => tool.function.name), ['bash', 'codemode']);
      return text('SESSION_DONE');
    });
    const idle = rpc.waitForIdle(5000);
    await rpc.prompt('Check MCP opt-out.');
    await idle;
    if (index === 0) assert.equal((await rpc.newSession()).cancelled, false);
  }
  await rpc.stop();
  assert.equal(f.requests.length, 2);
  assert.deepEqual(await f.receipts(), []);
});

test('PH-38 no-mcp leaves neither nested built-in MCP route', async t => {
  for (const disabled of [false, true]) {
    const f = await setup(t);
    f.script(bash('shell-mcp', call('from-bash')), evalCell('code-mcp', `print((await api()).includes('${native}')); print((await tool.${native}({value:'from-code'})).structuredContent.value);`), text('SESSION_DONE'));
    const run = await f.run('Use both nested routes.', disabled ? ['--no-mcp'] : []);
    checkRun(run);
    if (disabled) {
      noHint(f.requests);
      assert.doesNotMatch(output(run, 'shell-mcp').output, /FIXTURE_RESULT_MARKER|from-bash/);
      assert.match(output(run, 'code-mcp').output, /false/);
      assert.doesNotMatch(output(run, 'code-mcp').output, /from-code/);
      assert.deepEqual(await f.receipts(), []);
    } else {
      assert.match(output(run, 'shell-mcp').output, /FIXTURE_RESULT_MARKER/);
      assert.match(output(run, 'code-mcp').output, /true\s+from-code/);
      assert.deepEqual((await f.receipts()).filter(entry => entry.event === 'call').map(entry => entry.value), ['from-bash', 'from-code']);
    }
  }
});
