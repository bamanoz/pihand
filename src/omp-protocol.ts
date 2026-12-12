export type { SessionSnapshot, ToolReply, WorkerInbound, WorkerOutbound } from '@oh-my-pi/pi-coding-agent/eval/js/worker-protocol';

export type BashInbound =
  | { type: 'run'; runId: string; command: string; cwd: string; env?: NodeJS.ProcessEnv; mcpEnv?: Record<string, string>; timeoutMs?: number }
  | { type: 'abort'; runId: string };

export type BashOutbound =
  | { type: 'output'; runId: string; text: string }
  | { type: 'result'; runId: string; exitCode: number | null; timedOut: boolean; cancelled: boolean }
  | { type: 'failure'; runId: string; message: string };

export type PythonInbound =
  | { type: 'run'; runId: string; code: string; cwd: string; sessionId: string; timeoutMs: number }
  | { type: 'abort'; runId: string }
  | { type: 'shutdown' }
  | { type: 'tool-reply'; id: string; reply: import('@oh-my-pi/pi-coding-agent/eval/js/worker-protocol').ToolReply };

export type PythonOutbound =
  | { type: 'text'; runId: string; chunk: string }
  | { type: 'tool-call'; runId: string; id: string; name: string; args: unknown }
  | { type: 'stopping'; runId: string }
  | { type: 'result'; runId: string; failure?: { reason: 'timeout' | 'cancelled' | 'runtime_failure'; message: string } };
