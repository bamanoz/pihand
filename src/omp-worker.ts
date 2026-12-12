import { startJsEvalProcess } from '@oh-my-pi/pi-coding-agent/eval/js/process-entry';
import { Shell } from '@oh-my-pi/pi-natives';
import { mcpPort, mcpToken } from './bash-mcp.js';
import type { BashInbound, BashOutbound } from './omp-protocol.js';

// The launcher checks the exact packaged entry point and native addon before a session.
if (process.argv[2] === 'check') {
  new Shell();
  process.exit(0);
}

const send = process.send?.bind(process);
if (!send) throw new Error('pihand worker requires IPC');
if (process.argv[2] !== 'python') process.on('disconnect', () => process.exit());

if (process.argv[2] === 'python') {
  const { startPythonWorker } = await import('./python-worker.js');
  startPythonWorker(send);
} else if (process.argv[2] === 'eval') {
  startJsEvalProcess({
    send: message => { send(message); },
    onMessage(handler) {
      process.on('message', handler);
      return () => { process.off('message', handler); };
    },
  }, handler => {
    const intercept = (reason: unknown) => { if (!handler(reason)) throw reason; };
    process.on('unhandledRejection', intercept);
    return () => { process.off('unhandledRejection', intercept); };
  });
} else {
  const metadataKeys = ['PI_SESSION_ID', 'PI_SESSION_FILE', 'PI_PROVIDER', 'PI_MODEL', 'PI_REASONING_LEVEL'] as const;
  const scopedKeys = [...metadataKeys, mcpPort, mcpToken];
  let shell: Shell | undefined;
  let active: { id: string; controller: AbortController } | undefined;
  const emit = (message: BashOutbound) => { send(message); };
  process.on('message', async (message: BashInbound) => {
    const { runId } = message;
    if (message.type === 'abort') {
      if (active?.id === runId) active.controller.abort();
      return;
    }
    if (active) {
      emit({ type: 'failure', runId, message: 'Bash worker is already running a command' });
      return;
    }
    const controller = new AbortController();
    active = { id: runId, controller };
    try {
      const { command, cwd, env, mcpEnv, timeoutMs } = message;
      let outputError: Error | undefined;
      const commandEnv: Record<string, string> = {};
      for (const key of metadataKeys) {
        const value = env?.[key];
        if (value !== undefined) commandEnv[key] = value;
      }
      for (const key of [mcpPort, mcpToken]) {
        const value = mcpEnv?.[key];
        if (value !== undefined) commandEnv[key] = value;
      }
      // Pi sends a full environment for each call. Seed a new shell with it, but
      // only overlay live metadata and invocation credentials so shell mutations survive.
      shell ??= new Shell({
        sessionEnv: Object.fromEntries(Object.entries(env ?? process.env).filter(
          (entry): entry is [string, string] => entry[1] !== undefined && !scopedKeys.includes(entry[0]),
        )),
      });
      const result = await shell.run({ command, cwd, env: commandEnv, timeoutMs, signal: controller.signal }, (error, text) => {
        if (error) outputError ??= error;
        else if (text) emit({ type: 'output', runId, text });
      });
      const cancelled = result.cancelled || controller.signal.aborted;
      if (result.timedOut || cancelled) shell = undefined;
      else if (outputError) throw outputError;
      emit({ type: 'result', runId, exitCode: result.exitCode ?? null, timedOut: result.timedOut, cancelled });
    } catch (error) {
      shell = undefined;
      emit({ type: 'failure', runId, message: error instanceof Error ? error.message : String(error) });
    } finally {
      active = undefined;
    }
  });
}
