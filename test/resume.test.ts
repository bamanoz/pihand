import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cp } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fixture, text } from './fixture-provider.js';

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

async function runTui(f: Awaited<ReturnType<typeof fixture>>, args: string[], script = quit, env?: NodeJS.ProcessEnv) {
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
  assert.equal(f.requests.length, 1);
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
  assert.equal(hint, `ph --agent-dir '${profile}' --session-dir ${f.sessionDir} --session ${header.id}`);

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

for (const [theme, rgb] of [['dark', '230;162;60'], ['light', '138;82;0']]) {
  test('PH-02 startup mark uses the amber for ' + theme + ' and keeps native help',
    { skip: !hasExpect && 'requires expect for a PTY' }, async (t) => {
      const f = await fixture(t, { settings: { theme } });
      f.script(text('RESUME_FIXTURE_READY'));
      const output = await runTui(f, ['--no-approve', '--no-session', '--', 'Check the startup header.'], expandAndQuit);
      for (const row of ['▄▄  █', '█▄▀ █▀█', '█   ▀']) {
        assert.ok(output.includes('\x1b[38;2;' + rgb + 'm' + row + '\x1b[39m'), 'expected an amber ' + row);
      }
      const plain = output.replace(/\x1b\[[\d;]*m/g, '');
      assert.match(plain, /█▄▀ █▀█  pihand v\d+\.\d+\.\d+/);
      assert.match(plain, /Press ctrl\+o to show full startup help/);
      assert.match(plain, /to suspend/);
      assert.doesNotMatch(plain, /▀▀█ +v/);
    });
}

test('PH-02 quiet startup hides the pihand mark', { skip: !hasExpect && 'requires expect for a PTY' }, async (t) => {
  const f = await fixture(t, { settings: { quietStartup: true } });
  f.script(text('RESUME_FIXTURE_READY'));
  const output = await runTui(f, ['--no-approve', '--no-session', '--', 'Check quiet startup.']);
  assert.doesNotMatch(output, /█▄▀ █▀█|▀▀█/);
});

test('PH-02 uses the pihand wordmark on Apple Terminal',
  { skip: (!hasExpect || process.platform !== 'darwin') && 'requires macOS and expect' }, async (t) => {
    const f = await fixture(t);
    f.script(text('RESUME_FIXTURE_READY'));
    const output = await runTui(f, ['--no-approve', '--no-session', '--', 'Check the wordmark.'], quit,
      { TERM_PROGRAM: 'Apple_Terminal' });
    const plain = output.replace(/\x1b\[[\d;]*m/g, '');
    assert.match(plain, /pihand v\d+\.\d+\.\d+/);
    assert.doesNotMatch(plain, /█▄▀ █▀█|▀▀█/);
  });
