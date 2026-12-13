import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAgentDir, SessionManager, type Args, type SettingsManager } from '@earendil-works/pi-coding-agent';

// The public SDK reads the profile lazily. Keep the flag visible to SDK helpers
// and extensions for the lifetime of this CLI process, as in stock Pi.
export function resolveProfile(argv: readonly string[], cwd: string): { agentDir: string; args: string[] } {
  const args: string[] = [];
  let explicit: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') { args.push(...argv.slice(i)); break; }
    if (arg !== '--agent-dir') { args.push(arg); continue; }
    explicit = argv[++i];
    if (!explicit) throw new Error('--agent-dir requires a directory');
  }
  if (explicit !== undefined) process.env.PI_CODING_AGENT_DIR = startupPath(cwd, explicit);
  return { agentDir: startupPath(cwd, getAgentDir()), args };
}

export function startupPath(cwd: string, path: string): string {
  return resolve(cwd, normalizeStartupPath(path));
}

function normalizeStartupPath(path: string): string {
  if (path.startsWith('file://')) return fileURLToPath(path);
  if (path === '~') return homedir();
  if (path.startsWith('~/') || process.platform === 'win32' && path.startsWith('~\\')) return resolve(homedir(), path.slice(2));
  if (process.platform === 'win32' && !path.includes('\\')) {
    const drive = /^\/(?:mnt\/|cygdrive\/)?([a-z])(?:\/(.*))?$/i.exec(path);
    if (drive) return drive[1].toUpperCase() + ':\\' + (drive[2] ?? '').replaceAll('/', '\\');
  }
  return path;
}

export function resolveSessionDir(flag: string | undefined, settings: SettingsManager): string | undefined {
  // Use the pre-trust settings manager for this lookup alone. Its project
  // settings must not be carried into the runtime resource loader.
  const path = flag || process.env.PI_CODING_AGENT_SESSION_DIR || settings.getSessionDir();
  return path ? normalizeStartupPath(path) : undefined;
}

export interface SessionSelectionUI {
  pickSession(cwd: string, directory: string | undefined): Promise<string | undefined>;
  confirmCrossProjectFork(project: string): Promise<boolean>;
  missingWorkingDirectory(path: string, storedCwd: string, currentCwd: string): Promise<'continue' | 'fork' | undefined>;
}

type Selector = Pick<Args, 'continue' | 'resume' | 'session' | 'noSession' | 'sessionId' | 'fork' | 'name'>;
type Match = { path: string; crossProject?: string };

async function findSession(value: string, cwd: string, directory: string | undefined): Promise<Match> {
  if (/[/\\]/.test(value) || value.endsWith('.jsonl')) return { path: startupPath(cwd, value) };
  const exact = SessionManager.findById(cwd, value, directory);
  if (exact) return { path: exact };
  const local = (await SessionManager.list(cwd, directory)).find(session => session.id.startsWith(value));
  if (local) return { path: local.path };
  const all = await SessionManager.listAll(directory);
  const other = all.find(session => session.id === value) ?? all.find(session => session.id.startsWith(value));
  if (!other) throw new Error(`No session found matching '${value}'`);
  return { path: other.path, crossProject: other.cwd };
}

async function select(args: Selector, cwd: string, directory: string | undefined, ui: SessionSelectionUI) {
  const options = args.sessionId === undefined ? undefined : { id: args.sessionId };
  if (args.noSession) return SessionManager.inMemory(cwd, options);
  if (args.fork) {
    if (args.sessionId && SessionManager.findById(cwd, args.sessionId, directory)) {
      throw new Error(`Session already exists with id '${args.sessionId}'`);
    }
    const { path } = await findSession(args.fork, cwd, directory);
    return SessionManager.forkFrom(path, cwd, directory, options);
  }
  if (args.session) {
    const { path, crossProject } = await findSession(args.session, cwd, directory);
    if (crossProject === undefined) return SessionManager.open(path, directory);
    return await ui.confirmCrossProjectFork(crossProject) ? SessionManager.forkFrom(path, cwd, directory) : undefined;
  }
  if (args.resume) {
    const path = await ui.pickSession(cwd, directory);
    return path === undefined ? undefined : SessionManager.open(path, directory);
  }
  if (args.continue) return SessionManager.continueRecent(cwd, directory);
  const existing = args.sessionId && SessionManager.findById(cwd, args.sessionId, directory);
  return existing ? SessionManager.open(existing, directory) : SessionManager.create(cwd, directory, options);
}

export async function selectStartupSession(args: Selector, cwd: string, directory: string | undefined, ui: SessionSelectionUI): Promise<SessionManager | undefined> {
  const selectors = [args.session && '--session', args.continue && '--continue', args.resume && '--resume'].filter(Boolean);
  if (args.fork && (selectors.length || args.noSession)) {
    throw new Error('--fork cannot be combined with ' + [...selectors, ...(args.noSession ? ['--no-session'] : [])].join(', '));
  }
  if (args.sessionId !== undefined) {
    if (selectors.length) throw new Error('--session-id cannot be combined with ' + selectors.join(', '));
    // Reject invalid IDs before lookup, even when the SDK would find a file.
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/.test(args.sessionId)) throw new Error("Session id must be non-empty, contain only alphanumeric characters, '-', '_', and '.', and start and end with an alphanumeric character");
  }
  const name = args.name?.trim();
  if (args.name !== undefined && !name) throw new Error('--name requires a non-empty value');
  let session = await select(args, cwd, directory, ui);
  if (!session) return;
  const path = session.getSessionFile();
  const storedCwd = session.getCwd();
  if (path && storedCwd && !existsSync(storedCwd)) {
    const action = await ui.missingWorkingDirectory(path, storedCwd, cwd);
    if (action === undefined) return;
    session = action === 'fork' ? SessionManager.forkFrom(path, cwd, directory) : SessionManager.open(path, directory, cwd);
  }
  if (name) session.appendSessionInfo(name);
  return session;
}
