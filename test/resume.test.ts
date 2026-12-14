import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hostname } from 'node:os';
import test, { type TestContext } from 'node:test';
import { RpcClient } from '@earendil-works/pi-coding-agent';
import { stripVTControlCharacters } from 'node:util';
import { fileURLToPath } from 'node:url';
import { bunRpcEnvironment, fixture, providerError, text, toolCall, type WireRequest } from './fixture-provider.js';

const displayUser = 'fixture-user';
const bashPromptPrefix = displayUser + '@' + hostname().split('.')[0] + ':';
const hasExpect = process.platform !== 'win32' && spawnSync('expect', ['-v']).status === 0;

// Ctrl+C twice in an idle Pi TUI is the native exit binding.
const quit = String.raw`set timeout 8
spawn -noecho {*}$argv
expect {
  -exact "RESUME_FIXTURE_READY" { after 250; send -- "\003"; after 80; send -- "\003" }
  timeout { exit 124 }
  eof { exit 125 }
}
expect { timeout {exit 126} eof {} }
exit [lindex [wait] 3]
`;

async function runTui(f: Awaited<ReturnType<typeof fixture>>, args: string[], script = quit, env?: NodeJS.ProcessEnv, expectedRequests = 1) {
  const child = spawn('expect', ['-f', '-', '--', f.executable, ...f.args, ...f.modelArgs, ...args], {
    cwd: f.cwd, env: { ...f.env, USER: displayUser, FORCE_COLOR: '1', COLORTERM: 'truecolor', ...env },
    stdio: ['pipe', 'pipe', 'pipe'], timeout: 20_000, killSignal: 'SIGKILL',
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', chunk => { output += chunk; });
  child.stdin.end(script);
  const [exitCode, signal] = await once(child, 'close');
  assert.equal(signal, null, output);
  assert.equal(exitCode, 0, output);
  assert.equal(f.requests.length, expectedRequests);
  return output;
}

test('the interactive quit hint resumes the same session through ph', { skip: !hasExpect && 'requires expect for a PTY' }, async (t) => {
  const f = await fixture(t);
  const profile = join(f.root, 'separate profile');
  await cp(f.agentDir, profile, { recursive: true });
  f.script(text('RESUME_FIXTURE_READY'));
  const output = await runTui(f, ['--no-approve', '--agent-dir', profile, '--session-dir', f.sessionDir,
    '--session', f.session, '--', 'Test prompt']);
  const header = (await f.entries()).find(entry => entry.type === 'session');
  assert.ok(header);
  const hint = output.replace(/\x1b\[[\d;]*m/g, '').match(/To resume this session:\r?\n([^\r\n]+)/)?.[1];
  assert.equal(hint, `pc --agent-dir '${profile}' --session-dir ${f.sessionDir} --session ${header.id}`);

  f.script(text('REOPENED'));
  const reopened = await f.command([...f.modelArgs, '--mode', 'json', '--no-approve',
    '--agent-dir', profile, '--session-dir', f.sessionDir, '--session', header.id, '--', 'Continue.']);
  assert.equal(reopened.code, 0, reopened.stderr);
  assert.match(reopened.stdout, /REOPENED/);
  assert.deepEqual(f.requests.at(-1)?.tools?.map(tool => tool.function.name), ['bash', 'codemode']);
  assert.ok(f.requests.at(-1)?.messages.some(m => m.role === 'assistant' && m.content === 'RESUME_FIXTURE_READY'));
});

const pty = { skip: !hasExpect && 'requires expect for a PTY' };
const setup = String.raw`set timeout 8
set stty_init "rows 50 columns 100"
fconfigure stdout -buffering none
match_max -d 65536
spawn -noecho {*}$argv
proc see {needle} {
  expect {
    -exact $needle {}
    timeout { puts "missing: $needle"; exit 124 }
    eof { puts "ended before: $needle"; exit 125 }
  }
}
proc drain {seconds} {
  expect -timeout $seconds { -exact "UNUSED_PTY_SENTINEL" { exit 127 } timeout {} eof { exit 128 } }
}
proc quit {} {
  send -- "\003"
  after 80
  send -- "\003"
  expect { timeout { exit 126 } eof {} }
  exit [lindex [wait] 3]
}
`;
const prompt = ['--no-approve', '--no-session', '--', 'Check the terminal presentation.'];
const plain = stripVTControlCharacters;
const indexed = { terminal: { trueColor: false } };
const goldDone = String.raw`
see "RESUME_FIXTURE_READY"
if {$env(EXPECT_SWEEP) eq "1"} {
  expect {
    -re {"operation":"startup.brand","outcome":"success","branch":"sweep"[^\r\n]*"event":"operation_finished"} {}
    timeout {}
    eof { exit 125 }
  }
}
drain 1
puts "CHECK_SETTLED"
send -- "\017"
see "to suspend"
puts "CHECK_EXPANDED"
drain 1
puts "CHECK_IDLE"
quit
`;

// Read visible glyphs and their leading foreground SGRs from each emitted top row.
function topRows(raw: string) {
  const rows = [];
  for (const line of raw.split(/\x1b\[[\d;]*[ABHfGK]|[\r\n]/)) {
    if (!plain(line).includes('███████████')) continue;
    rows.push([...line.matchAll(/\x1b\[38;([\d;]+)m *(█+)/g)].flatMap(([, rgb, cells]) => Array(cells.length).fill(rgb)).slice(0, 11));
  }
  return rows;
}

function operation(raw: string, operation: string) {
  return [...raw.matchAll(/\{"signal":"(?:span|metric|log)"[^\r\n]*?\}(?=\r?\n)/g)]
    .map(([record]) => JSON.parse(record)).filter(record => record.operation === operation);
}

function brandSignal(raw: string, branch: string, outcome = 'success') {
  const records = operation(raw, 'startup.brand');
  assert.deepEqual(records.map(record => [record.signal, record.branch, record.outcome]),
    ['span', 'metric', 'metric', 'log'].map(signal => [signal, branch, outcome]));
  assert.equal(new Set(records.map(record => record.operation_id)).size, 1);
  assert.equal(new Set(records.map(record => record.run_id)).size, 1);
  assert.deepEqual(records.filter(record => record.signal === 'metric').map(record => record.name),
    ['pihand_operations_total', 'pihand_operation_duration_ms']);
  assert.equal(records[3].event, 'operation_finished');
  assert.equal(records[1].value, 1);
  assert.equal(records[2].value, records[0].duration_ms);
  assert.ok(records.every(record => Object.keys(record).every(key =>
    ['signal', 'run_id', 'operation_id', 'operation', 'outcome', 'branch', 'duration_ms', 'name', 'value', 'event'].includes(key))));
  return records[0];
}

async function checkGoldStartup(t: TestContext, theme: string, mode: string, ramp: string[]) {
  const f = await fixture(t, { settings: { theme } });
  f.script(text('RESUME_FIXTURE_READY'));
  const raw = await runTui(f, ['--tui-mode', mode, ...prompt], setup + goldDone, { PILCROW_DIAGNOSTICS: '1', EXPECT_SWEEP: '1' });
  const [startup, settled, idle] = raw.split(/CHECK_SETTLED|CHECK_EXPANDED/);
  const base = [...'01234211000'].map(index => '2;' + ramp[Number(index)]);
  const frames = topRows(startup);
  // A loaded host can skip intermediate draws; require two distinct moving frames.
  assert.ok(frames.length >= 4, 'multiple rendered sweep frames: ' + JSON.stringify(frames));
  assert.deepEqual(frames[0], base, 'the sweep starts with the static ramp');
  assert.ok(new Set(frames.map(frame => frame.join('|'))).size >= 3, 'sweep colors move through the mark');
  assert.deepEqual(frames.at(-1), base, 'the sweep settles into its golden ramp');
  assert.ok(topRows(settled).every(row => row.join('|') === base.join('|')), 'expanding does not restart the sweep');
  assert.ok(topRows(idle).every(row => row.join('|') === base.join('|')), 'no color movement while idle or stopping');
  const grid = startup.split(/\x1b\[[\d;]*[ABHfGK]|[\r\n]/).map(plain).filter(line => /[█▒]/.test(line)).slice(0, 5);
  assert.deepEqual(grid.map(line => line.replace(/  Pilcrow v\S+.*$/, '').trimEnd()),
    ['  ███████████', ' ██████  ██', '  █████  ██', '     ▒▒  ██', '     ▒▒  ██']);
  assert.match(plain(startup), /██████  ██ +Pilcrow v\d+\.\d+\.\d+/);
  assert.match(plain(startup), /Press ctrl\+o to show full startup help/);
  assert.match(plain(settled), /to suspend/);
  assert.doesNotMatch(plain(raw), /▀▀█ +v|█▄▀ █▀█/);
  const brand = brandSignal(raw, 'sweep');
  assert.ok(brand.duration_ms >= 680 && brand.duration_ms < 1500, 'roughly 720 ms from first draw');
  assert.equal(operation(raw, 'provider.turn').find(record => record.signal === 'span')?.run_id, brand.run_id);
}

test('PH-02 shows the five-row Pilcrow mark and native hints in a PTY', pty, async t => {
  await checkGoldStartup(t, 'pilcrow-dark', 'regular', ['170;99;31', '201;130;43', '230;162;60', '251;200;100', '255;232;171']);
});

test('PH-02 startup mark uses the amber for light and keeps native help', pty, async t => {
  await checkGoldStartup(t, 'pilcrow-light', 'fullscreen', ['98;52;3', '118;69;9', '138;82;0', '165;107;21', '185;129;45']);
});

test('PH-02 indexed color keeps the original amber mark', pty, async t => {
  for (const [theme, index] of [['pilcrow-dark', 179], ['pilcrow-light', 94]] as const) {
    const f = await fixture(t, { settings: { theme, ...indexed } });
    f.script(text('RESUME_FIXTURE_READY'));
    const raw = await runTui(f, ['--tui-mode', 'regular', ...prompt], setup + goldDone, { PILCROW_DIAGNOSTICS: '1', EXPECT_SWEEP: '0' });
    for (const row of [' ███████████', '██████  ██  ', ' █████  ██  ', '    ▒▒  ██  ']) {
      assert.ok(raw.includes('\x1b[38;5;' + index + 'm' + row + '\x1b[39m'), theme + ' indexed amber: ' + row + JSON.stringify(topRows(raw)));
    }
    const frames = topRows(raw);
    assert.ok(frames.length > 0);
    assert.ok(frames.every(frame => frame.join('|') === Array(11).fill('5;' + index).join('|')), 'indexed frames stay flat');
    brandSignal(raw, 'indexed');
  }
});

const idleCheck = String.raw`
see "RESUME_FIXTURE_READY"
puts "CHECK_RESPONSE"
drain 1
send -- "\017"
see "to suspend"
quit
`;
const delayedReady = async () => {
  await new Promise(resolve => setTimeout(resolve, 850));
  return text('RESUME_FIXTURE_READY');
};

test('PH-02 shows the Pilcrow working indicator only during an active response', pty, async t => {
  for (const settings of [{ theme: 'pilcrow-dark' }, { theme: 'pilcrow-dark', ...indexed }]) {
    const f = await fixture(t, { settings });
    f.script(delayedReady);
    const raw = await runTui(f, ['--tui-mode', 'regular', ...prompt], setup + idleCheck);
    const [active, idle] = raw.split('CHECK_RESPONSE');
    const rows = active.split(/[\r\n]/).filter(line => /▪/.test(line));
    assert.ok(rows.length, 'working marks rendered');
    for (const row of rows) assert.match(plain(row), /(?<!▪)▪{5} (?:Working|Thinking)(?!▪)/);
    const frames = new Set(rows.map(row => [...row.matchAll(/\x1b\[38;(2;[\d;]+|5;\d+)m(▪+)/g)].map(([, color, cells]) => color + ':' + cells.length).join('|')));
    assert.doesNotMatch(idle, /▪/);
    assert.deepEqual(operation(raw, 'startup.brand'), [], 'diagnostics are silent by default');
    if ('terminal' in settings) assert.deepEqual([...frames], ['5;179:5']);
    else {
      assert.ok(frames.size >= 3, 'native row cycles through gold frames');
      assert.match(rows.join('\n'), /\x1b\[38;2;189;131;64m▪/);
      assert.match(rows.join('\n'), /\x1b\[38;2;255;229;167m▪/);
    }
  }
});

test('PH-02 styles model Bash and Codemode without changing their results', pty, async t => {
  const f = await fixture(t, { settings: { theme: 'pilcrow-dark', quietStartup: true } });
  const bashCommand = "printf 'BASH_%s\\n' EARLY 2 3 4 5 6 LATE";
  const code = [
    'const ok = await sh("printf NESTED_OK");',
    'try { await sh("exit 7"); } catch {}',
    'print("CELL_" + "RESULT");',
  ].join('\n');
  await writeFile(join(f.cwd, 'control.txt'), 'CONTROL_PAYLOAD');
  f.script(toolCall('brand_bash', 'bash', { command: bashCommand }),
    toolCall('brand_cell', 'codemode', { language: 'js', title: 'Cell display', code }),
    toolCall('brand_control', 'read', { path: 'control.txt' }), text('RESUME_FIXTURE_READY'));
  const raw = await runTui(f, ['--tui-mode', 'regular', '--tools', 'bash,codemode,read', ...prompt], setup.replace('columns 100', 'columns 155') + String.raw`
see "RESUME_FIXTURE_READY"
puts "CHECK_COLLAPSED"
send -- "\017"
see "BASH_EARLY"
puts "CHECK_EXPANDED"
quit
`, { PILCROW_DIAGNOSTICS: '1' }, 4);
  const [collapsed, expanded] = raw.split('CHECK_COLLAPSED');
  assert.match(collapsed, /\x1b\[48;2;0;0;0m/);
  assert.ok(plain(collapsed).includes(bashPromptPrefix + f.cwd + '$'), plain(collapsed));
  assert.match(collapsed, /\x1b\[38;2;230;162;60m\x1b\[1mcodemode/);
  assert.match(plain(collapsed), /codemode  \[JS\]  Cell display/);
  assert.match(collapsed, /\x1b\[38;2;157;189;228mconst/);
  assert.match(plain(collapsed), /Took [\d.]+m?s · Succeeded/);
  assert.doesNotMatch(plain(collapsed), /bash · (?:succeeded|failed)/);
  assert.match(plain(collapsed), /earlier lines, ctrl\+o to expand/);
  assert.match(plain(collapsed), /BASH_LATE/);
  assert.doesNotMatch(plain(collapsed), /BASH_EARLY|▏ (?:read|Read)/);
  assert.match(plain(collapsed), /CONTROL_PAYLOAD|control\.txt/);
  assert.match(plain(expanded), /BASH_EARLY/);
  const result = (id: string) => f.requests.at(-1)?.messages.find(m => m.role === 'tool' && m.tool_call_id === id)?.content;
  assert.equal(result('brand_bash'), 'BASH_EARLY\nBASH_2\nBASH_3\nBASH_4\nBASH_5\nBASH_6\nBASH_LATE\n');
  assert.equal(result('brand_cell'), 'CELL_RESULT\n');
  assert.match(String(result('brand_control')), /CONTROL_PAYLOAD/);
  const spans = (name: string) => operation(raw, name).filter(record => record.signal === 'span');
  assert.deepEqual(spans('bash.run').map(record => record.outcome), ['success', 'success', 'error']);
  assert.deepEqual(spans('eval.run').map(record => record.outcome), ['success']);
  assert.ok(spans('provider.turn').length);
  assert.equal(new Set([...spans('provider.turn'), ...spans('bash.run'), ...spans('eval.run')].map(record => record.run_id)).size, 1);
});

test('PH-02 user extensions override Pilcrow presentation on startup and after reload', pty, async t => {
  const f = await fixture(t, { settings: { theme: 'pilcrow-dark' } });
  const extension = join(f.root, 'presentation.mjs');
  // Mark the pinned Pi changelog as seen so Pi's own first-run bookkeeping is a control.
  const settings = join(f.agentDir, 'settings.json');
  await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), lastChangelogVersion: '1.10.0' }));
  const before = await readFile(settings);
  await writeFile(extension, `export default pi => {
    const row = value => ({ invalidate() {}, render() { return [value]; } });
    let phase;
    pi.on('session_start', async (event, ctx) => {
      // Let the first native frame paint before testing cancellation by replacement.
      if (event.reason === 'startup') await new Promise(resolve => setTimeout(resolve, 150));
      phase = event.reason.toUpperCase();
      ctx.ui.setHeader(() => row('USER_HEADER_' + phase));
      ctx.ui.setWorkingIndicator({ frames: phase === 'RELOAD' ? [] : ['USER_INDICATOR_' + phase] });
    });
    pi.registerToolRenderer((name, next) => {
      if (name !== 'bash' && name !== 'codemode') return next();
      // Deliberately delegate the result slot but own the call slot.
      return { ...next(), renderCall: () => row('USER_' + name.toUpperCase() + '_' + phase) };
    });
  };`);
  for (const phase of ['STARTUP', 'RELOAD', 'NEW']) {
    f.script(async () => {
      await new Promise(resolve => setTimeout(resolve, 480));
      return toolCall('user_bash_' + phase, 'bash', { command: 'printf USER_BASH_RESULT' });
    }, toolCall('user_cell_' + phase, 'codemode', { language: 'js', code: 'print("USER_CELL_RESULT");' }), text('DONE_' + phase));
  }
  const args = ['--tui-mode', 'regular', '--no-approve', '-e', extension, '--session-dir', f.sessionDir, '--session', f.session];
  const raw = await runTui(f, args, setup + String.raw`
see "USER_HEADER_STARTUP"
puts "CHECK_FIRST"
send -- "First prompt\r"
see "DONE_STARTUP"
drain 1
puts "CHECK_BEFORE_RELOAD"
send -- "/reload\r"
see "Reloaded keybindings"
puts "CHECK_RELOAD"
send -- "Next prompt\r"
see "DONE_RELOAD"
drain 1
puts "CHECK_BEFORE_NEW"
send -- "/new\r"
see "New session started"
puts "CHECK_NEW"
send -- "Final prompt\r"
see "DONE_NEW"
drain 1
quit
`, { PILCROW_DIAGNOSTICS: '1' }, 9);
  const [header, first, reloadTransition, reloaded, newTransition, fresh] = raw.split(/CHECK_FIRST|CHECK_BEFORE_RELOAD|CHECK_RELOAD|CHECK_BEFORE_NEW|CHECK_NEW/);
  assert.match(header, /USER_HEADER_STARTUP/);
  assert.match(first, /USER_INDICATOR_STARTUP/);
  assert.match(first, /USER_BASH_STARTUP/);
  assert.match(first, /USER_CODEMODE_STARTUP/);
  assert.match(first, /USER_BASH_RESULT/);
  assert.match(first, /USER_CELL_RESULT/);
  assert.match(reloadTransition, /USER_HEADER_RELOAD/);
  assert.match(reloaded, /USER_BASH_RELOAD/);
  assert.match(reloaded, /USER_CODEMODE_RELOAD/);
  assert.match(reloaded, /Working/);
  assert.doesNotMatch(reloaded, /USER_INDICATOR_RELOAD|▪/);
  assert.match(newTransition, /USER_HEADER_NEW/);
  assert.match(fresh, /USER_INDICATOR_NEW/);
  assert.match(fresh, /USER_BASH_NEW/);
  assert.match(fresh, /USER_CODEMODE_NEW/);
  assert.deepEqual([first, reloaded, fresh].map(part => plain(part).match(/.{0,30}(?:███████████|▪{5}|codemode  \[JS\]).{0,30}/g)), [null, null, null]);
  assert.ok([first, reloaded, fresh].every(part => !plain(part).includes(bashPromptPrefix)));
  // Pi may briefly restore its built-in header while rebinding; it must stay static.
  const base = ['2;170;99;31', '2;201;130;43', '2;230;162;60', '2;251;200;100', '2;255;232;171',
    '2;230;162;60', '2;201;130;43', '2;201;130;43', '2;170;99;31', '2;170;99;31', '2;170;99;31'];
  for (const row of [...topRows(reloadTransition), ...topRows(newTransition)]) assert.deepEqual(row, base);
  brandSignal(raw, 'replaced', 'aborted');
  assert.deepEqual(await readFile(settings), before);
});

test('PH-02 stops the startup sweep on fast exit', pty, async t => {
  const f = await fixture(t, { settings: { theme: 'pilcrow-dark' } });
  const raw = await runTui(f, ['--tui-mode', 'regular', '--no-approve', '--no-session'], setup + String.raw`
see "Pilcrow "
exec kill -TERM [exp_pid]
expect { timeout { exit 124 } eof {} }
exit [lindex [wait] 3]
`, { PILCROW_DIAGNOSTICS: '1' }, 0);
  brandSignal(raw, 'shutdown', 'aborted');
  assert.ok(topRows(raw).length < 5);
});

test('PH-02 quiet startup hides the pihand mark', { skip: !hasExpect && 'requires expect for a PTY' }, async (t) => {
  const f = await fixture(t, { settings: { quietStartup: true } });
  f.script(text('RESUME_FIXTURE_READY'));
  const output = await runTui(f, ['--no-approve', '--no-session', '--', 'Check quiet startup.'], quit,
    { PILCROW_DIAGNOSTICS: '1' });
  assert.doesNotMatch(output, /███████████|▒▒  ██|█▄▀ █▀█|▀▀█/);
  assert.deepEqual(operation(output, 'startup.brand'), []);
});

test('PH-02 uses the pihand wordmark on Apple Terminal',
  { skip: (!hasExpect || process.platform !== 'darwin') && 'requires macOS and expect' }, async (t) => {
    const f = await fixture(t, { settings: { theme: 'pilcrow-dark' } });
    f.script(text('RESUME_FIXTURE_READY'));
    const output = await runTui(f, ['--no-approve', '--no-session', '--', 'Check the wordmark.'], quit,
      { TERM_PROGRAM: 'Apple_Terminal', PILCROW_DIAGNOSTICS: '1' });
    brandSignal(output, 'wordmark');
    const plain = output.replace(/\x1b\[[\d;]*m/g, '');
    assert.match(plain, /Pilcrow v\d+\.\d+\.\d+/);
    assert.doesNotMatch(plain, /███████████|▒▒  ██|█▄▀ █▀█|▀▀█/);
  });


test('PH-04 sends progress instructions only in the interactive terminal', { skip: !hasExpect && 'requires expect for a PTY' }, async t => {
  const f = await fixture(t);
  const checkPrompt = (request: WireRequest, interactive: boolean) => {
    const system = request.messages.filter(m => m.role === 'system' || m.role === 'developer').map(m => String(m.content)).join(' ');
    const authored = system.match(/You are Pilcrow\.[\s\S]*?where to find any artifacts\./)?.[0];
    assert.ok(authored && authored.trim().split(/\s+/).length <= 200, system);
    assert.match(authored, /When done, reply without a tool call: report the result and where to find any artifacts\./);
    assert.equal(authored.includes('Before your first tool call'), interactive);
    if (interactive) {
      assert.match(authored, /findings, changes of plan, or blockers/);
      assert.match(authored, /in the user's language/);
      assert.match(authored, /include the update alongside a tool call/);
    }
  };
  f.script(text('RESUME_FIXTURE_READY'));
  await runTui(f, ['--no-approve', '--no-session', '--no-context-files', '--', 'TUI prompt']);
  checkPrompt(f.requests[0], true);

  const noTools = await fixture(t);
  noTools.script(text('RESUME_FIXTURE_READY'));
  await runTui(noTools, ['--no-approve', '--no-session', '--no-context-files', '--tools', 'read', '--', 'TUI without editing tools']);
  checkPrompt(noTools.requests[0], true);
  assert.doesNotMatch(JSON.stringify(noTools.requests[0].messages), /PILCROW_CONTEXT_FILE|context_path\(\)/);

  for (const flags of [['-p'], ['--mode', 'json']]) {
    f.script(text('HEADLESS_PROMPT_OK'));
    const run = await f.command([...f.modelArgs, '--no-session', ...flags, '--', 'Headless prompt']);
    assert.equal(run.code, 0, run.stderr);
    assert.match(run.stdout, /HEADLESS_PROMPT_OK/);
    checkPrompt(f.requests.at(-1)!, false);
  }
  const cliPath = process.env.PILCROW_BIN ?? fileURLToPath(new URL('../bin/pilcrow.js', import.meta.url));
  const rpc = new RpcClient({ cliPath, cwd: f.cwd, env: await bunRpcEnvironment(f, cliPath), args: [...f.modelArgs, '--no-session'] });
  t.after(() => rpc.stop());
  await rpc.start();
  f.script(text('RPC_PROMPT_OK'));
  const settled = rpc.waitForIdle(5000);
  await rpc.prompt('RPC prompt');
  await settled;
  checkPrompt(f.requests.at(-1)!, false);
});


test('PH-25 shows a terminal notice only for an accepted rewrite', { skip: !hasExpect && 'requires expect for a PTY' }, async t => {
  const edit = 'const fs=await import("node:fs/promises"); const p=await context_path(); const x=JSON.parse(await fs.readFile(p,"utf8")); '
    + 'x.messages=[{role:"user",content:[{type:"text",text:"REPLACEMENT_TEXT"}]}]; await fs.writeFile(p,JSON.stringify(x));';
  for (const kind of ['accepted','invalid','rejected'] as const) {
    const f = await fixture(t);
    f.script(toolCall('notice-edit','codemode',{language:'js',code:kind==='invalid' ? edit+'await fs.writeFile(p,"INVALID");' : edit}));
    if (kind==='rejected') f.script(providerError('invalid_message','invalid_message: conversation history is invalid'));
    f.script(text('RESUME_FIXTURE_READY'));
    const out = await runTui(f, ['--no-approve','--session-dir',f.sessionDir,'--session',f.session,'--','ORIGINAL_ON_SCREEN'],
      quit, undefined, kind === 'rejected' ? 3 : 2);
    // Pi paints the live alternate screen and then replays its final visible
    // chat into scrollback. Count rows in the latter, not both paints.
    const scrollback = out.split('\x1b[?1049l').at(-1)!;
    assert.notEqual(scrollback, out);
    assert.match(scrollback, /ORIGINAL_ON_SCREEN/);
    assert.equal((scrollback.match(/Context edited\./g) ?? []).length, Number(kind === 'accepted'));
    if (kind !== 'accepted') assert.doesNotMatch(out, /Context edited\./);
    assert.doesNotMatch(JSON.stringify(f.requests),/Context edited\./);
    const disk = await readFile(f.session,'utf8');
    assert.doesNotMatch(disk,/Context edited\./);
    assert.equal(disk.includes('"text":"REPLACEMENT_TEXT"'),kind==='accepted');
  }
  const headless = await fixture(t);
  headless.script(toolCall('quiet-edit','codemode',{language:'js',code:edit}),text('HEADLESS_OK'));
  const run = await headless.run('HEADLESS');
  assert.equal(run.code,0,run.stderr);
  assert.doesNotMatch(run.stdout + run.stderr,/Context edited\./);
});


test('PH-30 pc continues a pihand 0.3.0 session without profile migration', { skip: !hasExpect && 'requires expect for a PTY' }, async t => {
  const f = await fixture(t);
  const legacy = process.env.PILCROW_LEGACY_BIN;
  if (legacy) {
    const version = spawnSync(legacy, ['--version'], { env: f.env, encoding: 'utf8' });
    assert.equal(version.stdout, '0.3.0\n');
    f.script(text('LEGACY_REPLY'));
    await runTui({ ...f, executable: legacy, args: [] }, ['--no-approve', '--no-context-files', '--session-dir', f.sessionDir, '--session', f.session, '--', 'Legacy prompt'], quit.replace('RESUME_FIXTURE_READY', 'LEGACY_REPLY'));
    if (process.env.PILCROW_GENERATE_FIXTURE) await cp(f.session, process.env.PILCROW_GENERATE_FIXTURE);
  } else {
    const nativeFixture = await readFile(new URL('../../test/fixtures/pihand-0.3.0-session.jsonl', import.meta.url), 'utf8');
    // Rebind only the synthetic fixture's cwd before the original-byte check.
    await writeFile(f.session, nativeFixture.replace('"cwd":"/fixture/legacy-work"', () => '"cwd":' + JSON.stringify(f.cwd)));
  }
  const before = await readFile(f.session);
  const header = (await f.entries()).find(entry => entry.type === 'session');
  assert.ok(header);
  const settings = await readFile(join(f.agentDir, 'settings.json'));
  const models = await readFile(join(f.agentDir, 'models.json'));
  f.script(request => {
    assert.ok(request.messages.some(m => m.role === 'assistant' && m.content === 'LEGACY_REPLY'));
    return text('RESUME_FIXTURE_READY');
  });
  const output = await runTui(f, ['--no-approve', '--agent-dir', f.agentDir, '--session-dir', f.sessionDir, '--session', f.session, '--', 'Continue.'], quit, undefined, legacy ? 2 : 1);
  assert.match(output.replace(/\x1b\[[\d;]*m/g, ''), /To resume this session:\r?\npc --/);
  const after = await readFile(f.session);
  assert.ok(after.length > before.length);
  assert.deepEqual(after.subarray(0, before.length), before);
  const resumed = (await f.entries()).find(entry => entry.type === 'session');
  assert.equal(resumed?.id, header.id);
  assert.deepEqual(await readFile(join(f.agentDir, 'settings.json')), settings);
  assert.deepEqual(await readFile(join(f.agentDir, 'models.json')), models);
});
