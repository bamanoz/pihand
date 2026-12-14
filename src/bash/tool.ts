import { createBashToolDefinition, type BashOperations, type ExtensionAPI, type ExtensionToolContext } from '@earendil-works/pi-coding-agent';
import { homedir, hostname, userInfo } from 'node:os';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { Box, Spacer, Text, type Component } from '@earendil-works/pi-tui';
import { displayToolText, presentTool, terminalRgb, toolFooter, toolInterruption,
  type ToolInterruption, type ToolPresentationState } from '../startup/pilcrow-theme.js';
import { openBashMcp } from './mcp.js';
import type { Diagnostics } from '../diagnostics.js';
import { ExecutionFailure } from '../execution-failure.js';
import { RetainedBash } from './retained-shell.js';
import type { TranscriptAccess } from '../transcript/access.js';

const bashTimeoutGraceMs = 1_000;
// Preserve the accepted timeout range with headroom without overflowing Node’s signed 32-bit timer.
const maxBashTimeoutMs = 2_147_483_647 - bashTimeoutGraceMs;

type BashState = ToolPresentationState & {
  startedAt?: number; endedAt?: number; interval?: ReturnType<typeof setInterval>; hasResult?: true;
};

// Keep Pi's cached result component and expansion logic inside the self shell.
class BashPresentation implements Component {
  constructor(readonly frame: Box, readonly native: Component | undefined) {}
  render(width: number) { return this.frame.render(width); }
  invalidate() { this.frame.invalidate(); }
}
const inner = (component: Component | undefined) => component instanceof BashPresentation ? component.native : component;

const promptText = (text: string) => displayToolText(text).replace(/\n/g, ' ');

function promptIdentity(): string {
  let user = [process.env.USER, process.env.USERNAME].map(value => promptText(value ?? '').trim()).find(Boolean) ?? '';
  let host = '';
  if (!user) {
    try {
      const fallback = promptText(userInfo().username).trim();
      if (fallback !== 'unknown') user = fallback;
    } catch { /* Identity is optional. */ }
  }
  try { host = promptText(hostname().split('.')[0]).trim(); } catch { /* Hostname is optional. */ }
  return [user, host].filter(Boolean).join('@');
}

function promptDirectory(cwd: string): string {
  const path = resolve(cwd);
  const home = homedir();
  if (!home) return promptText(path);
  const below = relative(resolve(home), path);
  return promptText(!below ? '~' : below === '..' || below.startsWith('..' + sep) || isAbsolute(below) ? path : '~' + sep + below);
}

// Pi dispatches direct and nested Bash through this one session-owned tool.
// The adapter owns the invocation deadline, MCP lease and transcript overlay.
export function registerModelBash(pi: ExtensionAPI, diagnostics: Diagnostics, transcript?: TranscriptAccess, interactive = false): () => Promise<void> {
  const bash = new RetainedBash(diagnostics);
  let identity: string | undefined;
  const operations = (ctx: ExtensionToolContext, id: string, interrupted: (reason: ToolInterruption) => void): BashOperations => ({
    async exec(command, cwd, { onData, signal, timeout, env }) {
      const finish = diagnostics.start('bash.run');
      const timeoutMs = timeout === undefined ? undefined : timeout * 1000;
      if (timeoutMs !== undefined) {
        if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
          finish('denied', 'invalid_timeout');
          throw new Error('Invalid timeout: must be a finite number of seconds greater than zero');
        }
        if (timeoutMs > maxBashTimeoutMs) {
          finish('denied', 'invalid_timeout');
          throw new Error(`Invalid timeout: maximum is ${maxBashTimeoutMs / 1000} seconds`);
        }
      }
      const deadline = new AbortController();
      const invocationSignal = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
      const contextPath = await transcript?.path(id, 'bash', invocationSignal);
      let bridge: Awaited<ReturnType<typeof openBashMcp>>;
      let timer: NodeJS.Timeout | undefined;
      try {
        bridge = await openBashMcp(pi, ctx, diagnostics, invocationSignal);
        const result = await bash.run({ command, cwd, env, timeoutMs, contextPath, mcpEnv: bridge?.env,
          signal: invocationSignal, onData, onStart: () => {
            if (timeoutMs !== undefined) timer = setTimeout(() => deadline.abort(), timeoutMs);
          } });
        if (signal?.aborted) throw new ExecutionFailure('cancelled', 'aborted');
        if (result.timedOut || deadline.signal.aborted) throw new ExecutionFailure('timeout', `timeout:${timeout}`);
        if (result.cancelled) throw new ExecutionFailure('cancelled', 'aborted');
        finish(result.exitCode === 0 ? 'success' : 'error', result.exitCode === 0 ? undefined : result.exitCode === null ? 'runtime_failure' : 'nonzero_exit');
        return { exitCode: result.exitCode };
      } catch (error) {
        const reason = signal?.aborted ? 'cancelled' : deadline.signal.aborted ? 'timeout' :
          error instanceof ExecutionFailure ? error.reason : 'runtime_failure';
        finish(reason === 'cancelled' ? 'aborted' : 'error', reason);
        const interruption = toolInterruption(reason);
        if (interruption) interrupted(interruption);
        if (reason === 'timeout') throw new Error(`timeout:${timeout}`);
        if (reason === 'cancelled') throw new ExecutionFailure('cancelled', 'aborted');
        throw error;
      } finally {
        clearTimeout(timer);
        bridge?.close();
      }
    },
  });
  const bashTool = createBashToolDefinition(process.cwd());
  type Args = Parameters<NonNullable<typeof bashTool.renderCall>>[0];
  type RenderContext = Parameters<NonNullable<typeof bashTool.renderCall>>[2];
  type Theme = Parameters<NonNullable<typeof bashTool.renderCall>>[1];
  type Details = NonNullable<Parameters<NonNullable<typeof bashTool.renderResult>>[0]['details']> & { presentationInterruption?: ToolInterruption };
  const frame = (theme: Theme, context: RenderContext, bundled: boolean) => new Box(context.outputPad, 0,
    bundled ? line => theme.style(line, { bg: terminalRgb(theme.appearance === 'light' ? 0xffffff : 0) })
      : line => theme.bg(context.isPartial ? 'toolPendingBg' : context.isError ? 'toolErrorBg' : 'toolSuccessBg', line));
  pi.registerTool({
    ...bashTool,
    ...(interactive ? {
      renderShell: 'self' as const,
      renderCall: (args: Args, theme: Theme, context: RenderContext) => {
        const state: BashState = context.state;
        const native = bashTool.renderCall!(args, theme, { ...context, lastComponent: inner(context.lastComponent) });
        return presentTool(interactive, diagnostics, 'bash', theme, state, () => {
          const box = frame(theme, context, false);
          box.addChild(new Spacer(1));
          box.addChild(native);
          box.addChild({ render: () => state.hasResult ? [] : [''], invalidate() {} });
          return new BashPresentation(box, native);
        }, () => {
          const box = frame(theme, context, true);
          const light = theme.appearance === 'light';
          const fg = terminalRgb(light ? 0 : 0xffffff);
          const commandColor = terminalRgb(light ? 0x333333 : 0xd9d9d9);
          identity ??= promptIdentity();
          const prompt = (identity ? identity + ':' : '') + promptDirectory(context.cwd) + '$';
          const command = typeof args?.command === 'string' ? displayToolText(args.command) : undefined;
          const caret = command && context.isPartial && !context.argsComplete && !context.executionStarted;
          let cached: { width: number; lines: readonly string[] } | undefined;
          box.addChild({
            render(width) {
              if (cached?.width === width) return cached.lines;
              const text = theme.style(prompt, { fg, bold: true }) + ' ' + theme.style(command ||
                (args?.command != null && command === undefined ? '[invalid arg]' : '...'), { fg: commandColor }) +
                (caret ? theme.style('█', { fg }) : '');
              const lines = new Text(text, 0, 0).render(width);
              cached = { width, lines };
              return lines;
            },
            invalidate() { cached = undefined; },
          });
          return new BashPresentation(box, native);
        });
      },
      renderResult: (result, options, theme, context) => {
        const state: BashState = context.state;
        state.hasResult = true;
        const nativeContext = { ...context, lastComponent: inner(context.lastComponent) };
        const renderNative = (ctx: RenderContext) => bashTool.renderResult!(result, options, theme, ctx);
        return presentTool(interactive, diagnostics, 'bash', theme, state, () => {
          const native = renderNative(nativeContext);
          const box = frame(theme, context, false);
          box.addChild(native);
          box.addChild(new Spacer(1));
          return new BashPresentation(box, native);
        }, () => {
          const box = frame(theme, context, true);
          if (options.isPartial) {
            const native = renderNative(nativeContext);
            box.addChild(native);
            return new BashPresentation(box, native);
          }
          // Pi 1.10 draws its timer independently of the output. Suppress it on
          // the final frame, retaining the native content and its cached component.
          clearInterval(state.interval);
          state.interval = undefined;
          const native = renderNative({ ...nativeContext, state: { startedAt: undefined, endedAt: undefined, interval: undefined }, durationMs: undefined });
          const seconds = context.args?.timeout;
          const limit = typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 && seconds * 1000 <= maxBashTimeoutMs ? seconds : undefined;
          const details = result.details as Details | undefined;
          const footer = new Text(toolFooter(theme, context.isError, toolInterruption(details?.presentationInterruption), context.durationMs, limit), 0, 0);
          box.addChild({
            render(width) {
              const output = native.render(width);
              return [...output, ...(output.length ? [''] : []), ...footer.render(width)];
            },
            invalidate() { native.invalidate(); footer.invalidate(); },
          });
          return new BashPresentation(box, native);
        });
      },
    } satisfies Pick<typeof bashTool, 'renderShell' | 'renderCall' | 'renderResult'> : {}),
    // Let Pi settle discovery for explicit helper calls without delaying ordinary Bash.
    reachesTools: ({ command }) => typeof command === 'string' && /\bmcp[ \t]+(?:tools|call)\b/.test(command) ? 'all' : [],
    async execute(id, args, signal, onUpdate, ctx) {
      let reason: ToolInterruption | undefined;
      try {
        return await createBashToolDefinition(ctx.cwd, { operations: operations(ctx, id, value => { reason = value; }) }).execute(id, args, signal, onUpdate, ctx);
      } catch (error) {
        if (!interactive || !reason || !(error instanceof Error)) throw error;
        // Same result as Pi's thrown-error normalization, plus a bounded display
        // reason. Never infer the outcome from stdout or the native error text.
        const details: Details = { presentationInterruption: reason };
        return { content: [{ type: 'text', text: error.message }], details, isError: true };
      }
    },
    defaultActive: false,
    description: 'Persistent Bash: variables, functions, and aliases carry over between calls, including Codemode’s sh() and tool.bash(). Each call starts in the session working directory with set -e off. A timeout or cancellation resets the shell. ' + bashTool.description,
  });
  return () => bash.close();
}
