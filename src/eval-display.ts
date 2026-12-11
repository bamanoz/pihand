import { stripVTControlCharacters } from 'node:util';
import { highlightCode, truncateToVisualLines, type KeybindingHints, type Theme, type ToolDefinition } from '@earendil-works/pi-coding-agent';
import { type Component, Container, Spacer, Text, truncateToWidth } from '@earendil-works/pi-tui';
import type { evalParameters } from './eval.js';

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
export type EvalDetails = { calls: Call[]; omittedCalls: number; durationMs: number };

function displayText(text: string): string {
  return stripVTControlCharacters(text)
    .replace(/\r\n/g, '\n')
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\t/g, '   ');
}

function label(text: string, limit: number): string {
  const line = displayText(text).replace(/\s+/g, ' ').trim();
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

export type EvalRenderState = {
  code?: { source: string; grammar?: string; theme: Theme; compact: Component; expanded: Component };
};

function duration(ms: number | undefined): string | undefined {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return;
  return ms < 1000 ? Math.round(ms) + 'ms' : (ms / 1000).toFixed(1) + 's';
}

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

export const evalRenderers = {
  renderCall(args, theme, context) {
    const component = new Container();
    const language = args?.language === 'js' || args?.language === 'py' ? languages[args.language] : undefined;
    const title = typeof args?.title === 'string' ? label(args.title, titleLimit) : '';
    const heading = [language?.label, title].filter(Boolean).join(' · ');
    component.addChild(new Text(theme.fg('toolTitle', theme.bold('codemode')) + (heading ? ' · ' + heading : ''), 0, 0));
    if (typeof args?.code === 'string' && args.code) {
      const state = context.state;
      const grammar = language?.grammar;
      if (state.code?.source !== args.code || state.code.grammar !== grammar || state.code.theme !== theme) {
        const highlighted = highlightCode(displayText(args.code), grammar).join('\n');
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
        const time = duration(durationMs);
        component.addChild(new Text(theme.fg('toolTitle', label(name, nameLimit)) + ' · '
          + theme.fg(statusColors[status], status) + (time ? ' · ' + theme.fg('muted', time) : ''), 0, 0));
      }
    }
    const output = !isPartial && displayText(result.content.flatMap(item => item.type === 'text' ? [item.text] : []).join('\n'));
    if (output) {
      const styled = output.split('\n').map(line => theme.fg(context.isError ? 'error' : 'toolOutput', line)).join('\n');
      component.addChild(new Spacer(1));
      component.addChild(expanded ? new Text(styled, 0, 0)
        : preview(styled, 5, count => expandHint(theme, count + ' more output lines', context.keyHint)));
    }
    const time = duration((!isPartial ? context.durationMs : undefined) ?? details?.durationMs);
    if (time) {
      component.addChild(new Spacer(1));
      component.addChild(new Text(theme.fg('muted', (isPartial ? 'Elapsed ' : 'Took ') + time), 0, 0));
    }
    return component;
  },
} satisfies Required<Pick<ToolDefinition<typeof evalParameters, EvalDetails, EvalRenderState>, 'renderCall' | 'renderResult'>>;

function expandHint(theme: Theme, message: string, keyHint: KeybindingHints['keyHint']): string {
  return theme.fg('muted', '… (' + message + ', ') + keyHint('app.tools.expand', 'to expand') + theme.fg('muted', ')');
}
