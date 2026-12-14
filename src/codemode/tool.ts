import { join } from 'node:path';
import type { ToolDefinition } from '@earendil-works/pi-coding-agent';
import { Type } from 'typebox';
import { EvalActivity, evalRenderers, type EvalDetails, type EvalRenderState } from './display.js';
import type { Diagnostics } from '../diagnostics.js';
import type { PythonInbound, PythonOutbound, SessionSnapshot, ToolReply, WorkerInbound, WorkerOutbound } from './protocol.js';
import { WorkerRuntime } from './worker-runtime.js';
import { ExecutionFailure } from '../execution-failure.js';
import { toolInterruption, type ToolInterruption } from '../startup/pilcrow-theme.js';
import type { TranscriptAccess } from '../transcript/access.js';

export const evalParameters = Type.Object({
  language: Type.Union([Type.Literal('js'), Type.Literal('py')]),
  code: Type.String(),
  title: Type.Optional(Type.String()),
  timeout: Type.Optional(Type.Number({ minimum: 0.01, maximum: 3600, description: 'Seconds (default 60).' })),
});
const outputLimit = 50 * 1024;
const prelude = {
  name: 'pilcrow-discovery', exports: ['api'],
  source: `globalThis.api = name => globalThis.__omp_call_tool__('__pilcrow_api__', { name });`,
};

const contextPrelude = {
  name: 'pilcrow-transcript', exports: ['context_path'],
  source: "globalThis.context_path = () => globalThis.__omp_call_tool__('__pilcrow_context_path__', {});",
};

export function createEvalTool(runtime: WorkerRuntime<WorkerInbound, WorkerOutbound>, python: WorkerRuntime<PythonInbound, PythonOutbound>, diagnostics: Diagnostics, present: NonNullable<ToolDefinition['prepareLoadout']>, transcript?: TranscriptAccess, interactive = false): ToolDefinition<typeof evalParameters, EvalDetails, EvalRenderState> {
  return {
    ...evalRenderers(interactive, diagnostics),
    name: 'codemode', label: 'Codemode', exposure: 'model-only', defaultActive: false, parameters: evalParameters,
    description: 'Run retained JavaScript (js) or Python (py) with top-level await. Use await api() to list tools, await api(name) for its schema, and await tool.name(args) to call it. When Bash is available: await sh(command) in JS or sh(command) in Python.',
    reachesTools: () => 'all',
    prepareLoadout: present,
    async execute(runId, { language, code, timeout = 60 }, signal, onUpdate, ctx) {
      const finish = diagnostics.start('eval.run', language);
      const activity = new EvalActivity(onUpdate);
      const contextPath = await transcript?.path(runId, 'codemode', signal);
      const snapshot: SessionSnapshot = { cwd: ctx.cwd, sessionId: ctx.sessionManager.getSessionId(), preludes: transcript ? [prelude, contextPrelude] : [prelude] };
      const request: WorkerInbound = { type: 'run', runId, code, filename: join(ctx.cwd, `pilcrow-cell-${encodeURIComponent(runId)}.js`), snapshot };
      const controller = new AbortController();
      const nestedSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
      let text = '';
      let omitted = false;
      const append = (chunk: string) => {
        if (omitted) return;
        const remaining = outputLimit - text.length;
        text += chunk.slice(0, remaining);
        omitted = chunk.length > remaining;
      };
      const reply = async (name: string, args: unknown): Promise<ToolReply> => {
        const shell = name === '__shell__';
        const complete = name === '__pilcrow_api__' || name === '__pilcrow_context_path__' ? undefined : activity.begin(shell ? 'bash' : name);
        try {
          nestedSignal.throwIfAborted();
          if (name === '__pilcrow_context_path__') {
            if (!contextPath) throw new Error('No editable transcript for this invocation');
            return { ok: true, value: contextPath };
          }
          if (name === '__pilcrow_api__') {
            const selected = (args as { name?: unknown } | null)?.name;
            if (selected === undefined) return { ok: true, value: ctx.tools.map(tool => tool.name).sort() };
            const tool = ctx.tools.find(tool => tool.name === selected);
            if (!tool) throw new Error(`Tool is not callable: ${String(selected)}`);
            return { ok: true, value: { name: tool.name, description: tool.description, parameters: tool.parameters } };
          }
          const { result, isError } = await ctx.executeTool(shell ? 'bash' : name, args, { signal: nestedSignal });
          complete?.(nestedSignal.aborted ? 'cancelled' : isError ? 'failed' : 'succeeded');
          const output = result.content.flatMap(item => item.type === 'text' ? [item.text] : []).join('\n');
          if (shell && result.structuredContent && typeof result.structuredContent === 'object' && 'exit_code' in result.structuredContent) {
            return { ok: true, value: { output: result.structuredContent.output, exitCode: result.structuredContent.exit_code } };
          }
          if (isError) throw new Error(output || `Tool failed: ${name}`);
          return { ok: true, value: result.structuredContent ?? output };
        } catch (error) {
          complete?.(nestedSignal.aborted ? 'cancelled' : 'failed');
          return { ok: false, error: { message: error instanceof Error ? error.message : String(error) } };
        }
      };
      let error: string | undefined;
      let details: EvalDetails;
      let interruption: ToolInterruption | undefined;
      try {
        activity.start();
        if (language === 'py') {
          const timeoutMs = timeout * 1000;
          const result = await python.run<Extract<PythonOutbound, { type: 'result' }>>(signal, timeoutMs + 3000,
            (_fresh, send) => send({ type: 'run', runId, code, cwd: ctx.cwd, sessionId: snapshot.sessionId, timeoutMs, contextEnabled: transcript !== undefined }),
            (message, send, done) => {
              if (message.runId !== runId) return;
              if (message.type === 'text') append(message.chunk);
              else if (message.type === 'result') done(message);
              else if (message.type === 'stopping') controller.abort();
              else void reply(message.name, message.args).then(value => send({ type: 'tool-reply', id: message.id, reply: value }));
            }, { type: 'abort', runId });
          if (result.failure) throw new ExecutionFailure(result.failure.reason, result.failure.message);
          finish('success');
        } else {
          const result = await runtime.run<Extract<WorkerOutbound, { type: 'result' }>>(signal, timeout * 1000,
            (fresh, send) => send(fresh ? { type: 'init', snapshot } : request),
            (message, send, done, fail) => {
              if (message.type === 'ready') send(request);
              else if (message.type === 'init-failed') fail(new ExecutionFailure('runtime_failure', message.error.message));
              else if ('runId' in message && message.runId === runId) {
                if (message.type === 'text') append(message.chunk);
                else if (message.type === 'result') done(message);
                else if (message.type === 'tool-call') {
                  void reply(message.name, message.args).then(value => send({ type: 'tool-reply', id: message.id, reply: value }));
                }
              }
            });
          if (!result.ok) error = result.error.message;
          finish(result.ok ? 'success' : 'error', result.ok ? undefined : 'runtime_failure');
        }
      } catch (failure) {
        const reason = failure instanceof ExecutionFailure ? failure.reason : 'runtime_failure';
        interruption = toolInterruption(reason);
        error = reason === 'cancelled' ? 'Eval cancelled'
          : language === 'py' && reason === 'timeout' ? `Timed out after ${timeout} seconds`
          : failure instanceof Error ? failure.message : String(failure);
        finish(reason === 'cancelled' ? 'aborted' : 'error', reason);
      } finally {
        details = activity.close();
        controller.abort();
      }
      if (omitted) text += '\n[Eval output truncated]';
      // Retain partial output on failure without allowing an unbounded error message.
      if (error !== undefined) text += `${text ? '\n' : ''}Eval error: ${error.slice(0, 4096)}`;
      if (interactive) {
        if (interruption) details.presentationInterruption = interruption;
        if (!text) details.presentationEmpty = true;
      }
      return { content: [{ type: 'text', text: text || '(no output)' }], details, isError: error !== undefined };
    },
  };
}
