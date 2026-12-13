import { Console } from 'node:console';

// Bun's default console writes around the mutable stdout stream. Keep this
// adapter installed when handing stream ownership over to Pi's native RPC host.
export function separateConsole() {
  const methods = ['log', 'info', 'debug', 'dir', 'dirxml', 'table', 'group', 'groupCollapsed', 'groupEnd',
    'count', 'countReset', 'time', 'timeLog', 'timeEnd', 'clear'] as const;
  const stderr = new Console({ stdout: process.stderr, stderr: process.stderr });
  const saved = new Map<string, PropertyDescriptor>();
  for (const method of methods) {
    const descriptor = Object.getOwnPropertyDescriptor(console, method);
    if (!descriptor || typeof stderr[method] !== 'function') continue;
    saved.set(method, descriptor);
    Object.defineProperty(console, method, { ...descriptor, value: stderr[method].bind(stderr) });
  }
  return () => { for (const [method, descriptor] of saved) Object.defineProperty(console, method, descriptor); };
}
import type { AgentSessionEvent, AgentSessionRuntime, JsonAgentSessionEvent, PrintModeOptions } from '@earendil-works/pi-coding-agent';

// A working CLI process owns these streams. This is the same Node stream
// boundary as stock Pi, not a sandbox or redirection of file descriptor 1.
export function separateOutput() {
  const stdout = process.stdout;
  const original = stdout.write;
  const response = original.bind(stdout);
  const log = process.stderr.write.bind(process.stderr);
  stdout.write = ((chunk: string | Uint8Array, encoding?: BufferEncoding | ((error?: Error | null) => void), callback?: (error?: Error | null) => void) =>
    typeof encoding === 'function' ? log(chunk, encoding) : log(chunk, encoding, callback)) as typeof stdout.write;
  return { response, restore: () => { stdout.write = original; } };
}

// Pi publishes the wire event type but not the encoder or a print output
// sink. Strip cumulative snapshots while preserving its streaming fields.
function wireEvent(event: AgentSessionEvent): JsonAgentSessionEvent {
  if (event.type !== 'message_update') return event;
  const delta = event.assistantMessageEvent;
  if (event.message.role !== 'assistant') throw new Error('Expected assistant message update');
  const { usage } = event.message;
  if (delta.type === 'toolcall_start') {
    const { partial, ...rest } = delta;
    const call = partial.content[delta.contentIndex];
    if (call?.type !== 'toolCall') throw new Error('Expected tool call in assistant update');
    return { type: 'message_update', usage, assistantMessageEvent: { ...rest, id: call.id, toolName: call.name } };
  }
  if (!('partial' in delta)) return { type: 'message_update', usage, assistantMessageEvent: delta };
  const { partial: _, ...rest } = delta;
  return { type: 'message_update', usage, assistantMessageEvent: rest };
}

export async function runSeparatedPrint(runtime: AgentSessionRuntime, options: PrintModeOptions,
  response: ReturnType<typeof separateOutput>['response']): Promise<number> {
  let pending = Promise.resolve();
  let writeError: unknown;
  const flush = async () => {
    let last: Promise<void>;
    do { last = pending; await last; } while (last !== pending);
    if (writeError !== undefined) throw writeError;
  };
  const enqueue = (value: string) => {
    pending = pending.then(async () => {
      if (writeError !== undefined) return;
      try {
        for (;;) {
          try {
            await new Promise<void>((resolve, reject) => response(value, error => error ? reject(error) : resolve()));
            break;
          } catch (error) {
            if (!['EAGAIN', 'EWOULDBLOCK', 'ENOBUFS'].includes((error as NodeJS.ErrnoException)?.code ?? '')) throw error;
            await new Promise(resolve => setTimeout(resolve, 10));
          }
        }
      } catch (error) { writeError = error; }
    });
  };
  let unsubscribe: (() => void) | undefined, unpressure: (() => void) | undefined;
  const detach = () => { unsubscribe?.(); unpressure?.(); };
  const bind = async () => {
    detach();
    const session = runtime.session;
    if (options.mode === 'json') {
      unsubscribe = session.subscribe(event => enqueue(JSON.stringify(wireEvent(event)) + '\n'));
      unpressure = session.agent.subscribe(flush);
    }
    await session.bindExtensions({
      mode: options.mode === 'json' ? 'json' : 'print',
      commandContextActions: {
        waitForIdle: () => session.waitForIdle(),
        newSession: opts => runtime.newSession(opts),
        fork: async (id, opts) => ({ cancelled: (await runtime.fork(id, opts)).cancelled }),
        navigateTree: async (id, opts) => ({ cancelled: (await session.navigateTree(id, {
          summarize: opts?.summarize, customInstructions: opts?.customInstructions, replaceInstructions: opts?.replaceInstructions, label: opts?.label,
        })).cancelled }),
        switchSession: (path, opts) => runtime.switchSession(path, opts),
        reload: () => session.reload(),
      },
      onError: ({ extensionPath, error }) => console.error('Extension error (' + extensionPath + '): ' + error),
    });
  };
  runtime.setRebindSession(async () => {
    await bind();
    for (const diagnostic of runtime.takeUnreportedDiagnostics()) console.error(diagnostic.message);
  });
  let disposal: Promise<void> | undefined;
  const dispose = () => disposal ??= (async () => { detach(); await runtime.dispose(); })();
  let terminating = false;
  const stop = (code: number) => {
    if (terminating) process.exit(code);
    terminating = true;
    void dispose().then(flush).catch(() => undefined).finally(() => process.exit(code));
  };
  const onTerm = () => stop(143), onHangup = () => stop(129);
  process.on('SIGTERM', onTerm).on('SIGHUP', onHangup);
  try {
    const header = options.mode === 'json' && runtime.session.sessionManager.getHeader();
    if (header) enqueue(JSON.stringify(header) + '\n');
    await bind();
    if (options.initialMessage) await runtime.session.prompt(options.initialMessage, { images: options.initialImages });
    for (const message of options.messages ?? []) await runtime.session.prompt(message);
    if (options.mode === 'text' && !terminating) {
      const answer = runtime.session.state.messages.at(-1);
      if (answer?.role === 'assistant') {
        if (answer.stopReason === 'error' || answer.stopReason === 'aborted') {
          console.error(answer.errorMessage || 'Request ' + answer.stopReason);
          return 1;
        }
        for (const part of answer.content) if (part.type === 'text') enqueue(part.text + '\n');
        if (answer.stopReason === 'length') {
          console.error('Response was truncated: the model reached its output token limit.');
          return 1;
        }
      }
    }
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  } finally {
    try { await dispose(); await flush(); }
    finally { process.off('SIGTERM', onTerm).off('SIGHUP', onHangup); }
  }
}
