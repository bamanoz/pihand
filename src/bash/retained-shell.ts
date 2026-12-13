import type { Shell } from '@oh-my-pi/pi-natives';
import { mcpPort, mcpToken } from './mcp.js';
import { ipcKeys, isIpcKey } from '../ipc-environment.js';
import type { Diagnostics } from '../diagnostics.js';

const metadata = ['PI_SESSION_ID', 'PI_SESSION_FILE', 'PI_PROVIDER', 'PI_MODEL', 'PI_REASONING_LEVEL'];
const scoped = [...metadata, mcpPort, mcpToken, 'PILCROW_CONTEXT_FILE', 'PIHAND_CONTEXT_FILE'];
const scopedKey = (key: string) => scoped.some(name => name === (process.platform === 'win32' ? key.toUpperCase() : key));

export class RetainedBash {
  #shell?: Shell;
  #tail: Promise<unknown> = Promise.resolve();
  #closing = new AbortController();

  constructor(private readonly diagnostics: Diagnostics) {}

  run(options: { command: string; cwd: string; env?: NodeJS.ProcessEnv; timeoutMs?: number;
    signal: AbortSignal; mcpEnv?: Record<string, string>; contextPath?: string;
    onData: (data: Buffer) => void; onStart: () => void }) {
    const signal = AbortSignal.any([options.signal, this.#closing.signal]);
    let start = options.onStart;
    const run = this.#tail.then(async () => {
      signal.throwIfAborted();
      start();
      try {
        if (!this.#shell) {
          const finish = this.diagnostics.start('bash.init');
          try {
            const { Shell } = await import('@oh-my-pi/pi-natives');
            signal.throwIfAborted();
            const sessionEnv = Object.fromEntries(Object.entries(options.env ?? process.env).filter(
              (entry): entry is [string, string] => entry[1] !== undefined && !scopedKey(entry[0]) && !isIpcKey(entry[0]),
            ));
            const shell = new Shell({ sessionEnv });
            // Native Shell merges its baseline with the OS environment. Strip
            // launch-only transport and invocation-local keys in the shell itself before it runs any caller code.
            const ready = await shell.run({ command: 'unset ' + [...ipcKeys, 'PILCROW_CONTEXT_FILE', 'PIHAND_CONTEXT_FILE', mcpPort, mcpToken].join(' '), cwd: options.cwd, signal, timeoutMs: 1000 });
            signal.throwIfAborted();
            if (ready.exitCode !== 0 || ready.timedOut || ready.cancelled) throw new Error('Cannot initialize the retained Bash environment');
            this.#shell = shell;
            finish('success');
          } catch (error) {
            finish(signal.aborted ? 'aborted' : 'error', signal.aborted ? 'cancelled' : 'runtime_failure');
            throw error;
          }
        }
        const env: Record<string, string> = {};
        for (const key of metadata) if (options.env?.[key] !== undefined) env[key] = options.env[key]!;
        for (const key of [mcpPort, mcpToken]) if (options.mcpEnv?.[key] !== undefined) env[key] = options.mcpEnv[key]!;
        if (options.contextPath) env.PILCROW_CONTEXT_FILE = env.PIHAND_CONTEXT_FILE = options.contextPath;
        let outputError: unknown;
        const result = await this.#shell.run({ command: options.command, cwd: options.cwd, env,
          timeoutMs: options.timeoutMs, signal }, (error, text) => {
          if (error) outputError ??= error;
          else if (text) try { options.onData(Buffer.from(text)); } catch (e) { outputError ??= e; }
        });
        const cancelled = result.cancelled || signal.aborted;
        if (result.timedOut || cancelled) this.#shell = undefined;
        else if (outputError) throw outputError;
        return { exitCode: result.exitCode ?? null, timedOut: result.timedOut, cancelled };
      } catch (error) {
        this.#shell = undefined;
        throw error;
      }
    });
    this.#tail = run.catch(() => undefined);
    // A queued cancellation must not wait behind an unrelated running shell.
    return new Promise<Awaited<typeof run>>((resolve, reject) => {
      const abort = () => reject(signal.reason);
      start = () => { signal.removeEventListener('abort', abort); options.onStart(); };
      if (signal.aborted) abort();
      else signal.addEventListener('abort', abort, { once: true });
      void run.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    });
  }

  async close() {
    this.#closing.abort(new Error('Session closed'));
    const shell = this.#shell;
    this.#shell = undefined;
    await Promise.all([this.#tail, shell?.abort().catch(() => undefined)]);
  }
}
