import { randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { Settings } from '@oh-my-pi/pi-coding-agent/config/settings';
import { checkPythonKernelAvailability, PythonKernel } from '@oh-my-pi/pi-coding-agent/eval/py/kernel';
import type { PythonInbound, PythonOutbound, ToolReply } from './protocol.js';

type Run = Extract<PythonInbound, { type: 'run' }>;
const maxRequestBytes = 1024 * 1024;
const maxPendingCalls = 64;
const maxReadingBodies = 16;
const shutdownStepMs = 250;
const discovery = [
  'async def api(name=None):',
  '    return await _omp_asyncio.to_thread(_bridge_call, "__pilcrow_api__", {} if name is None else {"name": name})',
].join('\n');

// The OMP prelude speaks HTTP; only this worker listens. The Pi host remains
// the sole dispatcher and applies the same checks to both languages.
function bridge(emit: (message: PythonOutbound) => void) {
  const pending = new Map<string, (reply: ToolReply) => void>();
  let current: { runId: string; id: string; token: Buffer; signal: AbortSignal } | undefined;
  const server = createServer((req, res) => {
    void handle(req, res).catch(() => {
      if (!res.headersSent) respond(res, 400, { ok: false, error: 'Invalid tool bridge request' });
      else res.destroy();
    });
  });
  server.requestTimeout = 5_000;
  server.headersTimeout = 5_000;
  server.maxConnections = maxPendingCalls + maxReadingBodies + 1;
  let reading = 0;

  function respond(res: ServerResponse, status: number, reply: unknown) {
    const body = JSON.stringify(reply);
    res.writeHead(status, { 'Content-Type': 'application/json', Connection: 'close' });
    res.end(body);
  }
  function deny(res: ServerResponse, status: number) {
    respond(res, status, { ok: false, error: 'No matching active Python cell' });
  }
  async function handle(req: IncomingMessage, res: ServerResponse) {
    const cell = current;
    if (req.method !== 'POST' || req.url !== '/v1/tool') { deny(res, 404); return; }
    const authorization = Buffer.from(req.headers.authorization ?? '');
    if (!cell || cell.signal.aborted || cell.token.length !== authorization.length || !timingSafeEqual(cell.token, authorization)) {
      deny(res, 403);
      return;
    }
    if (reading >= maxReadingBodies) { deny(res, 429); return; }
    const chunks: Buffer[] = [];
    let size = 0;
    reading++;
    // Bound authorized but incomplete bodies; tools can run longer once parsed.
    const bodyTimer = setTimeout(() => req.destroy(), 5000);
    try {
      for await (const chunk of req.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
        size += chunk.length;
        if (size > maxRequestBytes) { deny(res, 413); return; }
        chunks.push(chunk);
      }
    } finally {
      clearTimeout(bodyTimer);
      reading--;
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (current !== cell || cell.signal.aborted || body?.session !== cell.id || body?.run !== cell.id) {
      deny(res, 403);
      return;
    }
    if (typeof body.name !== 'string' || body.name.length === 0 || body.name.length > 512 || pending.size >= maxPendingCalls) {
      deny(res, 400);
      return;
    }
    const id = randomUUID();
    const reply = await new Promise<ToolReply>(resolve => {
      pending.set(id, resolve);
      emit({ type: 'tool-call', runId: cell.runId, id, name: body.name, args: body.args });
    });
    respond(res, 200, reply.ok ? { ok: true, value: reply.value ?? null } : { ok: false, error: reply.error.message });
  }
  const listening = new Promise<string>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') { reject(new Error('Cannot start Python tool bridge')); return; }
      resolve('http://127.0.0.1:' + address.port);
    });
  });
  function clear() {
    current = undefined;
    for (const resolve of pending.values()) resolve({ ok: false, error: { message: 'Python cell has ended' } });
    pending.clear();
  }
  return {
    async begin(runId: string, id: string, signal: AbortSignal) {
      const url = await listening;
      signal.throwIfAborted();
      const token = randomUUID();
      current = { runId, id, signal, token: Buffer.from('Bearer ' + token) };
      return { PI_TOOL_BRIDGE_URL: url, PI_TOOL_BRIDGE_TOKEN: token, PI_TOOL_BRIDGE_SESSION: id };
    },
    reply(id: string, value: ToolReply) {
      const resolve = pending.get(id);
      pending.delete(id);
      resolve?.(value);
    },
    clear,
    async close() {
      clear();
      await listening.catch(() => {});
      const closed = new Promise<void>(resolve => server.close(() => resolve()));
      server.closeAllConnections();
      await closed;
    },
  };
}

export function startPythonWorker(send: (message: PythonOutbound) => void) {
  const settings = Settings.isolated();
  const emit = (message: PythonOutbound) => { if (process.connected) send(message); };
  let local: ReturnType<typeof bridge> | undefined;
  let kernel: { cwd: string; sessionId: string; value: PythonKernel } | undefined;
  let active: { runId: string; stop: () => void; done: Promise<void> } | undefined;
  let closing = false;

  async function disposeKernel() {
    const previous = kernel;
    kernel = undefined;
    if (previous && !(await previous.value.shutdown({ timeoutMs: shutdownStepMs })).confirmed) {
      throw new Error('Python kernel exit could not be confirmed');
    }
  }
  async function shutdown() {
    if (closing) return;
    closing = true;
    active?.stop();
    try {
      await active?.done;
      await disposeKernel();
    } finally {
      await local?.close();
      process.exit(0);
    }
  }

  function run(request: Run) {
    const { runId, code, cwd, sessionId, timeoutMs, contextEnabled } = request;
    const cellId = randomUUID();
    const controller = new AbortController();
    const { signal } = controller;
    const deadlineMs = Date.now() + timeoutMs;
    const limit = () => Math.max(1, deadlineMs - Date.now());
    let reason: 'timeout' | 'cancelled' | undefined;
    let failure: Extract<PythonOutbound, { type: 'result' }>['failure'];
    const stop = (why: 'timeout' | 'cancelled') => {
      if (signal.aborted) return;
      reason = why;
      controller.abort();
      local?.clear();
      emit({ type: 'stopping', runId });
    };
    const timer = setTimeout(() => stop('timeout'), timeoutMs);
    const resolveFailure = () => ({ reason: reason ?? 'runtime_failure' as const,
      message: reason === 'timeout' ? 'Timed out after ' + timeoutMs / 1000 + ' seconds' : 'Python Eval cancelled' });
    const done = (async () => {
      try {
        if (kernel && (!kernel.value.isAlive() || kernel.cwd !== cwd || kernel.sessionId !== sessionId)) await disposeKernel();
        if (!kernel) {
          const availability = await checkPythonKernelAvailability(cwd, undefined, { settings, signal, timeoutMs: limit() });
          signal.throwIfAborted();
          if (!availability.ok) throw new Error('Python unavailable: provide Python 3.9+ on PATH or in a virtual environment. ' + (availability.reason ?? ''));
          const value = await PythonKernel.start({ cwd, settings, signal, deadlineMs });
          kernel = { cwd, sessionId, value };
          signal.throwIfAborted();
          const init = await value.execute(discovery + (contextEnabled ? '\nasync def context_path():\n    return await _omp_asyncio.to_thread(_bridge_call, "__pilcrow_context_path__", {})' : ''), { cwd, signal, silent: true });
          signal.throwIfAborted();
          if (init.status !== 'ok') { await disposeKernel(); throw new Error('Python Eval discovery setup failed'); }
        }
        local ??= bridge(emit);
        const env = await local.begin(runId, cellId, signal);
        signal.throwIfAborted();
        const executing = kernel.value;
        let outputSize = 0;
        const result = await executing.execute(code, {
          id: cellId, cwd, env, signal, filename: join(cwd, 'pilcrow-cell-' + encodeURIComponent(runId) + '.py'),
          onChunk(chunk) {
            // Node enforces the result cap. Include one excess character to mark omission, but never flood IPC.
            if (signal.aborted || outputSize > 50 * 1024) return;
            const clipped = chunk.slice(0, 50 * 1024 + 1 - outputSize);
            outputSize += clipped.length;
            if (clipped) emit({ type: 'text', runId, chunk: clipped });
          },
        });
        signal.throwIfAborted();
        if (!executing.isAlive()) await disposeKernel();
        if (result.status !== 'ok') {
          failure = { reason: 'runtime_failure', message: result.error ? result.error.name + ': ' + result.error.value : 'Python cell failed' };
        }
      } catch (error) {
        failure = signal.aborted ? resolveFailure() : { reason: 'runtime_failure', message: error instanceof Error ? error.message : String(error) };
      } finally {
        local?.clear();
        try {
          if (signal.aborted || kernel && !kernel.value.isAlive()) await disposeKernel();
        } catch {
          // Do not reuse a host whose kernel failed to shut down.
          process.exit(1);
        } finally {
          clearTimeout(timer);
        }
        if (signal.aborted) failure = resolveFailure();
        active = undefined;
        emit({ type: 'result', runId, failure });
      }
    })();
    active = { runId, done, stop: () => stop('cancelled') };
    // Shutdown immediately, rather than waiting for OMP's interrupt escalation
    // before tearing down the entire kernel. The start path also observes signal.
    signal.addEventListener('abort', () => {
      if (kernel) void kernel.value.shutdown({ timeoutMs: shutdownStepMs }).catch(() => {});
    }, { once: true });
  }

  process.on('disconnect', () => { void shutdown(); });
  process.on('message', (message: PythonInbound) => {
    if (message.type === 'shutdown') { void shutdown(); return; }
    if (message.type === 'abort') { if (message.runId === active?.runId) active.stop(); return; }
    if (message.type === 'tool-reply') { local?.reply(message.id, message.reply); return; }
    if (!closing && !active) run(message);
  });
  if (!process.connected) void shutdown();
}
