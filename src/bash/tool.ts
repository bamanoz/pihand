import { createBashToolDefinition, type BashOperations, type ExtensionAPI, type ExtensionToolContext } from '@earendil-works/pi-coding-agent';
import { openBashMcp } from './mcp.js';
import type { Diagnostics } from '../diagnostics.js';
import { ExecutionFailure } from '../execution-failure.js';
import { RetainedBash } from './retained-shell.js';
import type { TranscriptAccess } from '../transcript/access.js';

const bashTimeoutGraceMs = 1_000;
// Preserve the accepted timeout range with headroom without overflowing Node’s signed 32-bit timer.
const maxBashTimeoutMs = 2_147_483_647 - bashTimeoutGraceMs;

// Pi dispatches direct and nested Bash through this one session-owned tool.
// The adapter owns the invocation deadline, MCP lease and transcript overlay.
export function registerModelBash(pi: ExtensionAPI, diagnostics: Diagnostics, transcript?: TranscriptAccess): () => Promise<void> {
  const bash = new RetainedBash(diagnostics);
  const operations = (ctx: ExtensionToolContext, id: string): BashOperations => ({
    async exec(command, cwd, { onData, signal, timeout, env }) {
      const finish = diagnostics.start('bash.run');
      const timeoutMs = timeout === undefined ? undefined : timeout * 1000;
      if (timeoutMs !== undefined) {
        if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
          finish('denied', 'invalid_timeout');
          throw new Error('Invalid timeout: must be a finite number of seconds greater than zero');
        }
        if (timeoutMs > maxBashTimeoutMs) {
          finish('denied', 'invalid_timeout');
          throw new Error(`Invalid timeout: maximum is ${maxBashTimeoutMs / 1000} seconds`);
        }
      }
      const deadline = new AbortController();
      const invocationSignal = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
      const contextPath = await transcript?.path(id, 'bash', invocationSignal);
      let bridge: Awaited<ReturnType<typeof openBashMcp>>;
      let timer: NodeJS.Timeout | undefined;
      try {
        bridge = await openBashMcp(pi, ctx, diagnostics, invocationSignal);
        const result = await bash.run({ command, cwd, env, timeoutMs, contextPath, mcpEnv: bridge?.env,
          signal: invocationSignal, onData, onStart: () => {
            if (timeoutMs !== undefined) timer = setTimeout(() => deadline.abort(), timeoutMs);
          } });
        if (signal?.aborted) throw new ExecutionFailure('cancelled', 'aborted');
        if (result.timedOut || deadline.signal.aborted) throw new ExecutionFailure('timeout', `timeout:${timeout}`);
        if (result.cancelled) throw new ExecutionFailure('cancelled', 'aborted');
        finish(result.exitCode === 0 ? 'success' : 'error', result.exitCode === 0 ? undefined : result.exitCode === null ? 'runtime_failure' : 'nonzero_exit');
        return { exitCode: result.exitCode };
      } catch (error) {
        const reason = signal?.aborted ? 'cancelled' : deadline.signal.aborted ? 'timeout' :
          error instanceof ExecutionFailure ? error.reason : 'runtime_failure';
        finish(reason === 'cancelled' ? 'aborted' : 'error', reason);
        if (reason === 'timeout') throw new Error(`timeout:${timeout}`);
        if (reason === 'cancelled') throw new ExecutionFailure('cancelled', 'aborted');
        throw error;
      } finally {
        clearTimeout(timer);
        bridge?.close();
      }
    },
  });
  const bashTool = createBashToolDefinition(process.cwd());
  pi.registerTool({
    ...bashTool,
    // Let Pi settle discovery for explicit helper calls without delaying ordinary Bash.
    reachesTools: ({ command }) => typeof command === 'string' && /\bmcp[ \t]+(?:tools|call)\b/.test(command) ? 'all' : [],
    execute(id, args, signal, onUpdate, ctx) {
      return createBashToolDefinition(ctx.cwd, { operations: operations(ctx, id) }).execute(id, args, signal, onUpdate, ctx);
    },
    defaultActive: false,
    description: 'Persistent Bash: variables, functions, and aliases carry over between calls, including Codemode’s sh() and tool.bash(). Each call starts in the session working directory with set -e off. A timeout or cancellation resets the shell. ' + bashTool.description,
  });
  return () => bash.close();
}
