import { ExecutionFailure } from '../execution-failure.js';
import { childEnvironment } from '../ipc-environment.js';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runtimeArgs } from '../startup/runtime-launch.js';
import type { PythonInbound, PythonOutbound, WorkerInbound, WorkerOutbound } from './protocol.js';

const workerPath = fileURLToPath(new URL('./worker.js', import.meta.url));

export class WorkerRuntime<In extends WorkerInbound | PythonInbound, Out extends WorkerOutbound | PythonOutbound> {
  #child?: ChildProcess;
  #stop?: (error: Error) => void;
  #tail = Promise.resolve();
  #generation = 0;

  #retiring = Promise.resolve();

  constructor(private readonly kind: 'eval' | 'python',
    private readonly shutdown?: { message: In; graceMs: number }) {}

  close(): Promise<void> {
    this.#generation++;
    this.#stop?.(new ExecutionFailure('cancelled', 'Session closed'));
    this.#retire();
    return this.#retiring;
  }

  #retire() {
    const child = this.#child;
    this.#child = undefined;
    if (!child) return;
    if (!this.shutdown) { child.kill('SIGKILL'); return; }
    const { message, graceMs } = this.shutdown;
    // Give the Python host time to reap the interpreter (and its process group).
    // If the host is unresponsive, OMP's POSIX parent watchdog backs up forced exit.
    this.#retiring = new Promise<void>(resolve => {
      if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) { resolve(); return; }
      const timer = setTimeout(() => child.kill('SIGKILL'), graceMs);
      child.once('exit', () => { clearTimeout(timer); resolve(); });
      if (child.connected) {
        try { child.send(message, () => {}); } catch { /* The host may already be closing. */ }
      }
    });
  }

  run<T>(signal: AbortSignal | undefined, timeout: number | undefined,
    start: (fresh: boolean, send: (message: In) => void) => void,
    receive: (message: Out, send: (message: In) => void, done: (result: T) => void,
      fail: (error: Error) => void) => void,
    abort?: In): Promise<T> {
    const generation = this.#generation;
    const run = this.#tail.then(() => this.#retiring).then(() => new Promise<T>((resolve, reject) => {
      const cancelled = new ExecutionFailure('cancelled', 'aborted');
      if (signal?.aborted || this.#generation !== generation) { reject(cancelled); return; }
      const fresh = this.#child === undefined;
      const child = this.#child ??= spawn(process.execPath, runtimeArgs(workerPath, [this.kind], 'worker'), { env: childEnvironment(), stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
      // Keep a listener also between calls: failed IPC must not crash the Pi process.
      if (fresh) {
        child.on('error', () => { if (this.#child === child) this.#retire(); });
        child.once('exit', () => { if (this.#child === child) this.#child = undefined; });
      }
      let settled = false;
      let timer: NodeJS.Timeout | undefined;
      let abortTimer: NodeJS.Timeout | undefined;
      const settle = () => {
        if (settled) return false;
        settled = true;
        clearTimeout(timer);
        clearTimeout(abortTimer);
        signal?.removeEventListener('abort', onAbort);
        child.off('message', onMessage);
        child.off('error', onFailure);
        child.off('disconnect', onFailure);
        child.off('exit', onFailure);
        this.#stop = undefined;
        return true;
      };
      const fail = (error: Error) => {
        if (!settle()) return;
        if (this.#child === child) this.#retire();
        reject(error);
      };
      const done = (result: T) => { if (settle()) resolve(result); };
      const onFailure = () => fail(signal?.aborted ? cancelled : new ExecutionFailure('runtime_failure',
        `Codemode ${this.kind} worker unavailable; check Bun and the installed Pilcrow runtime.`));
      const send = (message: In) => {
        if (settled) return;
        try { child.send(message, error => { if (error) onFailure(); }); }
        catch { onFailure(); }
      };
      const onAbort = () => {
        if (!abort) { fail(cancelled); return; }
        send(abort);
        if (!settled) abortTimer = setTimeout(() => fail(cancelled), this.shutdown?.graceMs ?? 1_000);
      };
      const onMessage = (message: Out) => {
        try { receive(message, send, done, fail); }
        catch (error) { fail(error instanceof Error ? error : new Error(String(error))); }
      };
      this.#stop = fail;
      child.on('message', onMessage);
      child.on('error', onFailure);
      child.on('disconnect', onFailure);
      child.on('exit', onFailure);
      signal?.addEventListener('abort', onAbort, { once: true });
      if (timeout !== undefined) timer = setTimeout(() => fail(new ExecutionFailure('timeout', `Timed out after ${timeout / 1000} seconds`)), timeout);
      try { start(fresh, send); }
      catch { onFailure(); }
    }));
    this.#tail = run.then(() => {}, () => {});
    return run;
  }
}
