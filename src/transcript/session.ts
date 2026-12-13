import { createHash } from 'node:crypto';
import { chmodSync, closeSync, constants, copyFileSync, fstatSync, lstatSync,
  openSync, readFileSync, readSync, renameSync, rmSync, writeFileSync, fsyncSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CURRENT_SESSION_VERSION, SessionManager, convertToLlm, parseSessionEntries } from '@earendil-works/pi-coding-agent';
import { makeTranscriptDirectory } from './ownership.js';
import { InvalidTranscript, validateToolBatches, type TranscriptRevision } from './snapshot.js';

type NativeMessage = ReturnType<typeof convertToLlm>[number];
type SystemMessage = Extract<NativeMessage, { role: 'system' }>;

// Only the owning host can activate a draft. The canonical manager never sees
// speculative entries; native Pi reads and writes a real SessionManager either way.
export class TranscriptSession {
  readonly manager: SessionManager;
  #active: SessionManager;
  #trial?: {
    original: SessionManager;
    revision: SessionManager;
    baseline: string | undefined;
    originalEntries: number;
    stagedEntries: number;
  };

  constructor(original: SessionManager) {
    this.#active = original;
    this.manager = new Proxy(original, {
      get: (_target, key) => {
        const receiver = key === 'getSessionFile' || key === 'getCustomSessionDir' ||
          key === 'getSessionDir' || key === 'isPersisted' ? this.#trial?.original ?? this.#active : this.#active;
        const value = Reflect.get(receiver, key, receiver);
        return typeof value === 'function' ? value.bind(receiver) : value;
      },
    });
  }

  get pending(): boolean { return this.#trial !== undefined; }

  begin(anchor: string, revision: TranscriptRevision): void {
    if (this.#trial) throw new InvalidTranscript();
    const original = this.#active;
    const branch = original.getBranch();
    const at = branch.findIndex(entry => entry.id === anchor);
    const header = original.getHeader();
    if (!header || header.version !== CURRENT_SESSION_VERSION || at < 0) throw new InvalidTranscript();
    const old = original.getEntries();
    const canonical = original.getSessionFile();
    const baseline = canonical === undefined ? undefined : fingerprint(canonical);
    if (canonical !== undefined) {
      // Reject a writer that diverged before staging started as well as one
      // that appended between staging and publication. Disk is not a lock.
      const entries = parseSessionEntries(readFileSync(canonical, 'utf8'));
      if (JSON.stringify(entries) !== JSON.stringify([header, ...old]) || fingerprint(canonical) !== baseline)
        throw new InvalidTranscript();
    }
    const trial = SessionManager.inMemory(original.getCwd(), undefined, [header, ...old]);
    // Keep a shared non-conversation root where Pi recorded the initial model.
    // Never use a prior summary or context edit as the parent of the new prefix.
    const base = branch[0];
    if (base?.type === 'model_change' || base?.type === 'thinking_level_change') trial.branch(base.id);
    else trial.resetLeaf();
    const state = original.buildSessionProjection();
    const anchorView = SessionManager.inMemory(original.getCwd(), undefined, [header, ...old]);
    anchorView.branch(anchor);
    const savedSystem = systemState(anchorView.buildSessionProjection().messages);
    if (state.model) trial.appendModelChange(state.model.provider, state.model.modelId);
    trial.appendThinkingLevelChange(state.thinkingLevel);
    if (savedSystem) trial.appendMessage(savedSystem);
    for (const message of revision.prefix) trial.appendMessage(message);
    for (const entry of branch.slice(at + 1)) {
      switch (entry.type) {
        case 'message':
          // Earlier calls are context only. Keep the current batch and its
          // display/provenance data. The original branch owns the actual usage.
          if (entry.message.role === 'assistant') {
            trial.appendMessage({ ...entry.message, usage: emptyUsage });
          } else if (entry.message.role === 'toolResult') {
            const { usage: _usage, ...result } = entry.message;
            trial.appendMessage(result);
          } else if (entry.message.role === 'user' || entry.message.role === 'system' || entry.message.role === 'bashExecution') {
            trial.appendMessage(entry.message);
          } else throw new InvalidTranscript();
          break;
        case 'custom_message':
          trial.appendCustomMessageEntry(entry.customType, entry.content, entry.display, entry.details);
          break;
        // Metadata and accounting here already exist in the original history;
        // never duplicate state changes or carry a post-anchor projection edit
        // that might target a remapped message or add a competing summary.
        case 'model_change': case 'thinking_level_change': case 'usage': case 'session_info': case 'label': case 'custom':
          break;
        default: throw new InvalidTranscript();
      }
    }
    validateToolBatches(convertToLlm(trial.buildSessionProjection().messages));
    this.#trial = { original, revision: trial, baseline, originalEntries: old.length, stagedEntries: trial.getEntries().length };
    this.#active = trial;
  }

  rollback(): void {
    const trial = this.#trial;
    if (!trial) return;
    this.#trial = undefined;
    this.#active = trial.original;
    for (const entry of trial.revision.getEntries().slice(trial.stagedEntries)) {
      if (entry.type === 'message' && entry.message.role === 'user')
        trial.original.appendMessage(entry.message);
    }
  }

  assertCurrent(): void {
    const trial = this.#trial;
    const path = trial?.original.getSessionFile();
    if (path !== undefined && fingerprint(path) !== trial?.baseline) throw new InvalidTranscript();
  }

  accept(): void {
    const trial = this.#trial;
    if (!trial) return;
    const path = trial.original.getSessionFile();
    if (path === undefined) {
      this.#trial = undefined;
      return;
    }
    const additions = trial.revision.getEntries().slice(trial.originalEntries);
    if (additions.length === 0 || !trial.baseline) throw new InvalidTranscript();
    this.assertCurrent();
    const directory = makeTranscriptDirectory(dirname(path), 'stage');
    const replacement = join(directory, 'session.jsonl');
    try {
      // A native resume sees a complete old or new branch; no staging file is
      // required to discover, open, or continue the accepted session.
      copyFileSync(path, replacement, constants.COPYFILE_EXCL);
      if (fingerprint(replacement) !== trial.baseline) throw new InvalidTranscript();
      const mode = lstatSync(path).mode & 0o777;
      chmodSync(replacement, mode);
      const fd = openSync(replacement, constants.O_WRONLY | constants.O_APPEND | constants.O_NOFOLLOW);
      try {
        // The extra newline also handles imported JSONL without a terminal newline.
        writeFileSync(fd, '\n');
        for (const entry of additions) writeFileSync(fd, JSON.stringify(entry) + '\n');
        fsyncSync(fd);
      } finally { closeSync(fd); }
      if (fingerprint(path) !== trial.baseline) throw new InvalidTranscript();
      renameSync(replacement, path);
      trial.original.setSessionFile(path);
      this.#active = trial.original;
      this.#trial = undefined;
    } finally { rmSync(directory, { recursive: true, force: true }); }
  }
}

const emptyUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };

function systemState(messages: Parameters<typeof convertToLlm>[0]): SystemMessage | undefined {
  const sections: NonNullable<SystemMessage['sections']> = Object.create(null);
  const tools = new Map<string, NonNullable<SystemMessage['toolsAdded']>[number]>();
  const content: string[] = [];
  let timestamp: number | undefined;
  for (const message of messages) {
    if (message.role !== 'system') continue;
    timestamp ??= message.timestamp;
    const text = typeof message.content === 'string' ? message.content : message.content.map(part => part.text).join('');
    if (text) content.push(text);
    for (const [name, value] of Object.entries(message.sections ?? {})) {
      if (value === null) delete sections[name]; else sections[name] = value;
    }
    for (const tool of message.toolsRemoved ?? []) tools.delete(tool.name);
    for (const tool of message.toolsAdded ?? []) tools.set(tool.name, tool);
  }
  if (timestamp === undefined) return undefined;
  return { role: 'system', content: content.join('\n\n'), timestamp,
    ...(Object.keys(sections).length ? { sections } : {}), ...(tools.size ? { toolsAdded: [...tools.values()] } : {}) };
}

function fingerprint(path: string): string {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const before = fstatSync(fd, { bigint: true });
    if (!before.isFile() || before.nlink !== 1n) throw new InvalidTranscript();
    const hash = createHash('sha256');
    const block = Buffer.allocUnsafe(128 * 1024);
    let total = 0n;
    while (total < before.size) {
      const n = readSync(fd, block, 0, Number(BigInt(block.length) < before.size - total ? BigInt(block.length) : before.size - total), null);
      if (n === 0) throw new InvalidTranscript();
      total += BigInt(n);
      hash.update(block.subarray(0, n));
    }
    const after = fstatSync(fd, { bigint: true });
    const live = lstatSync(path, { bigint: true });
    if (before.size !== after.size || before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs ||
        live.ino !== after.ino || live.dev !== after.dev || live.size !== after.size || live.ctimeNs !== after.ctimeNs)
      throw new InvalidTranscript();
    return hash.digest('hex');
  } finally { closeSync(fd); }
}
