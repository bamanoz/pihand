import { highlightCode, truncateToVisualLines, type KeybindingHints, type Theme, type ToolDefinition } from '@earendil-works/pi-coding-agent';
import { type Component, Box, Container, Spacer, Text, truncateToWidth, visibleWidth, wrapTextWithAnsi } from '@earendil-works/pi-tui';
import type { Diagnostics } from '../diagnostics.js';
import { displayToolText, presentTool, terminalRgb, toolDuration, toolFooter, toolInterruption,
  type ToolInterruption, type ToolPresentationState } from '../startup/pilcrow-theme.js';
import type { evalParameters } from './tool.js';

// Model input and worker dispatch are independent of these presentation choices.
const languages = {
  js: { label: 'JavaScript', grammar: 'javascript' },
  py: { label: 'Python', grammar: 'python' },
} as const;
const callPreviewCount = 8;
const retainedCallCount = 64;
const nameLimit = 120;
const titleLimit = 240;
const updateIntervalMs = 50;
const clockIntervalMs = 1000;

const statusColors = { running: 'warning', succeeded: 'success', failed: 'error', cancelled: 'muted' } as const;
type Status = keyof typeof statusColors;
type Call = { name: string; status: Status; durationMs?: number };
export type EvalDetails = { calls: Call[]; omittedCalls: number; durationMs: number; presentationInterruption?: ToolInterruption; presentationEmpty?: true };

function label(text: string, limit: number): string {
  const line = displayToolText(text).replace(/\s+/g, ' ').trim();
  return line.length > limit ? line.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, '') + '…' : line;
}

// The only new persisted data is a bounded display summary. Pi's existing
// executeTool recording and result transport are independent of this summary.
export class EvalActivity {
  readonly #startedAt = performance.now();
  readonly #calls: Call[] = [];
  #omittedCalls = 0;
  #closed = false;
  #pending?: ReturnType<typeof setTimeout>;
  #clock?: ReturnType<typeof setInterval>;

  constructor(private readonly onUpdate?: (update: { content: []; details: EvalDetails }) => void) {}

  start() {
    if (!this.onUpdate) return;
    this.#publish();
    this.#clock = setInterval(() => this.#schedule(), clockIntervalMs);
  }

  begin(name: string): (status: Exclude<Status, 'running'>) => void {
    const startedAt = performance.now();
    const call: Call = { name: label(name, nameLimit) || '(unnamed tool)', status: 'running' };
    this.#calls.push(call);
    if (this.#calls.length > retainedCallCount) {
      this.#calls.shift();
      this.#omittedCalls++;
    }
    this.#schedule();
    return status => {
      if (this.#closed || call.status !== 'running') return;
      call.status = status;
      call.durationMs = Math.round(performance.now() - startedAt);
      this.#schedule();
    };
  }

  close(): EvalDetails {
    this.#closed = true;
    clearInterval(this.#clock);
    clearTimeout(this.#pending);
    for (const call of this.#calls) {
      if (call.status === 'running') call.status = 'cancelled';
    }
    return this.#snapshot();
  }

  #snapshot(): EvalDetails {
    return {
      calls: this.#calls.map(call => ({ ...call })),
      omittedCalls: this.#omittedCalls,
      durationMs: Math.round(performance.now() - this.#startedAt),
    };
  }

  #publish() {
    this.onUpdate?.({ content: [], details: this.#snapshot() });
  }

  #schedule() {
    if (!this.onUpdate || this.#closed || this.#pending) return;
    this.#pending = setTimeout(() => {
      this.#pending = undefined;
      this.#publish();
    }, updateIntervalMs);
  }
}

export type EvalRenderState = ToolPresentationState & {
  hasResult?: true;
  editor?: { source: string; grammar?: string; theme: Theme; lines: string[] };
  code?: { source: string; grammar?: string; theme: Theme; compact: Component; expanded: Component };
};

function preview(text: string, limit: number, hint: (skipped: number) => string): Component {
  let cached: { width: number; lines: string[] } | undefined;
  return {
    render(width) {
      if (cached?.width === width) return cached.lines;
      const { visualLines, skippedCount } = truncateToVisualLines(text, limit, width, 0, 'start');
      const lines = skippedCount ? [...visualLines, truncateToWidth(hint(skippedCount), width, '…')] : [...visualLines];
      cached = { width, lines };
      return lines;
    },
    invalidate() { cached = undefined; },
  };
}

type EvalRenderers = Required<Pick<ToolDefinition<typeof evalParameters, EvalDetails, EvalRenderState>, 'renderCall' | 'renderResult'>>;
const nativeRenderers: EvalRenderers = {
  renderCall(args, theme, context) {
    const component = new Container();
    const language = args?.language === 'js' || args?.language === 'py' ? languages[args.language] : undefined;
    const title = typeof args?.title === 'string' ? label(args.title, titleLimit) : '';
    const heading = [language?.label, title].filter(Boolean).join(' · ');
    const name = theme.bold('codemode');
    const accent = theme.fg('toolTitle', name);
    component.addChild(new Text(accent + (heading ? ' · ' + heading : ''), 0, 0));
    if (typeof args?.code === 'string' && args.code) {
      const state = context.state;
      const grammar = language?.grammar;
      if (state.code?.source !== args.code || state.code.grammar !== grammar || state.code.theme !== theme) {
        const highlighted = highlightCode(displayToolText(args.code), grammar).join('\n');
        const { keyHint } = context;
        state.code = {
          source: args.code, grammar, theme,
          compact: preview(highlighted, 10, count => expandHint(theme, count + ' more code lines', keyHint)),
          expanded: new Text(highlighted, 0, 0),
        };
      }
      component.addChild(context.expanded ? state.code.expanded : state.code.compact);
    }
    return component;
  },
  renderResult(result, { expanded, isPartial }, theme, context) {
    const component = new Container();
    const { details } = result;
    const calls = Array.isArray(details?.calls) ? details.calls : [];
    const shown = expanded ? calls : calls.slice(-callPreviewCount);
    if (shown.length || details?.omittedCalls) {
      component.addChild(new Spacer(1));
      if (details?.omittedCalls) {
        component.addChild(new Text(theme.fg('muted', details.omittedCalls + ' earlier call details not retained'), 0, 0));
      }
      if (shown.length < calls.length) {
        const hidden = calls.length - shown.length;
        component.addChild(new Text(expandHint(theme, hidden + (hidden === 1 ? ' more call' : ' more calls'), context.keyHint), 0, 0));
      }
      for (const { name, status, durationMs } of shown) {
        const time = toolDuration(durationMs);
        component.addChild(new Text(theme.fg('toolTitle', label(name, nameLimit)) + ' · '
          + theme.fg(statusColors[status], status) + (time ? ' · ' + theme.fg('muted', time) : ''), 0, 0));
      }
    }
    const output = !isPartial && displayToolText(result.content.flatMap(item => item.type === 'text' ? [item.text] : []).join('\n'));
    if (output) {
      const styled = output.split('\n').map(line => theme.fg(context.isError ? 'error' : 'toolOutput', line)).join('\n');
      component.addChild(new Spacer(1));
      component.addChild(expanded ? new Text(styled, 0, 0)
        : preview(styled, 5, count => expandHint(theme, count + ' more output lines', context.keyHint)));
    }
    const time = toolDuration((!isPartial ? context.durationMs : undefined) ?? details?.durationMs);
    if (time) {
      component.addChild(new Spacer(1));
      component.addChild(new Text(theme.fg('muted', (isPartial ? 'Elapsed ' : 'Took ') + time), 0, 0));
    }
    return component;
  },
};

function expandHint(theme: Theme, message: string, keyHint: KeybindingHints['keyHint']): string {
  return theme.fg('muted', '… (' + message + ', ') + keyHint('app.tools.expand', 'to expand') + theme.fg('muted', ')');
}

// Reuse Pi’s language grammars, mapping their foreground tokens into the
// editor palette without changing the theme used by Markdown or other tools.
function editorHighlight(source: string, grammar: string | undefined, theme: Theme, neutral: number): string[] {
  const light = theme.appearance === 'light';
  const ochre = light ? 0x805314 : 0xe3bb85;
  const prefix = (color: number) => theme.style('', { fg: terminalRgb(color) }).replace(/\x1b\[39m$/, '');
  const token = (name: Parameters<Theme['fg']>[0]) => theme.fg(name, '').match(/^\x1b\[(?:38;[\d;]+|\d+)m/)?.[0];
  const colors = new Map<string | undefined, string>([
    ...(['syntaxString', 'syntaxNumber'] as const).map(name => [token(name), prefix(ochre)] as const),
    [token('toolDiffRemoved'), prefix(neutral)],
  ]);
  colors.set('\x1b[39m', prefix(neutral));
  if (!grammar) return source.split('\n').map(line => prefix(neutral) + line + '\x1b[39m');
  return highlightCode(source, grammar).map(line => prefix(neutral) + line.replace(/\x1b\[[\d;]*m/g, ansi => colors.get(ansi) ?? ansi) + '\x1b[39m');
}

function editorSurface(theme: Theme, line: string) {
  return theme.style(line, { bg: terminalRgb(theme.appearance === 'light' ? 0xf3ebdf : 0x25231f) });
}

function editorCall(args: Parameters<EvalRenderers['renderCall']>[0], theme: Theme, context: Parameters<EvalRenderers['renderCall']>[2]): Component {
  const light = theme.appearance === 'light';
  const neutral = light ? 0x302b26 : 0xe0d9d1;
  const paint = (line: string) => editorSurface(theme, line);
  const pad = (line: string, width: number) => line + ' '.repeat(Math.max(0, width - visibleWidth(line)));
  const source = typeof args?.code === 'string' ? args.code : '';
  const lang = args?.language === 'js' || args?.language === 'py' ? args.language : undefined;
  const grammar = lang && languages[lang].grammar;
  const title = typeof args?.title === 'string' ? label(args.title, titleLimit) : '';
  const state = context.state;
  if (!state.editor || state.editor.source !== source || state.editor.grammar !== grammar || state.editor.theme !== theme) {
    state.editor = { source, grammar, theme, lines: source ? editorHighlight(displayToolText(source), grammar, theme, neutral) : [] };
  }
  const { lines } = state.editor;
  const caret = lines.length > 0 && context.isPartial && !context.argsComplete && !context.executionStarted;
  let cache: { width: number; rows: string[] } | undefined;
  return {
    render(width) {
      if (cache?.width === width) return cache.rows;
      const margin = Math.min(context.outputPad, Math.max(0, Math.floor((width - 1) / 2)));
      const space = ' '.repeat(margin);
      const innerWidth = width - 2 * margin;
      const gutter = Math.min(Math.max(0, innerWidth - 2), String(lines.length).length + 2);
      const digits = Math.max(0, gutter - 2);
      const rows: string[] = [];
      let skipped = 0;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i] + (caret && i === lines.length - 1 ? theme.style('█', { fg: terminalRgb(neutral) }) : '');
        const wrapped = wrapTextWithAnsi(line, innerWidth - gutter);
        for (let j = 0; j < wrapped.length; j++) {
          if (!context.expanded && !caret && rows.length === 10) { skipped += wrapped.length - j; break; }
          const number = j || !digits ? ' '.repeat(gutter) : theme.fg('muted', String(i + 1).padStart(digits) + '  ');
          rows.push(paint(pad(space + number + wrapped[j] + '\x1b[39m', width)));
        }
      }
      if (skipped) rows.push(paint(pad(space + truncateToWidth(expandHint(theme, skipped + ' more code lines', context.keyHint), innerWidth, '…'), width)));
      const name = theme.fg('toolTitle', theme.bold('codemode'));
      const prefix = name + (lang ? theme.fg('muted', '  [' + lang.toUpperCase() + ']') : '');
      const count = lines.length + (lines.length === 1 ? ' line' : ' lines');
      const room = innerWidth - visibleWidth(prefix);
      const showCount = room >= count.length + 2;
      const titleWidth = room - (showCount ? count.length + 2 : 0);
      const lhs = truncateToWidth(prefix + (title && titleWidth > 2 ? theme.fg('muted', truncateToWidth('  ' + title, titleWidth, '…')) : ''), innerWidth, '…');
      const status = showCount ? pad(lhs, innerWidth - count.length) + theme.fg('muted', count) : lhs;
      rows.push(theme.style(pad(space + status, width), { bg: terminalRgb(light ? 0xe6d9c8 : 0x3c342a) }));
      cache = { width, rows };
      return rows;
    },
    invalidate() { cache = undefined; },
  };
}

export const evalRenderers = (interactive: boolean, diagnostics: Diagnostics) => {
  if (!interactive) return nativeRenderers;
  const renderers: EvalRenderers = {
    renderCall(args, theme, context) {
      return presentTool<Component>(interactive, diagnostics, 'codemode', theme, context.state, () => {
        const box = nativeBox(theme, context);
        box.addChild(new Spacer(1));
        box.addChild(nativeRenderers.renderCall(args, theme, context));
        box.addChild({ render: () => context.state.hasResult ? [] : [''], invalidate() {} });
        return box;
      }, () => editorCall(args, theme, context));
    },
    renderResult(result, options, theme, context) {
      context.state.hasResult = true;
      return presentTool(interactive, diagnostics, 'codemode', theme, context.state, () => {
        const box = nativeBox(theme, context);
        box.addChild(nativeRenderers.renderResult(result, options, theme, context));
        box.addChild(new Spacer(1));
        return box;
      }, () => {
        const component = new Box(context.outputPad, 0, line => editorSurface(theme, line));
        const { expanded, isPartial } = options;
        const { details } = result;
        const raw = !isPartial && displayToolText(result.content.flatMap(item => item.type === 'text' ? [item.text] : []).join('\n')).replace(/\n+$/, '');
        // Old sessions have no empty-result flag; preserve their visible text.
        if (raw && !details?.presentationEmpty) {
          const styled = raw.split('\n').map(line => theme.fg('toolOutput', line)).join('\n');
          component.addChild(expanded ? new Text(styled, 0, 0)
            : preview(styled, 5, count => expandHint(theme, count + ' more output lines', context.keyHint)));
        }
        const ms = (!isPartial ? context.durationMs : undefined) ?? details?.durationMs;
        const elapsed = isPartial && toolDuration(ms);
        if (elapsed || !isPartial) {
          component.addChild(new Spacer(1));
          component.addChild(new Text(elapsed ? theme.fg('muted', 'Elapsed ' + elapsed)
            : toolFooter(theme, context.isError, toolInterruption(details?.presentationInterruption), ms), 0, 0));
        }
        return component;
      });
    },
  };
  return { ...renderers, renderShell: 'self' as const };
};

function nativeBox(theme: Theme, context: Parameters<EvalRenderers['renderCall']>[2]) {
  return new Box(context.outputPad, 0, line => theme.bg(context.isPartial ? 'toolPendingBg'
    : context.isError ? 'toolErrorBg' : 'toolSuccessBg', line));
}
