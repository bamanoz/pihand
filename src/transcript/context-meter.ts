import { performance } from 'node:perf_hooks';
import type {
  ExtensionAPI,
  SessionBeforeCompactEvent,
  SessionEntry,
  SessionMessageEntry,
} from '@earendil-works/pi-coding-agent';
import type { Diagnostics, Finish, Outcome } from '../diagnostics.js';

type CompactionReason = SessionBeforeCompactEvent['reason'];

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

export function installContext(pi: ExtensionAPI, diagnostics: Diagnostics, requestHint?: () => string | undefined): void {
  const compactions = new Map<CompactionReason, Finish>();
  let turns = 0;
  let startedAt: number | undefined;

  pi.on('session_start', (_event, ctx) => {
    turns = 0;
    for (const entry of ctx.sessionManager.getEntries()) {
      if (entry.type === 'message' && completed(entry.message)) turns++;
    }
  });
  // Pi restarts the agent loop on recovery, but only settles once for the whole run.
  pi.on('agent_start', () => { startedAt ??= performance.now(); });

  pi.on('turn_end', ({ outcome, message }) => {
    if (outcome === 'completed' && completed(message)) turns++;
  });

  pi.on('context', (event, ctx) => {
    const usage = sessionUsage(ctx.sessionManager.getEntries());
    const context = ctx.getContextUsage();
    const elapsed = startedAt === undefined ? 0 : Math.floor(performance.now() - startedAt);
    const meter = `[pilcrow meter] completed_turns=${turns} context_tokens=${context?.tokens ?? 'unknown'}/${context?.contextWindow ?? 'unknown'}` +
      ` input_tokens=${usage.input} output_tokens=${usage.output} cache_read_tokens=${usage.cacheRead} cache_write_tokens=${usage.cacheWrite}` +
      ` cost_usd=${usage.cost} elapsed_ms=${elapsed}`;
    // The request transform never persists its result. Place the meter after the complete tool batch.
    const hint = requestHint?.();
    return { messages: [...event.messages, { role: 'user', content: hint ? meter + '\n' + hint : meter, timestamp: Date.now() }] };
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
    for (const finish of compactions.values()) finish('aborted', 'shutdown');
    compactions.clear();
    startedAt = undefined;
  });
}
