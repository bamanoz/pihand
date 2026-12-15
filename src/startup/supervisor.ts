import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { childEnvironment, scrubAttachedIpc } from '../ipc-environment.js';
import { createDiagnostics } from '../diagnostics.js';

import { runtimeArgs, supervisorMarker as marker } from './runtime-launch.js';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const boundedPath = (x: unknown): x is string => typeof x === 'string' && x.length <= 8192 && !x.includes('\0') && isAbsolute(x);
export type RestartTarget = { file: string; cwd: string };
const exists = async (target: RestartTarget) => (await stat(target.file)).isFile() && (await stat(target.cwd)).isDirectory();
const isTarget = (value: unknown): value is RestartTarget => {
  if (!value || typeof value !== 'object') return false;
  const t = value as RestartTarget;
  return boundedPath(t.file) && /\.jsonl$/i.test(t.file) && boundedPath(t.cwd);
};

export async function attachSupervisor(argv: string[]) {
  if (!process.connected || argv.at(-2) !== marker || !uuid.test(argv.at(-1) ?? '')) return;
  const id = argv.at(-1)!;
  argv.splice(-2);
  process.argv.splice(-2);
  const diagnostics = createDiagnostics(undefined, id);
  const finish = diagnostics.start('supervisor.run');
  await scrubAttachedIpc();
  process.channel?.unref();
  let requested = false;
  let stop: (() => void) | undefined;
  process.once('disconnect', () => {
    if (!stop) process.exit(1);
    process.exitCode = 1;
    stop();
    setTimeout(() => process.exit(1), 3000).unref();
  });
  finish('success');
  return { onDisconnect(handler: () => void) { stop = handler; }, async restart(target: RestartTarget, shutdown: () => void) {
    const finishRestart = diagnostics.start('supervisor.restart');
    try {
      if (requested || !process.connected || !isTarget(target) || !await exists(target) || requested) {
        finishRestart('denied'); return false;
      }
      requested = true;
      await new Promise<void>((ok, fail) => process.send!({ type: 'restart', id, ...target }, error => error ? fail(error) : ok()));
      finishRestart('success');
      shutdown();
      return true;
    } catch { finishRestart('error', 'runtime_failure'); return false; }
  } };
}
export type AttachedSupervisor = NonNullable<Awaited<ReturnType<typeof attachSupervisor>>>;

export async function supervise(entry: string, args: string[], resumeArgs: string[] | undefined) {
  const id = randomUUID();
  const diagnostics = createDiagnostics(undefined, id);
  const env = childEnvironment();
  let launch = { args, cwd: process.cwd() };
  for (;;) {
    const finish = diagnostics.start('supervisor.run');
    const child = spawn(process.execPath, runtimeArgs(entry, [...launch.args, marker, id], 'supervisor'), {
      cwd: launch.cwd, env, stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
    });
    let next: RestartTarget | undefined;
    let invalid = false;
    child.on('message', value => {
      const message = value as {type?: unknown; id?: unknown} | null;
      if (message?.type !== 'restart') return;
      if (next || !resumeArgs || message.id !== id || !isTarget(message) || Object.keys(message).length !== 4) invalid = true;
      else next = message;
    });
    const status = await new Promise<number>(resolve => {
      child.once('error', () => resolve(1));
      child.once('close', code => resolve(code ?? 1));
    });
    finish(status === 0 ? 'success' : 'error', status === 0 ? undefined : 'runtime_failure');
    if (status !== 0 || !next && !invalid) return status;
    const handoff = diagnostics.start('supervisor.restart');
    if (invalid || !resumeArgs || !next || !await exists(next).catch(() => false)) { handoff('denied'); return 1; }
    handoff('success');
    launch = { args: [...resumeArgs, '--session', next.file], cwd: next.cwd };
  }
}
