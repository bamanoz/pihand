export class ExecutionFailure extends Error {
  constructor(readonly reason: 'timeout' | 'cancelled' | 'runtime_failure', message: string) { super(message); }
}
