import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { RpcClient } from '@earendil-works/pi-coding-agent';
import { fileURLToPath } from 'node:url';
import { bunRpcEnvironment, fixture, providerError, text, toolCall, type WireRequest } from './fixture-provider.js';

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
    cwd: f.cwd, env: { ...f.env, FORCE_COLOR: '1', COLORTERM: 'truecolor', ...env },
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

const expandAndQuit = String.raw`set timeout 8
set stty_init "rows 50 columns 100"
spawn -noecho {*}$argv
expect {
  -exact "RESUME_FIXTURE_READY" { after 250; send -- "\017" }
  timeout { exit 124 }
  eof { exit 125 }
}
expect {
  -exact "to suspend" { after 250; send -- "\003"; after 80; send -- "\003" }
  timeout { exit 126 }
  eof { exit 127 }
}
expect { timeout {exit 128} eof {} }
exit [lindex [wait] 3]
`;

async function checkAmberStartup(t: TestContext, theme: string, rgb: string) {
  const f = await fixture(t, { settings: { theme } });
  f.script(text('RESUME_FIXTURE_READY'));
  const output = await runTui(f, ['--no-approve', '--no-session', '--', 'Check the startup header.'], expandAndQuit);
  for (const row of [' ███████████', '██████  ██  ', ' █████  ██  ', '    ▒▒  ██  ']) {
    assert.ok(output.includes('\x1b[38;2;' + rgb + 'm' + row + '\x1b[39m'), 'expected an amber ' + row);
  }
  const plain = output.replace(/\x1b\[[\d;]*m/g, '');
  assert.match(plain, /██████  ██ +Pilcrow v\d+\.\d+\.\d+/);
  assert.match(plain, /▒▒  ██[^\r\n]*\r+\n[^\r\n]*▒▒  ██/);
  assert.match(plain, /Press ctrl\+o to show full startup help/);
  assert.match(plain, /to suspend/);
  assert.doesNotMatch(plain, /▀▀█ +v|█▄▀ █▀█/);
}

test('PH-02 shows the five-row Pilcrow mark and native hints in a PTY', { skip: !hasExpect && 'requires expect for a PTY' }, async t => {
  await checkAmberStartup(t, 'dark', '230;162;60');
});

test('PH-02 startup mark uses the amber for light and keeps native help', { skip: !hasExpect && 'requires expect for a PTY' }, async t => {
  await checkAmberStartup(t, 'light', '138;82;0');
});

test('PH-02 quiet startup hides the pihand mark', { skip: !hasExpect && 'requires expect for a PTY' }, async (t) => {
  const f = await fixture(t, { settings: { quietStartup: true } });
  f.script(text('RESUME_FIXTURE_READY'));
  const output = await runTui(f, ['--no-approve', '--no-session', '--', 'Check quiet startup.']);
  assert.doesNotMatch(output, /███████████|▒▒  ██|█▄▀ █▀█|▀▀█/);
});

test('PH-02 uses the pihand wordmark on Apple Terminal',
  { skip: (!hasExpect || process.platform !== 'darwin') && 'requires macOS and expect' }, async (t) => {
    const f = await fixture(t);
    f.script(text('RESUME_FIXTURE_READY'));
    const output = await runTui(f, ['--no-approve', '--no-session', '--', 'Check the wordmark.'], quit,
      { TERM_PROGRAM: 'Apple_Terminal' });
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
