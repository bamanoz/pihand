import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';

export type Operation = 'cli.version' | 'pihand.run' | 'provider.turn' | 'context.edit' | 'context.cleanup' | 'context.compact' | 'tool.denial' | 'extension.profile_check' | 'bash.run' | 'bash.init' | 'supervisor.run' | 'supervisor.restart' | 'eval.run' | 'mcp.bash.dispatch';
export type Outcome = 'success' | 'denied' | 'error' | 'aborted';
export type Reason = 'invalid_manifest' | 'invalid_target' | 'empty_content' | 'mutation_limit' | 'parent_failed' | 'invalid_boundary' |
  'shutdown' | 'manual' | 'threshold' | 'overflow' | 'direct_call' | 'trusted' | 'untrusted' | 'tool_policy' | 'provider_error' |
  'invalid_timeout' | 'timeout' | 'cancelled' | 'nonzero_exit' | 'runtime_failure' | 'owner_unverified' | 'orphan_removed';
export type Finish = (outcome: Outcome, reason?: Reason) => void;
export interface ProfileLoadout {
  codemode_mode: 'on' | 'only';
  codemode_active: boolean;
  bash_direct: boolean;
}
export interface Diagnostics {
  start(operation: Operation, language?: 'js' | 'py', profile?: ProfileLoadout): Finish;
}

const noop = () => {};
const reasons = new Set([
  'invalid_manifest', 'invalid_target', 'empty_content', 'mutation_limit', 'parent_failed', 'invalid_boundary',
  'shutdown', 'manual', 'threshold', 'overflow', 'direct_call', 'trusted', 'untrusted',
  'tool_policy', 'provider_error',
  'invalid_timeout', 'timeout', 'cancelled', 'nonzero_exit', 'runtime_failure', 'owner_unverified', 'orphan_removed',
]);
const outcomes = new Set(['success', 'denied', 'error', 'aborted']);

export function createDiagnostics(enabled = (process.env.PILCROW_DIAGNOSTICS ?? process.env.PIHAND_DIAGNOSTICS) === '1', run_id: string = randomUUID()): Diagnostics {
  if (!enabled) return { start: () => noop };
  return {
    start(operation, language, profile) {
      const operation_id = randomUUID();
      const start = performance.now();
      let finished = false;
      return (outcome, reason) => {
        if (finished) return;
        finished = true;
        const duration_ms = performance.now() - start;
        const identity = { run_id, operation_id, operation, outcome: outcomes.has(outcome) ? outcome : 'error',
          ...(operation === 'extension.profile_check' && profile ? profile : {}),
          ...(operation === 'eval.run' && (language === 'js' || language === 'py') ? { language } : {}) };
        const detail = reason !== undefined && reasons.has(reason) ? { reason } : {};
        const records = [
          { signal: 'span', ...identity, ...detail, duration_ms },
          { signal: 'metric', ...identity, name: 'pihand_operations_total', value: 1 },
          { signal: 'metric', ...identity, name: 'pihand_operation_duration_ms', value: duration_ms },
          { signal: 'log', ...identity, ...detail, event: 'operation_finished' },
        ];
        process.stderr.write(records.map(record => JSON.stringify(record)).join('\n') + '\n');
      };
    },
  };
}
