import { performance } from 'node:perf_hooks';
import type {
  CompactionEntryDraft,
  ContextEditEntryDraft,
  ExtensionAPI,
  ExtensionContext,
  ProjectedSessionEntry,
  SessionBeforeCompactEvent,
  SessionEntry,
  SessionMessageEntry,
} from '@earendil-works/pi-coding-agent';
import { Type } from 'typebox';
import type { Diagnostics, Finish, Outcome, Reason } from './diagnostics.js';

const MEMORY_TOOL = 'context_memory';
const CODEMODE_TOOL = 'codemode';

type ReadonlySessionManager = ExtensionContext['sessionManager'];
type CompactionReason = SessionBeforeCompactEvent['reason'];
type MemoryDraft = CompactionEntryDraft | (ContextEditEntryDraft & { replacement: { content: string } });
type PendingEdit = {
  toolCallId: string;
  parentId: string;
  draft: MemoryDraft;
  finish: Finish;
  nestedSucceeded: boolean;
  parentFailed: boolean;
};
type AwaitingCommit = PendingEdit & { leaf: string | null };

function* earlierResults(entries: readonly ProjectedSessionEntry[], assistantEntryId?: string) {
  const end = assistantEntryId === undefined
    ? entries.findLastIndex(({ messages }) => messages.some(message => message.role === 'assistant'))
    : entries.findIndex(({ sourceEntry }) => sourceEntry.id === assistantEntryId);
  for (let index = 0; index < end; index++) {
    const { sourceEntry, messages } = entries[index];
    for (const message of messages) {
      if (message.role === 'toolResult') {
        yield { id: sourceEntry.id, toolName: message.toolName, toolCallId: message.toolCallId };
      }
    }
  }
}

function completed(message: SessionMessageEntry['message']): boolean {
  return message.role === 'assistant' && message.stopReason !== 'error' && message.stopReason !== 'aborted';
}

function sessionUsage(entries: readonly SessionEntry[]) {
  let input = 0, output = 0, cacheRead = 0, cacheWrite = 0, cost = 0;
  let priced = false, unpriced = false;
  // Match Pi's totals over the whole raw session, including summarized and sibling history.
  for (const entry of entries) {
    const usage = entry.type === 'message'
      ? (entry.message.role === 'assistant' || entry.message.role === 'toolResult' ? entry.message.usage : undefined)
      : (entry.type === 'usage' || entry.type === 'compaction' || entry.type === 'branch_summary' ? entry.usage : undefined);
    if (!usage) continue;
    input += usage.input;
    output += usage.output;
    cacheRead += usage.cacheRead;
    cacheWrite += usage.cacheWrite;
    const total = usage.cost?.total;
    // Pi also writes zero when pricing is absent; an explicit provider total can prove zero.
    if (typeof total === 'number' && Number.isFinite(total) && (total > 0 || usage.cost.totalFromProvider === true)) {
      priced = true;
      cost += total;
    } else if (usage.totalTokens || usage.input || usage.output || usage.cacheRead || usage.cacheWrite) {
      unpriced = true;
    }
  }
  return { input, output, cacheRead, cacheWrite, cost: priced && !unpriced ? cost : 'unknown' as const };
}

function appendedEdit(manager: ReadonlySessionManager, { draft, leaf }: AwaitingCommit): boolean {
  // Pi applies the validated drafts after all boundary handlers have returned.
  for (let id = manager.getLeafId(); id !== null && id !== leaf;) {
    const entry = manager.getEntry(id);
    if (!entry) break;
    if (draft.type === 'compaction') {
      if (entry.type === 'compaction' && entry.firstKeptEntryId === entry.id && entry.summary === draft.summary) return true;
    } else if (entry.type === 'context_edit' && entry.targetId === draft.targetId) {
      const content = entry.replacement?.content;
      if (Array.isArray(content) && content.length === 1 && content[0]?.type === 'text' &&
        content[0].text === draft.replacement.content) return true;
    }
    id = entry.parentId;
  }
  return false;
}

export function installContext(pi: ExtensionAPI, diagnostics: Diagnostics, requestHint?: () => string | undefined): void {
  const parentCalls = new Set<string>();
  const memoryCalls = new Map<string, string>();
  const compactions = new Map<CompactionReason, Finish>();
  let pending: PendingEdit | undefined;
  let awaitingCommit: AwaitingCommit | undefined;
  let turns = 0;
  let startedAt: number | undefined;

  function clearTurn() {
    parentCalls.clear();
    memoryCalls.clear();
    const edit = pending;
    pending = undefined;
    return edit;
  }

  function observeCommit(manager: ReadonlySessionManager) {
    if (!awaitingCommit) return;
    const edit = awaitingCommit;
    awaitingCommit = undefined;
    if (appendedEdit(manager, edit)) edit.finish('success');
    else edit.finish('error', 'invalid_boundary');
  }

  pi.on('session_start', (_event, ctx) => {
    turns = 0;
    for (const entry of ctx.sessionManager.getEntries()) {
      if (entry.type === 'message' && completed(entry.message)) turns++;
    }
  });
  // Pi restarts the agent loop on recovery, but only settles once for the whole run.
  pi.on('agent_start', () => { startedAt ??= performance.now(); });

  pi.on('tool_call', ({ toolName, toolCallId, parentToolCallId }) => {
    if (toolName === CODEMODE_TOOL && !parentToolCallId) parentCalls.add(toolCallId);
    if (toolName !== MEMORY_TOOL) return;
    if (parentToolCallId === undefined || !parentCalls.has(parentToolCallId)) {
      diagnostics.start('tool.denial')('denied', 'direct_call');
      return { block: true, reason: 'Call context_memory from inside a model-issued codemode cell.' };
    }
    memoryCalls.set(toolCallId, parentToolCallId);
  });

  const parameters = Type.Object({
    action: Type.Union([Type.Literal('list'), Type.Literal('replace'), Type.Literal('checkpoint')]),
    targetId: Type.Optional(Type.String({ description: 'Entry ID returned by list; required for replace.' })),
    content: Type.Optional(Type.String({ description: 'Replacement text or full checkpoint; must not be blank.' })),
  });
  pi.registerTool<typeof parameters, undefined, unknown>({
    name: MEMORY_TOOL,
    label: 'Context memory',
    description: 'List earlier tool results by session entry ID, replace one result with text, or checkpoint the whole conversation. One edit per turn; applied only after the requesting codemode cell succeeds.',
    exposure: 'codemode',
    parameters,
    async execute(toolCallId, { action, targetId, content }, signal, _onUpdate, ctx) {
      const parentId = memoryCalls.get(toolCallId);
      memoryCalls.delete(toolCallId);
      if (!parentId) throw new Error('Call context_memory from inside a model-issued codemode cell.');
      signal?.throwIfAborted();
      const results = () => earlierResults(ctx.sessionManager.buildSessionProjection().entries);
      if (action === 'list') return { content: [{ type: 'text', text: JSON.stringify([...results()]) }], details: undefined };

      const finish = diagnostics.start('context.edit');
      function deny(reason: Reason, message: string): never {
        finish('denied', reason);
        throw new Error(message);
      }
      if (!content?.trim()) deny('empty_content', 'Context edit content must not be blank.');
      if (pending) deny('mutation_limit', 'Only one context edit may be staged per turn.');
      const target = action === 'replace' ? results().find(({ id }) => id === targetId) : undefined;
      if (action === 'replace' && !target) {
        deny('invalid_target', 'Target must be an earlier projected tool result. Use context_memory list to find its entry ID.');
      }
      const draft: MemoryDraft = target
        ? { type: 'context_edit', targetId: target.id, replacement: { content } }
        : { type: 'compaction', summary: content, firstKeptEntryId: null };
      pending = { toolCallId, parentId, draft, finish, nestedSucceeded: false, parentFailed: false };
      return {
        content: [{ type: 'text', text: 'Context edit staged; it takes effect if this codemode cell succeeds.' }],
        details: undefined,
      };
    },
  });

  pi.on('tool_execution_end', ({ parentToolCallId, toolCallId, isError }) => {
    if (pending && parentToolCallId === pending.parentId && toolCallId === pending.toolCallId) {
      pending.nestedSucceeded = !isError;
    }
  });
  pi.on('tool_result', ({ toolName, parentToolCallId, toolCallId, isError }) => {
    if (pending && toolName === CODEMODE_TOOL && !parentToolCallId && toolCallId === pending.parentId && isError) {
      pending.parentFailed = true;
    }
  });

  pi.on('turn_end', (event, ctx) => {
    if (event.outcome === 'completed' && completed(event.message)) turns++;
    const edit = clearTurn();
    if (!edit) return;
    const result = event.toolResults.find(message => message.role === 'toolResult' &&
      message.toolName === CODEMODE_TOOL && message.toolCallId === edit.parentId);
    if (event.outcome === 'aborted' || ctx.signal?.aborted) {
      edit.finish('aborted', 'parent_failed');
      return;
    }
    if (event.outcome !== 'completed' || !edit.nestedSucceeded || edit.parentFailed || !result || result.isError) {
      edit.finish('error', 'parent_failed');
      return;
    }
    const { draft } = edit;
    if (draft.type === 'context_edit' && !earlierResults(event.context.contextEntries, event.messageEntryId)
      .some(({ id }) => id === draft.targetId)) {
      edit.finish('denied', 'invalid_boundary');
      return;
    }
    awaitingCommit = { ...edit, leaf: ctx.sessionManager.getLeafId() };
    return { entries: [...event.entries, draft] };
  });

  pi.on('context', (event, ctx) => {
    observeCommit(ctx.sessionManager);
    const usage = sessionUsage(ctx.sessionManager.getEntries());
    const context = ctx.getContextUsage();
    const elapsed = startedAt === undefined ? 0 : Math.floor(performance.now() - startedAt);
    const meter = `[pihand meter] completed_turns=${turns} context_tokens=${context?.tokens ?? 'unknown'}/${context?.contextWindow ?? 'unknown'}` +
      ` input_tokens=${usage.input} output_tokens=${usage.output} cache_read_tokens=${usage.cacheRead} cache_write_tokens=${usage.cacheWrite}` +
      ` cost_usd=${usage.cost} elapsed_ms=${elapsed}`;
    // The request transform never persists its result. Place the meter after the complete tool batch.
    const hint = requestHint?.();
    return { messages: [...event.messages, { role: 'user', content: hint ? meter + '\n' + hint : meter, timestamp: Date.now() }] };
  });

  pi.on('agent_end', (_event, ctx) => {
    clearTurn()?.finish('error', 'parent_failed');
    observeCommit(ctx.sessionManager);
  });
  pi.on('agent_settled', () => { startedAt = undefined; });

  pi.on('session_before_compact', ({ reason }) => {
    compactions.set(reason, diagnostics.start('context.compact'));
  });
  function finishCompaction(reason: CompactionReason, outcome: Exclude<Outcome, 'denied'>) {
    // Pi can reject before the prepare hook (for example on a second overflow).
    (compactions.get(reason) ?? diagnostics.start('context.compact'))(outcome, reason);
    compactions.delete(reason);
  }
  pi.on('session_compact', ({ reason }) => finishCompaction(reason, 'success'));
  pi.on('session_compact_failed', ({ reason, aborted }) => finishCompaction(reason, aborted ? 'aborted' : 'error'));
  pi.on('session_shutdown', () => {
    clearTurn()?.finish('aborted', 'shutdown');
    awaitingCommit?.finish('aborted', 'shutdown');
    awaitingCommit = undefined;
    for (const finish of compactions.values()) finish('aborted', 'shutdown');
    compactions.clear();
    startedAt = undefined;
  });
}
