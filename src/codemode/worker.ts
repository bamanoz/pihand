import { scrubAttachedIpc } from '../ipc-environment.js';

export async function runWorker(kind: string | undefined) {
  if (!process.connected) throw new Error('pilcrow worker requires an attached channel');
  const queued: unknown[] = [];
  const buffer = (message: unknown) => { if (queued.length < 64) queued.push(message); else process.exit(1); };
  process.on('message', buffer);
  await scrubAttachedIpc();
  const send = process.send?.bind(process);
  if (!send) throw new Error('pilcrow worker requires IPC');
  if (kind !== 'python') process.on('disconnect', () => process.exit());

  if (kind === 'python') {
    const { startPythonWorker } = await import('./python-worker.js');
    startPythonWorker(send);
  } else if (kind === 'eval') {
    const { startJsEvalProcess } = await import('@oh-my-pi/pi-coding-agent/eval/js/process-entry');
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
  } else { throw new Error('Unknown pilcrow worker'); }
  process.off('message', buffer);
  for (const message of queued) Reflect.apply(process.emit, process, ['message', message]);
}

if (import.meta.main) await runWorker(process.argv[2]);
