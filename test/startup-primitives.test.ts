import assert from 'node:assert/strict';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { createAgentSessionServices, ProjectTrustStore, SessionManager, SettingsManager } from '@earendil-works/pi-coding-agent';
import { fixture } from './fixture-provider.js';
import { StartupProjectTrust } from '../src/startup/project-trust.js';
import { resolveProfile, resolveSessionDir, selectStartupSession, type SessionSelectionUI } from '../src/startup/session-selection.js';
import { startupUI } from '../src/startup/ui.js';

test('Startup selection preserves profile and session directory precedence without trusting project settings', async t => {
  const f = await fixture(t);
  const oldProfile = process.env.PI_CODING_AGENT_DIR;
  const oldSessions = process.env.PI_CODING_AGENT_SESSION_DIR;
  t.after(() => {
    if (oldProfile === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = oldProfile;
    if (oldSessions === undefined) delete process.env.PI_CODING_AGENT_SESSION_DIR;
    else process.env.PI_CODING_AGENT_SESSION_DIR = oldSessions;
  });
  process.env.PI_CODING_AGENT_DIR = join(f.root, 'env-profile');
  assert.equal(resolveProfile([], f.cwd).agentDir, join(f.root, 'env-profile'));
  assert.deepEqual(resolveProfile(['--agent-dir', '../explicit-profile', '--', '--agent-dir', 'prompt'], f.cwd), {
    agentDir: join(f.root, 'explicit-profile'), args: ['--', '--agent-dir', 'prompt'],
  });
  await mkdir(join(f.cwd, '.pi'));
  const projectSessions = join(f.root, 'project-sessions');
  await writeFile(join(f.cwd, '.pi', 'settings.json'), JSON.stringify({ sessionDir: projectSessions }));
  const settings = SettingsManager.create(f.cwd, f.agentDir);
  process.env.PI_CODING_AGENT_SESSION_DIR = f.sessionDir;
  assert.equal(resolveSessionDir('../flag-sessions', settings), '../flag-sessions');
  assert.equal(resolveSessionDir(undefined, settings), f.sessionDir);
  delete process.env.PI_CODING_AGENT_SESSION_DIR;
  assert.equal(resolveSessionDir(undefined, settings), projectSessions);
  assert.equal(SettingsManager.create(f.cwd, f.agentDir, { projectTrusted: false }).getSessionDir(), undefined);
});

test('Startup selectors preserve native reopen, fork, cancellation and session identity', async t => {
  const f = await fixture(t);
  const other = join(f.root, 'other');
  await mkdir(other);
  const initial = SessionManager.create(other, f.sessionDir, { id: 'existing-id' });
  initial.appendMessage({ role: 'user', content: 'history', timestamp: 0 });
  initial.appendMessage({ role: 'assistant', content: [], api: 'openai-completions', provider: 'fixture', model: 'probe',
    stopReason: 'stop', timestamp: 1, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } });
  const path = initial.getSessionFile()!;
  await access(path);
  const ui: SessionSelectionUI = {
    pickSession: async () => path,
    confirmCrossProjectFork: async () => { throw new Error('an explicit path must open without a fork prompt'); },
    missingWorkingDirectory: async () => { throw new Error('fixture cwd exists'); },
  };
  for (const selector of [{ session: path }, { resume: true }, { session: 'existing' }, { sessionId: 'existing-id' }]) {
    const opened = await selectStartupSession(selector, other, f.sessionDir, ui);
    assert.equal(opened?.getSessionFile(), path);
    assert.equal(opened?.getSessionId(), 'existing-id');
    assert.equal(opened?.getCwd(), other);
  }
  assert.equal(await selectStartupSession({ resume: true }, f.cwd, f.sessionDir, { ...ui, pickSession: async () => undefined }), undefined);
  const fork = await selectStartupSession({ fork: path, sessionId: 'fixture-fork', name: '  fork title  ' }, f.cwd, f.sessionDir, ui);
  assert.equal(fork?.getCwd(), f.cwd);
  assert.equal(fork?.getSessionId(), 'fixture-fork');
  assert.equal(fork?.getSessionName(), 'fork title');
  await assert.rejects(() => selectStartupSession({ fork: path, noSession: true }, f.cwd, f.sessionDir, ui), /cannot be combined/);
});

test('Startup trust keeps project code unloaded until override, policy or user decision allows it', async t => {
  const f = await fixture(t, { settings: { defaultProjectTrust: 'ask' } });
  const projectExtensions = join(f.cwd, '.pi', 'extensions');
  await mkdir(projectExtensions, { recursive: true });
  await writeFile(join(projectExtensions, 'project.ts'), 'export default pi => pi.registerCommand("project-fixture", {handler: async () => {}});');
  const global = SettingsManager.create(f.cwd, f.agentDir, { projectTrusted: false });
  const store = new ProjectTrustStore(f.agentDir);
  const headless = startupUI(global, 'json').trustContext(f.cwd);
  const prepare = async (choice?: RegExp, override?: boolean, policy = new StartupProjectTrust({
    agentDir: f.agentDir, override, defaultTrust: 'ask', report: (_path, error) => assert.fail(String(error)),
  })) => {
    const context = choice ? { ...headless, mode: 'tui' as const, hasUI: true, ui: { ...headless.ui,
      select: async (_title: string, options: string[]) => options.find(label => choice.test(label)),
    } } : headless;
    const services = await createAgentSessionServices({ cwd: f.cwd, agentDir: f.agentDir, ...policy.forDirectory(context) });
    const commands = services.resourceLoader.getExtensions().extensions.flatMap(ext => [...ext.commands.keys()]);
    return { trusted: services.settingsManager.isProjectTrusted(), projectLoaded: commands.includes('project-fixture') };
  };
  const denied = { trusted: false, projectLoaded: false };
  const allowed = { trusted: true, projectLoaded: true };
  assert.deepEqual(await prepare(), denied);
  assert.deepEqual(await prepare(/never-select/), denied);
  const thisRun = new StartupProjectTrust({ agentDir: f.agentDir, defaultTrust: 'ask', report: (_path, error) => assert.fail(String(error)) });
  assert.deepEqual(await prepare(/^Trust \(this session only\)$/, undefined, thisRun), allowed);
  assert.equal(store.get(f.cwd), null);
  assert.deepEqual(await prepare(undefined, undefined, thisRun), allowed);
  assert.deepEqual(await prepare(/^Trust parent folder/), allowed);
  assert.equal(store.get(join(f.cwd, '..')), true);
  assert.deepEqual(await prepare(undefined, false), denied);
  assert.deepEqual(await prepare(), allowed);
  const userExtensions = join(f.agentDir, 'extensions');
  await mkdir(userExtensions);
  await writeFile(join(userExtensions, 'policy.ts'), 'export default pi => pi.on("project_trust", () => ({ trusted: "no" }));');
  assert.deepEqual(await prepare(), denied);
  assert.deepEqual(await prepare(undefined, true), allowed);
});
