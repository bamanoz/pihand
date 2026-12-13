import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { evalCell, fixture, text, toolCall, type WireRequest } from './fixture-provider.js';

const names = (request: WireRequest) => (request.tools ?? []).map(tool => tool.function.name);
const system = (request: WireRequest) => JSON.stringify(request.messages.filter(message => message.role === 'system' || message.role === 'developer'));
function result(request: WireRequest, id: string) {
  const found = request.messages.find(message => message.role === 'tool' && message.tool_call_id === id);
  assert.ok(found?.role === 'tool', id);
  return found.content;
}

async function projectSettings(cwd: string, settings: Record<string, unknown>) {
  const dir = join(cwd, '.pi');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'settings.json'), JSON.stringify(settings));
}

test('PH-05 applies Pi tool selection and trusted project precedence', async t => {
  for (const [settings, project, args, expected] of [
    [{}, undefined, [], ['bash', 'codemode']],
    [{ defaultTools: [] }, undefined, [], []],
    [{ defaultTools: [] }, ['+codemode'], ['--approve'], ['codemode']],
    [{ defaultTools: ['read'], codemode: { mode: 'only' } }, undefined, [], ['read']],
    [{ defaultTools: ['-bash'] }, undefined, [], ['codemode']],
    [{ defaultTools: ['+read'] }, ['-bash'], ['--approve'], ['codemode', 'read']],
    [{ defaultTools: ['read'] }, ['bash', 'codemode'], ['--approve'], ['bash', 'codemode']],
    [{ defaultTools: ['read'] }, ['bash', 'codemode'], ['--no-approve'], ['read']],
    [{ defaultTools: ['read'] }, undefined, ['--tools', 'bash,codemode'], ['bash', 'codemode']],
    [{}, undefined, ['--tools', '-codemode,+read'], ['bash', 'read']],
    [{}, undefined, ['--exclude-tools', 'bash'], ['codemode']],
  ] as const) {
    const f = await fixture(t, { settings });
    if (project) await projectSettings(f.cwd, { defaultTools: project });
    if (args[0] === '--exclude-tools') {
      f.script(evalCell('excluded_bash', 'print((await api()).includes("bash")); try { await sh("printf EXCLUDED_BASH_EXECUTED"); } catch (error) { print(error.message); }'));
    }
    f.script(text('SELECTION_OK'));
    const run = await f.run('Check native tool selection.', args);
    assert.equal(run.code, 0, run.stderr);
    assert.match(run.stdout, /SELECTION_OK/);
    for (const request of f.requests) {
      assert.deepEqual(names(request), expected, JSON.stringify({ settings, project, args }));
      assert.equal(system(request).includes('await context_path()'), expected.some(name => name === 'codemode'));
    }
    if (args[0] === '--exclude-tools') {
      assert.match(result(f.requests.at(-1)!, 'excluded_bash'), /^false\s+.*bash/is);
      assert.doesNotMatch(result(f.requests.at(-1)!, 'excluded_bash'), /EXCLUDED_BASH_EXECUTED/);
    }
  }
});

async function visibilityFixture(t: Parameters<typeof fixture>[0], diagnostics = false) {
  const f = await fixture(t, { settings: { codemode: { mode: 'only' } } });
  f.script(
    toolCall('hidden_bash', 'bash', { command: 'export PILCROW_DIRECT_MARKER=DIRECT_PRIVATE_EXECUTED' }),
    evalCell('nested_bash', 'print(await sh(\'printf "NESTED_PRIVATE:%s" "${PILCROW_DIRECT_MARKER-unset}"\'));'),
    text('VISIBILITY_OK'),
  );
  const run = await f.run('Verify tool visibility.', ['--approve'], { env: { PILCROW_DIAGNOSTICS: diagnostics ? '1' : '0' } });
  assert.equal(run.code, 0, run.stderr);
  assert.match(run.stdout, /VISIBILITY_OK/);
  assert.equal(f.requests.length, 3);
  for (const request of f.requests) assert.deepEqual(names(request), ['codemode']);
  assert.match(result(f.requests.at(-1)!, 'hidden_bash'), /Call this tool from inside codemode/);
  assert.match(result(f.requests.at(-1)!, 'nested_bash'), /NESTED_PRIVATE:unset/);
  return run;
}

test('PH-05 only mode hides direct calls and retains nested Bash across reload', async t => {
  await visibilityFixture(t);
  const settings = { quietStartup: true, retry: { enabled: false }, codemode: { mode: 'on' } };
  const f = await fixture(t, { settings });
  f.script(
    async request => {
      assert.deepEqual(names(request), ['bash', 'codemode']);
      await writeFile(join(f.agentDir, 'settings.json'), JSON.stringify({ ...settings, codemode: { mode: 'only' } }));
      return text('ON_MODE_DONE');
    },
    request => {
      assert.deepEqual(names(request), ['codemode']);
      return evalCell('reload_nested_bash', 'print(await sh("printf RELOADED_SHELL_WORKS"));');
    },
    request => {
      assert.deepEqual(names(request), ['codemode']);
      assert.match(result(request, 'reload_nested_bash'), /RELOADED_SHELL_WORKS/);
      return text('ONLY_MODE_DONE');
    },
  );
  const reloadHook = join(f.root, 'reload-fixture.mjs');
  await writeFile(reloadHook, `export default pi => {
    pi.registerCommand('fixture-reload', {
      description: 'Reload the native Pi session',
      handler: async (_args, ctx) => { await ctx.reload(); },
    });
  };`);
  const run = await f.run(['Check on mode.', '/fixture-reload', 'Check only mode after reload.'],
    ['--no-approve', '-e', reloadHook]);
  assert.equal(run.code, 0, run.stderr);
  assert.match(run.stdout, /ONLY_MODE_DONE/);
  assert.equal(f.requests.length, 3);
});

async function stdioServer(f: Awaited<ReturnType<typeof fixture>>, autoEnableCodemode: boolean) {
  const script = join(f.root, 'codemode-mcp-fixture.mjs');
  await writeFile(script, `import { createInterface } from 'node:readline';
for await (const line of createInterface({ input: process.stdin })) {
  const request = JSON.parse(line);
  if (request.id === undefined) continue;
  const result = {
    initialize: { protocolVersion: request.params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } },
    'tools/list': { tools: [{ name: 'echo', description: 'Echo the fixture value', inputSchema: { type: 'object', properties: { value: { type: 'string' } }, required: ['value'] } }] },
    'tools/call': { content: [{ type: 'text', text: request.params?.arguments?.value }], structuredContent: { echo: request.params?.arguments?.value } },
  }[request.method] ?? {};
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }) + '\\n');
}
`);
  await writeFile(join(f.agentDir, 'mcp.json'), JSON.stringify({ autoEnableCodemode,
    mcpServers: { fixture: { command: process.execPath, args: [script], exposure: 'codemode' } },
  }));
}

test('PH-05 MCP auto-activation honors the native switch and hard exclusion', async t => {
  for (const [auto, excluded] of [[true, false], [false, false], [true, true]]) {
    const f = await fixture(t, { settings: { defaultTools: ['bash'] } });
    await stdioServer(f, auto);
    if (auto && !excluded) {
      f.script(request => {
        assert.deepEqual(names(request), ['bash', 'codemode']);
        return evalCell('mcp_echo', 'print((await tool.mcp__fixture__echo({value:"ECHO_OK"})).structuredContent.echo); print(typeof context_path === "function" && !(await api()).includes("context_memory"));');
      }, request => {
        assert.match(result(request, 'mcp_echo'), /^ECHO_OK\s+true\s*$/);
        return text('MCP_OK');
      });
    } else {
      f.script(request => {
        assert.deepEqual(names(request), ['bash']);
        assert.doesNotMatch(system(request), /context_path/);
        return toolCall('unavailable_bridge', 'codemode', { language: 'js', code: 'print(await context_path());' });
      }, request => {
        assert.deepEqual(names(request), ['bash']);
        assert.match(result(request, 'unavailable_bridge'), /unknown|not found|not available/i);
        return text('MCP_OK');
      });
    }
    const run = await f.run('Check MCP activation.', excluded ? ['--exclude-tools', 'codemode'] : []);
    assert.equal(run.code, 0, run.stderr);
    assert.match(run.stdout, /MCP_OK/);
  }
});

test('PH-11 describes effective Codemode visibility and correlates denied direct calls', async t => {
  const run = await visibilityFixture(t, true);
  assert.doesNotMatch(run.stderr, /DIRECT_PRIVATE_EXECUTED|NESTED_PRIVATE|PILCROW_DIRECT_MARKER/);
  const records = run.stderr.trim().split('\n').map(line => JSON.parse(line));
  const profile = records.find(record => record.signal === 'span' && record.operation === 'extension.profile_check');
  assert.ok(profile);
  assert.equal(profile.codemode_mode, 'only');
  assert.equal(profile.codemode_active, true);
  assert.equal(profile.bash_direct, false);
  for (const [operation, expected] of [['extension.profile_check', 'success'], ['eval.run', 'success'], ['tool.denial', 'denied']]) {
    const span = records.find(record => record.signal === 'span' && record.operation === operation);
    assert.ok(span, operation);
    assert.equal(span.outcome, expected);
    assert.equal(span.run_id, profile.run_id);
    assert.ok(typeof span.duration_ms === 'number' && span.duration_ms >= 0);
    const correlated = records.filter(record => record.operation_id === span.operation_id);
    assert.deepEqual(correlated.map(record => record.signal), ['span', 'metric', 'metric', 'log']);
    assert.ok(correlated.every(record => record.run_id === span.run_id && record.outcome === span.outcome));
    assert.equal(correlated[1].value, 1);
    assert.equal(correlated[2].value, span.duration_ms);
    assert.equal(correlated[3].event, 'operation_finished');
    if (operation === 'tool.denial') assert.equal(correlated[3].reason, 'direct_call');
  }
  const quiet = await visibilityFixture(t);
  assert.equal(quiet.stderr, '');
});
