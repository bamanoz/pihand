export type { SessionSnapshot, ToolReply, WorkerInbound, WorkerOutbound } from '@oh-my-pi/pi-coding-agent/eval/js/worker-protocol';

export type PythonInbound =
  | { type: 'run'; runId: string; code: string; cwd: string; sessionId: string; timeoutMs: number; contextEnabled?: boolean }
  | { type: 'abort'; runId: string }
  | { type: 'shutdown' }
  | { type: 'tool-reply'; id: string; reply: import('@oh-my-pi/pi-coding-agent/eval/js/worker-protocol').ToolReply };

export type PythonOutbound =
  | { type: 'text'; runId: string; chunk: string }
  | { type: 'tool-call'; runId: string; id: string; name: string; args: unknown }
  | { type: 'stopping'; runId: string }
  | { type: 'result'; runId: string; failure?: { reason: 'timeout' | 'cancelled' | 'runtime_failure'; message: string } };
