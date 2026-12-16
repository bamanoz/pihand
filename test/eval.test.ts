import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import test from 'node:test';
import type { EvalDetails } from '../src/codemode/display.js';
import { evalCell, fixture, text, toolCall, type FixtureRun } from './fixture-provider.js';

const hasExpect = process.platform !== 'win32' && spawnSync('expect', ['-v']).status === 0;
const pty = { skip: !hasExpect && 'requires expect for a PTY' };
const call = (id: string, code: string, extra = {}) => toolCall(id, 'codemode', { language: 'js', code, ...extra });

async function installTools(f: Awaited<ReturnType<typeof fixture>>) {
  const path = join(f.root, 'eval-fixture.mjs');
  await writeFile(path, `export default pi => {
    const register = (name, execute) => pi.registerTool({
      name, label: name, description: 'Eval test tool', exposure: 'codemode',
      parameters: { type: 'object', properties: { note: { type: 'string' } } }, execute,
    });
    const value = { content: [{ type: 'text', text: 'NESTED_RESULT_PRIVATE' }], details: undefined };
    register('first_fixture', async () => value);
    register('structured_fixture', async () => ({ ...value, structuredContent: { score: 42 } }));
    register('denied_fixture', async () => { throw new Error('DENIED_FIXTURE_RAN'); });
    pi.on('tool_call', event => {
      if (event.toolName === 'denied_fixture') return { block: true, reason: 'Blocked by fixture policy' };
    });
    register('tick_fixture', async () => value);
    register('wait_fixture', async () => {
      await new Promise(resolve => setTimeout(resolve, 2200));
      return value;
    });
    register('fail_fixture', async () => ({ ...value, isError: true }));
  };`);
  return ['-e', path];
}

async function tui(f: Awaited<ReturnType<typeof fixture>>, args: string[], script: string, prompt: string, noColor = false) {
  const child = spawn('expect', ['-f', '-', '--', f.executable, ...f.args, ...f.modelArgs,
    '--no-approve', '--session-dir', f.sessionDir, '--session', f.session, ...args, '--', prompt], {
    cwd: f.cwd, env: { ...f.env, ...(noColor ? { NO_COLOR: '1' } : { FORCE_COLOR: '1', COLORTERM: 'truecolor' }) },
    stdio: ['pipe', 'pipe', 'pipe'], timeout: 20_000, killSignal: 'SIGKILL',
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', chunk => { output += chunk; });
  child.stdin.end(script);
  const [code, signal] = await once(child, 'close');
  assert.equal(signal, null, output);
  assert.equal(code, 0, stripVTControlCharacters(output).slice(-1800));
  return output;
}

const setup = String.raw`set timeout 8
set stty_init "rows 64 columns 58"
match_max -d 65536
spawn -noecho {*}$argv
proc see {needle} {
  expect {
    -exact $needle {}
    timeout { puts "missing: $needle"; exit 124 }
    eof { puts "ended before: $needle"; exit 125 }
  }
}
proc quit {} {
  after 250
  send -- "\003"
  after 80
  send -- "\003"
  expect { timeout { exit 126 } eof {} }
  exit [lindex [wait] 3]
}
`;

function providerResult(f: Awaited<ReturnType<typeof fixture>>, id: string, at = -1) {
  const result = f.requests.at(at)?.messages.find(message => message.role === 'tool' && message.tool_call_id === id);
  assert.ok(result?.role === 'tool', 'provider received ' + id);
  return result.content;
}

function assertDeclarations(f: Awaited<ReturnType<typeof fixture>>) {
  const declared = f.requests[0].tools;
  assert.deepEqual(declared?.map(tool => tool.function.name), ['bash', 'codemode']);
  const schema = (declared?.[1].function as { parameters?: { properties: Record<string, unknown> } }).parameters;
  assert.ok(schema);
  const { language } = schema.properties;
  const wireLanguage = JSON.stringify(language);
  const tokens = [...wireLanguage.matchAll(/"(js|py)"/g)].map(([, token]) => token);
  assert.deepEqual([...new Set(tokens)].sort(), ['js', 'py']);
  for (const request of f.requests) assert.deepEqual(request.tools, declared);
}

async function saved(f: Awaited<ReturnType<typeof fixture>>, id: string) {
  for (const entry of await f.entries()) {
    if (entry.type === 'message' && entry.message.role === 'toolResult' && entry.message.toolCallId === id) return entry.message;
  }
  assert.fail('No stored result for ' + id);
}

function outcome(run: FixtureRun, id: string) {
  const result = run.events.find(event => event.type === 'tool_execution_end' && event.toolCallId === id);
  assert.ok(result?.type === 'tool_execution_end', id);
  return result;
}

test('PH-18 renders a single live Eval row with native expansion and restores it on reopen', pty, async (t) => {
  const f = await fixture(t, { settings: { theme: 'dark', quietStartup: true } });
  const extension = await installTools(f);
  const script = [
    'const tools = await api();',
    'await tool.first_fixture({note: "NESTED_ARG_" + "PRIVATE"});',
    ...Array.from({ length: 7 }, () => 'await tool.tick_fixture({});'),
    'await tool.wait_fixture({});',
    '// CODE_PREVIEW_HIDDEN',
    'try { await tool.fail_fixture({}); } catch {}',
    'print("\\u001b[35mVISIBLE_OUTPUT_" + "HEAD\\u001b[0m");',
    'print("x".repeat(336) + "WRAPPED_OUTPUT_" + "TAIL");',
  ].join('\n');
  f.script(call('call_display', script, { title: 'Cell \x1b[31mdisplay\x1b[0m' }), text('DISPLAY_FINISHED'));
  const raw = await tui(f, extension, setup + String.raw`
see "running"
see "Elapsed 1."
see "DISPLAY_FINISHED"
after 250
puts "BEFORE_EXPAND"
send -- "\017"
see "WRAPPED_OUTPUT_TAIL"
quit
`, 'Run the display fixture.');
  // Inspect before and after the real native expand binding, not just presence in the full transcript.
  const [collapsed, expanded] = stripVTControlCharacters(raw).split('BEFORE_EXPAND');
  assert.match(collapsed, /codemode · JavaScript · Cell display/);
  assert.match(raw, /\x1b\[38;2;[^m]+mconst\x1b\[39m/);
  assert.doesNotMatch(raw, /\x1b\[(?:31|35)m/);
  assert.match(collapsed, /wait_fixture · running/);
  assert.match(collapsed, /wait_fixture · succeeded · \d+\.\ds/);
  assert.match(collapsed, /fail_fixture · failed · \d+ms/);
  assert.match(collapsed, /… \(2 more calls, ctrl\+o to expand\)/);
  assert.match(collapsed, /more code lines/);
  assert.match(collapsed, /more output lines/);
  assert.match(collapsed, /VISIBLE_OUTPUT_HEAD/);
  assert.match(collapsed, /Took \d+\.\ds/);
  assert.doesNotMatch(collapsed, /CODE_PREVIEW_HIDDEN|WRAPPED_OUTPUT_TAIL/);
  assert.match(expanded, /CODE_PREVIEW_HIDDEN/);
  assert.match(expanded, /first_fixture · succeeded/);
  assert.match(expanded, /WRAPPED_OUTPUT_TAIL/);
  assert.doesNotMatch(collapsed + expanded, /__pilcrow_api__|NESTED_(ARG|RESULT)_PRIVATE/);
  assertDeclarations(f);
  const output = '\x1b[35mVISIBLE_OUTPUT_HEAD\x1b[0m\n' + 'x'.repeat(336) + 'WRAPPED_OUTPUT_TAIL\n';
  assert.equal(providerResult(f, 'call_display'), output);
  const result = await saved(f, 'call_display');
  assert.equal(result.isError, false);
  assert.deepEqual((result.details as EvalDetails).calls.map(({ name, status }) => [name, status]), [
    ['first_fixture', 'succeeded'], ...Array.from({ length: 7 }, () => ['tick_fixture', 'succeeded']),
    ['wait_fixture', 'succeeded'], ['fail_fixture', 'failed'],
  ]);
  assert.doesNotMatch(JSON.stringify(result.details), /PRIVATE|note/);

  const before = await f.entries();
  f.script(text('REOPEN_FINISHED'));
  const reopened = stripVTControlCharacters(await tui(f, extension, setup + 'see "REOPEN_FINISHED"\nquit\n', 'Reopen.', true));
  assert.match(reopened, /codemode · JavaScript · Cell display/);
  assert.match(reopened, /fail_fixture · failed/);
  assert.match(reopened, /VISIBLE_OUTPUT_HEAD/);
  assert.match(reopened, /Took \d+\.\ds/);
  assert.doesNotMatch(reopened, /wait_fixture · running/);
  assert.deepEqual((await f.entries()).slice(0, before.length), before);
  assertDeclarations(f);

  // Simulate older on-disk results in the disposable fixture, leaving Pi's legacy data intact.
  await writeFile(f.session, (await f.entries()).map(entry => {
    if (entry.type === 'message' && entry.message.role === 'toolResult' && entry.message.toolCallId === 'call_display') {
      const message = { ...entry.message, details: undefined, durationMs: undefined };
      return JSON.stringify({ ...entry, message });
    }
    return JSON.stringify(entry);
  }).join('\n') + '\n');
  f.script(text('LEGACY_FINISHED'));
  const legacy = stripVTControlCharacters(await tui(f, extension, setup + 'see "LEGACY_FINISHED"\nquit\n', 'Read legacy history.', true));
  assert.match(legacy, /codemode · JavaScript · Cell display/);
  assert.match(legacy, /const tools = await api\(\)/);
  assert.match(legacy, /VISIBLE_OUTPUT_HEAD/);
  assert.doesNotMatch(legacy, /fail_fixture · failed|wait_fixture · succeeded|Took /);
  assertDeclarations(f);
});

test('PH-18 finalizes live activity when Escape cancels the Eval', pty, async (t) => {
  const f = await fixture(t, { settings: { theme: 'dark', quietStartup: true } });
  const extension = await installTools(f);
  f.script(evalCell('call_cancel', 'await tool.wait_fixture({});'));
  const raw = await tui(f, extension, setup + String.raw`
see "running"
send -- "\033"
see "cancelled"
after 2300
quit
`, 'Cancel the fixture cell.', true);
  const plain = stripVTControlCharacters(raw);
  assert.match(plain, /wait_fixture · running/);
  assert.match(plain, /wait_fixture · cancelled/);
  assert.doesNotMatch(plain, /wait_fixture · succeeded/);
  const result = await saved(f, 'call_cancel');
  assert.equal(result.isError, true);
  assert.deepEqual((result.details as EvalDetails).calls, [{ name: 'wait_fixture', status: 'cancelled' }]);
  assert.equal(f.requests.length, 1);
});

test('PH-18 bounds persisted activity and preserves shell failure, timeout and strict language tokens', async (t) => {
  const f = await fixture(t);
  const extension = await installTools(f);
  f.script(
    evalCell('call_shell', 'await api(); try { await sh("printf SHELL_PRIVATE; false"); } catch (error) { print("exit=" + error.exitCode); }'),
    evalCell('call_burst', 'await tool.first_fixture({}); for (let i=0; i<65; i++) await tool.tick_fixture({}); print("BATCH_DONE");'),
    call('call_timeout', 'globalThis.timeoutMarker = true; print("PARTIAL_PRIVATE"); await tool.wait_fixture({note: "ARG_PRIVATE"});', { timeout: 0.8 }),
    evalCell('call_reset', 'print(typeof globalThis.timeoutMarker);'),
    call('call_python', 'print("PYTHON_SHOULD_NOT_RUN")', { language: 'python' }),
    text('RUNTIME_FINISHED'),
  );
  const run = await f.run('Check Eval limits and outcomes.', extension, { env: { PILCROW_DIAGNOSTICS: '1' } });
  assert.equal(run.code, 0, run.stderr);
  assert.equal(f.requests.length, 6);
  assertDeclarations(f);
  const shell = outcome(run, 'call_shell');
  assert.equal(shell.isError, false, JSON.stringify(shell.result));
  assert.match(providerResult(f, 'call_shell'), /^exit=1\s*$/);
  assert.deepEqual((shell.result.details as EvalDetails).calls.map(({ name, status }) => [name, status]), [['bash', 'failed']]);
  const burst = outcome(run, 'call_burst');
  const bounded = burst.result.details as EvalDetails;
  assert.equal(bounded.calls.length, 64);
  assert.equal(bounded.omittedCalls, 2);
  assert.ok(bounded.calls.every(({ name, status }) => name === 'tick_fixture' && status === 'succeeded'));
  const updates = run.events.filter(event => event.type === 'tool_execution_update' && event.toolCallId === 'call_burst');
  assert.ok(updates.length >= 1 && updates.length < 65, 'burst updates should be coalesced');
  const timedOut = outcome(run, 'call_timeout');
  assert.equal(timedOut.isError, true);
  assert.deepEqual((timedOut.result.details as EvalDetails).calls, [{ name: 'wait_fixture', status: 'cancelled' }]);
  assert.match(providerResult(f, 'call_timeout'), /^PARTIAL_PRIVATE\s+Eval error: Timed out after 0\.8 seconds$/);
  assert.match(providerResult(f, 'call_reset'), /^undefined\s*$/);
  assert.equal(outcome(run, 'call_python').isError, true);
  assert.doesNotMatch(providerResult(f, 'call_python'), /^PYTHON_SHOULD_NOT_RUN\s*$/);
  assert.deepEqual((await saved(f, 'call_timeout')).details, timedOut.result.details);
  assert.doesNotMatch(run.stderr, /SHELL_PRIVATE|PARTIAL_PRIVATE|ARG_PRIVATE|timeoutMarker|BATCH_DONE|NESTED_RESULT_PRIVATE/);
  const events = run.stderr.trim().split('\n').map(line => JSON.parse(line) as Record<string, unknown>);
  const evalEvents = events.filter(event => event.operation === 'eval.run');
  assert.equal(new Set(evalEvents.map(event => event.run_id)).size, 1);
  assert.ok(evalEvents.every(event => event.language === 'js'));
  assert.equal(new Set(evalEvents.map(event => event.operation_id)).size, 4, 'invalid language never runs Eval');
  for (const status of ['success', 'error']) {
    const span = evalEvents.find(event => event.signal === 'span' && event.outcome === status);
    assert.ok(span && typeof span.duration_ms === 'number' && span.duration_ms >= 0);
    assert.equal(span.reason, status === 'error' ? 'timeout' : undefined);
    const correlated = evalEvents.filter(event => event.operation_id === span.operation_id);
    assert.deepEqual(correlated.map(event => event.signal), ['span', 'metric', 'metric', 'log']);
    assert.ok(correlated.every(event => event.run_id === span.run_id && event.outcome === status));
    assert.equal(correlated[1].name, 'pilcrow_operations_total');
    assert.equal(correlated[1].value, 1);
    assert.equal(correlated[2].name, 'pilcrow_operation_duration_ms');
    assert.equal(correlated[2].value, span.duration_ms);
    assert.equal(correlated[3].reason, span.reason);
    assert.equal(correlated[3].event, 'operation_finished');
  }
  f.script(evalCell('call_off', 'print("QUIET")'), text('QUIET_FINISHED'));
  const quiet = await f.run('Check diagnostics off.', extension);
  assert.equal(quiet.code, 0, quiet.stderr);
  assert.equal(quiet.stderr, '');
  assert.equal(outcome(quiet, 'call_off').isError, false);
});


const py = (id: string, code: string, extra = {}) => call(id, code, { ...extra, language: 'py' });
const hasPython = spawnSync('python3', ['-c', 'import sys; sys.exit(sys.version_info < (3, 9))']).status === 0;
const pyOnly = { skip: !hasPython && 'requires Python 3.9+' };

test('PH-18 retains Python state, bridges shared tools, and resets only Python on timeout', pyOnly, async t => {
  const f = await fixture(t);
  const extension = await installTools(f);
  f.script(
    evalCell('call_js_seed', 'var jsSeed = 17;'),
    toolCall('call_shell_seed', 'bash', { command: 'python_fixture=shared' }),
    py('call_py_seed', 'import asyncio, os\npy_seed = 21\nawait asyncio.sleep(0)\npy_seed * 2'),
    py('call_py_tools', [
      'assert "eval" not in await api()',
      'assert (await api("first_fixture"))["name"] == "first_fixture"',
      'print(await tool.first_fixture({}))',
      'print(sh(\'printf %s "$python_fixture"\'))',
      'try:',
      '    sh("false")',
      'except ShellError as error:',
      '    print(error.exit_code)',
      'try:',
      '    await tool.fail_fixture({})',
      'except RuntimeError:',
      '    print(py_seed)',
    ].join('\n')),
    py('call_py_error', 'print("PRIVATE_PARTIAL")\nraise ValueError("PRIVATE_ERROR")'),
    py('call_py_timeout', 'print(os.getpid())\nawait tool.wait_fixture({"note": "PRIVATE_ARGUMENT"})', { timeout: 0.65 }),
    py('call_py_reset', 'import os\nprint(os.getpid(), "py_seed" in globals())'),
    evalCell('call_js_read', 'print(jsSeed); print(await sh(\'printf %s "$python_fixture"\'));'),
    text('DONE'),
  );
  const run = await f.run('Check Python and shared dispatch.', extension, { env: { PILCROW_DIAGNOSTICS: '1' } });
  assert.equal(run.code, 0, run.stderr);
  assertDeclarations(f);
  const result = (id: string, failed = false) => {
    const event = outcome(run, id);
    assert.equal(event.isError, failed, JSON.stringify(event.result));
    return providerResult(f, id).trim();
  };
  assert.equal(result('call_py_seed'), '42');
  assert.equal(result('call_py_tools'), 'NESTED_RESULT_PRIVATE\nshared\n1\n21');
  assert.deepEqual((outcome(run, 'call_py_tools').result.details as EvalDetails).calls.map(({ name, status }) => [name, status]),
    [['first_fixture', 'succeeded'], ['bash', 'succeeded'], ['bash', 'failed'], ['fail_fixture', 'failed']]);
  assert.match(result('call_py_error', true), /^PRIVATE_PARTIAL[\s\S]*Eval error: ValueError: PRIVATE_ERROR$/);
  const timeout = result('call_py_timeout', true);
  assert.match(timeout, /^\d+\s+Eval error: Timed out after 0\.65 seconds$/);
  assert.equal((outcome(run, 'call_py_timeout').result.details as EvalDetails).calls[0]?.status, 'cancelled');
  const reset = result('call_py_reset');
  assert.match(reset, /^\d+ False$/);
  assert.notEqual(timeout.split('\n')[0], reset.split(' ')[0]);
  for (const pid of [Number(timeout.split('\n')[0]), Number(reset.split(' ')[0])]) {
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' }, 'owned Python PID still alive after close');
  }
  assert.equal(result('call_js_read'), '17\nshared');
  assert.doesNotMatch(run.stderr, /PRIVATE_|py_seed|call_py|PI_TOOL_BRIDGE/);
  const trace = run.stderr.trim().split('\n').map(line => JSON.parse(line));
  const timeoutSpan = trace.find(e => e.operation === 'eval.run' && e.language === 'py' && e.reason === 'timeout' && e.signal === 'span');
  assert.ok(timeoutSpan);
  const signals = trace.filter(e => e.operation_id === timeoutSpan.operation_id);
  assert.deepEqual(signals.map(e => e.signal), ['span', 'metric', 'metric', 'log']);
  assert.ok(signals.every(e => e.language === 'py' && e.run_id === timeoutSpan.run_id && e.outcome === 'error'));
  assert.equal(signals[1].name, 'pilcrow_operations_total');
  assert.equal(signals[2].value, timeoutSpan.duration_ms);
  const success = trace.find(e => e.operation === 'eval.run' && e.language === 'py' && e.outcome === 'success' && e.signal === 'span');
  assert.deepEqual(trace.filter(e => e.operation_id === success.operation_id).map(e => e.signal), ['span', 'metric', 'metric', 'log']);
  f.script(py('call_py_reopened', 'print("py_seed" in globals())'), text('REOPENED'));
  const quiet = await f.run('Reopen.', extension);
  assert.equal(quiet.code, 0, quiet.stderr);
  assert.equal(quiet.stderr, '');
  assert.match(providerResult(f, 'call_py_reopened'), /^False\s*$/);
});

test('PH-18 Python PTY highlights source, expands, restores and cancels live activity',
  { skip: (!hasPython || !hasExpect) && 'requires Python 3.9+ and expect' }, async t => {
  const f = await fixture(t, { settings: { theme: 'dark', quietStartup: true } });
  const extension = await installTools(f);
  const script = ['from os import getpid', 'print(getpid())', 'note = await tool.wait_fixture({})',
    ...Array.from({ length: 10 }, () => '# comment'), '# PY_SOURCE_HIDDEN', 'print("PY_READY_" + "OUTPUT")'].join('\n');
  f.script(py('call_py_pty', script, { title: 'Cell Python' }), text('PY_TUI_FINISHED'));
  const raw = await tui(f, extension, setup + String.raw`
see "running"
see "PY_TUI_FINISHED"
after 250
puts "BEFORE_EXPAND"
send -- "\017"
see "PY_SOURCE_HIDDEN"
quit
`, 'Run Python display fixture.');
  const [collapsed, expanded] = stripVTControlCharacters(raw).split('BEFORE_EXPAND');
  assert.match(raw, /\x1b\[38;2;[^m]+mfrom\x1b\[39m/);
  assert.match(collapsed, /codemode · Python · Cell Python/);
  assert.match(collapsed, /wait_fixture · running/);
  assert.match(collapsed, /wait_fixture · succeeded/);
  assert.match(collapsed, /PY_READY_OUTPUT/);
  assert.doesNotMatch(collapsed, /PY_SOURCE_HIDDEN/);
  assert.match(expanded, /PY_SOURCE_HIDDEN/);
  const completed = providerResult(f, 'call_py_pty');
  const completedPid = Number(completed.trim().split('\n')[0]);
  assert.ok(completedPid > 1);
  assert.throws(() => process.kill(completedPid, 0), { code: 'ESRCH' });

  f.script(py('call_py_pty_cancel', 'import os\nprint(os.getpid())\nawait tool.wait_fixture({})'));
  const cancel = stripVTControlCharacters(await tui(f, extension, setup + String.raw`
see "running"
send -- "\033"
see "cancelled"
quit
`, 'Reopen and cancel Python.', true));
  assert.match(cancel, /codemode · Python · Cell Python/);
  assert.match(cancel, /PY_READY_OUTPUT/);
  assert.match(cancel, /wait_fixture · cancelled/);
  const savedCancel = await saved(f, 'call_py_pty_cancel');
  assert.equal(savedCancel.isError, true);
  const cancelledPid = Number(savedCancel.content.flatMap(item => item.type === 'text' ? [item.text] : []).join('\n').split('\n')[0]);
  assert.ok(cancelledPid > 1);
  assert.throws(() => process.kill(cancelledPid, 0), { code: 'ESRCH' });
});


test('PH-01 missing Python does not disable pc, JS, or Bash', { skip: process.platform === 'win32' && 'requires POSIX PATH fixture' }, async t => {
  const f = await fixture(t);
  const bin = join(f.root, 'minimal-bin');
  const bun = spawnSync('bun', ['-e', 'console.log(process.execPath)'], { encoding: 'utf8' });
  assert.equal(bun.status, 0, bun.stderr);
  await mkdir(bin);
  await symlink(process.execPath, join(bin, 'node'));
  // OMP can find an Xcode interpreter even with an empty PATH. Simulate
  // ENOENT at the spawn boundary only for Python, leaving discovery intact.
  const preload = join(f.root, 'no-host-python.mjs');
  await writeFile(preload, `import { basename } from 'node:path';
    const spawn = Bun.spawn;
    Bun.spawn = function(command, ...args) {
      const argv = Array.isArray(command) ? command : command.cmd;
      if (/^python(?:[0-9.]*)$/i.test(basename(argv?.[0] ?? ''))) {
        throw Object.assign(new Error('Interpreter unavailable in fixture'), {code:'ENOENT'});
      }
      return spawn.call(this, command, ...args);
    };
  `);
  const quote = (arg: string) => "'" + arg.replaceAll("'", "'\\''") + "'";
  await writeFile(join(bin, 'bun'), '#!/bin/sh\nrunner=' + quote(bun.stdout.trim())
    + '\nif [ "$1" = --version ]; then exec "$runner" "$@"; fi\nexec "$runner" --preload '
    + quote(preload) + ' "$@"\n', { mode: 0o700 });
  f.script(py('call_unavailable', 'print("NOT_EXECUTED")'),
    evalCell('call_available_js', 'print(6 * 7)'),
    toolCall('call_available_bash', 'bash', { command: 'printf STILL_AVAILABLE' }), text('DONE'));
  const workerLauncher = join(f.root, 'python-worker-fixture.mjs');
  await writeFile(workerLauncher, 'export default () => { process.execPath = ' + JSON.stringify(join(bin, 'bun')) + '; };');
  const run = await f.run('Check optional runtime.', ['--extension', workerLauncher],
    { env: { PATH: bin, VIRTUAL_ENV: '', CONDA_PREFIX: '', DEVELOPER_DIR: f.cwd } });
  assert.equal(run.code, 0, run.stderr);
  assertDeclarations(f);
  assert.equal(outcome(run, 'call_unavailable').isError, true, providerResult(f, 'call_unavailable'));
  assert.match(providerResult(f, 'call_unavailable'), /Python unavailable: provide Python 3\.9\+/);
  assert.match(providerResult(f, 'call_available_js'), /^42\s*$/);
  assert.equal(providerResult(f, 'call_available_bash'), 'STILL_AVAILABLE');
});

test('PH-05 Python bridge checks cell identity, request bounds and Pi tool policy', pyOnly, async t => {
  const f = await fixture(t);
  const extension = await installTools(f);
  f.script(py('call_auth', [
    'import os, json, urllib.error, urllib.request',
    'env_keys = ["PI_TOOL_BRIDGE_URL", "PI_TOOL_BRIDGE_TOKEN", "PI_TOOL_BRIDGE_SESSION"]',
    'previous = tuple(os.environ[key] for key in env_keys)',
    'def post(url, token, session, run, args=None):',
    '    body = json.dumps({"session": session, "run": run, "name": "first_fixture", "args": args}).encode()',
    '    req = urllib.request.Request(url + "/v1/tool", data=body, headers={"Authorization": "Bearer " + token})',
    '    try:',
    '        with urllib.request.urlopen(req) as response:',
    '            return response.status',
    '    except urllib.error.HTTPError as error:',
    '        return error.code',
    'url, token, cell = previous',
    'print(post(url, "wrong-token", cell, cell))',
    'print(post(url, token, cell, "wrong-run"))',
    'print(post(url, token, "wrong-session", cell))',
    'print(post(url, token, cell, cell, {"note": "x" * (1024*1024)}))',
    'print((await tool.structured_fixture({})).score)',
    'try:',
    '    await tool.denied_fixture({})',
    'except RuntimeError as err:',
    '    print(err)',
  ].join('\n')), py('call_stale', [
    'url, token, cell = tuple(os.environ[key] for key in env_keys)',
    'print(post(*previous, previous[2]))',
    'print(post(url, token, cell, previous[2]))',
    'print(post(url, previous[1], cell, cell))',
  ].join('\n')), text('DONE'));
  const run = await f.run('Check the local Python bridge.', extension);
  assert.equal(run.code, 0, run.stderr);
  assert.equal(outcome(run, 'call_auth').isError, false);
  assert.match(providerResult(f, 'call_auth'), /^403\n403\n403\n413\n42\nBlocked by fixture policy\s*$/);
  assert.equal(providerResult(f, 'call_stale').trim(), '403\n403\n403');
  assert.ok(!run.events.some(e => e.type === 'tool_execution_start' && e.toolName === 'first_fixture'));
  assert.doesNotMatch(providerResult(f, 'call_auth'), /DENIED_FIXTURE_RAN/);
});

test('PH-08 applies a Python context edit only after the parent cell succeeds', pyOnly, async t => {
  const f = await fixture(t);
  const replace = (value: string) => [
    'import json',
    'from pathlib import Path',
    'file = Path(await context_path())',
    'draft = json.loads(file.read_text())',
    'target = next(entry for entry in draft["messages"] if entry.get("toolCallId") == "call_edit_target")',
    'target["content"] = [{"type": "text", "text": ' + JSON.stringify(value) + '}]',
    'file.write_text(json.dumps(draft))',
  ].join('\n');
  f.script(evalCell('call_edit_target', 'print("PY_EDIT_ORIGINAL");'),
    py('call_edit_failed', replace('PY_EDIT_REJECTED') + '\nraise ValueError("rollback")'),
    req => {
      assert.equal(String(req.messages.find(m => m.role === 'tool' && m.tool_call_id === 'call_edit_target')?.content).trim(), 'PY_EDIT_ORIGINAL');
      return py('call_edit_success', replace('PY_EDIT_COMMITTED'));
    }, req => {
      assert.equal(req.messages.find(m => m.role === 'tool' && m.tool_call_id === 'call_edit_target')?.content, 'PY_EDIT_COMMITTED');
      return text('DONE');
    });
  const run = await f.run('Check cross-language context editing.');
  assert.equal(run.code, 0, run.stderr);
  assert.equal(outcome(run, 'call_edit_failed').isError, true);
  assert.equal(outcome(run, 'call_edit_success').isError, false);
  const edits = (await f.entries()).filter(e => e.type === 'message' && e.message.role === 'toolResult' && e.message.toolCallId === 'call_edit_target');
  assert.equal(edits.length, 2);
});

// A Python cell can ignore recoverable interrupts. Exercise OMP's forced
// interpreter shutdown using a short-lived, task-owned non-interactive cell.
test('PH-18 force-reaps a Python cell that ignores SIGINT and SIGTERM',
  { skip: (!hasPython || process.platform === 'win32') && 'requires POSIX Python 3.9+' }, async t => {
  const f = await fixture(t);
  f.script(py('call_warm', 'import os, signal, time'),
    py('call_kill', [
      'signal.signal(signal.SIGINT, signal.SIG_IGN)',
      'signal.signal(signal.SIGTERM, signal.SIG_IGN)',
      'print(os.getpid(), flush=True)',
      'time.sleep(8)',
    ].join('\n'), { timeout: 0.6 }),
    py('call_fresh', 'print("signal" in globals())'), text('DONE'));
  const run = await f.run('Check forced Python teardown.');
  assert.equal(run.code, 0, run.stderr);
  assert.equal(outcome(run, 'call_kill').isError, true);
  const result = providerResult(f, 'call_kill');
  assert.match(result, /^\d+\s+Eval error: Timed out after 0\.6 seconds$/);
  const pid = Number(result.split('\n')[0]);
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
  assert.equal(providerResult(f, 'call_fresh').trim(), 'False');
});
