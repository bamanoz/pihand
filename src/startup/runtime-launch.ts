declare const PILCROW_COMPILED_VERSION: string | undefined;

export const compiledVersion = typeof PILCROW_COMPILED_VERSION === 'string' ? PILCROW_COMPILED_VERSION : undefined;
export const workerMarker = '__pilcrow_worker_v1';
export const supervisorMarker = '__pilcrow_supervised_v1';

export function runtimeArgs(entry: string, args: string[], kind: 'worker' | 'supervisor'): string[] {
  if (compiledVersion === undefined) return ['--no-env-file', entry, ...args];
  return kind === 'worker' ? [workerMarker, ...args] : args;
}
