import type { InteractiveMode, Theme, WorkingIndicatorOptions } from '@earendil-works/pi-coding-agent';
import type { Component, TUI } from '@earendil-works/pi-tui';
import type { BrandBranch, Diagnostics, Finish } from '../diagnostics.js';
import { goldPalette, goldText, isPolishedGold, workingGold } from './gold.js';
import { packageVersion } from './version.js';

const mark = [' ███████████', '██████  ██', ' █████  ██', '    ▒▒  ██', '    ▒▒  ██'];
const rampIndex = [' 01234211000', '012340  10', ' 13420  32', '    10  23', '    01  10'];
const durationMs = 720;
const frameMs = 50;
const sgr = /\x1b\[[\d;]*m/g;
// Pi prefixes the first hint with four logo cells and a gap.
const logoPrefix = /^(?:(?:\x1b\[[\d;]*m)*[▀█ ]){5}/;

type NativeHeader = Component & { build?: () => string; onLogoClick?: (...args: number[]) => void };
type ActiveIndicator = Component & { kind: string; setIndicator(options?: WorkingIndicatorOptions): void };
type HeaderHost = {
  builtInHeader?: NativeHeader;
  headerContainer: { children: Component[]; addChild(child: Component): void };
  ui: TUI & { readonly stopped?: boolean };
  isShuttingDown: boolean;
  workingIndicatorOptions?: WorkingIndicatorOptions;
  activeStatusIndicator?: ActiveIndicator;
  showWorkingStatusIndicator(): void;
  setWorkingIndicator(options?: WorkingIndicatorOptions): void;
  createExtensionUIContext(): { readonly theme: Theme };
  setExtensionHeader(factory?: unknown): void;
};

// Pi 1.10 has a replacement API, not a way to decorate its built-in header or
// supply a lower-priority working default. Adapt only this interactive host.
export function installStartupBrand(mode: InteractiveMode, diagnostics: Diagnostics): void {
  const host = mode as unknown as HeaderHost;
  const version = packageVersion();
  let liveTheme: Theme | undefined;
  const activeTheme = () => liveTheme ??= host.createExtensionUIContext().theme;
  // Native setWorkingIndicator(options) writes this slot, including frames: [].
  // Undefined is Pi's reset on rebind; the default is resolved against the live theme.
  let working = host.workingIndicatorOptions;
  let goldKey: string | undefined;
  let goldFrames: WorkingIndicatorOptions | undefined;
  const indicatorOptions = () => {
    const theme = activeTheme();
    if (working !== undefined || !isPolishedGold(theme)) return working;
    const key = theme.appearance + ':' + theme.getColorMode();
    if (goldKey !== key) {
      goldFrames = workingGold(theme);
      goldKey = key;
    }
    return goldFrames;
  };
  Object.defineProperty(host, 'workingIndicatorOptions', {
    configurable: true,
    get: indicatorOptions,
    set: (options: WorkingIndicatorOptions | undefined) => { working = options; },
  });
  // Native Loader copies its frames at construction. Keep an existing working
  // row in sync at repaint, but do not touch retry or compaction loaders.
  const showWorking = host.showWorkingStatusIndicator;
  const setWorking = host.setWorkingIndicator;
  let applied: WorkingIndicatorOptions | undefined;
  host.showWorkingStatusIndicator = function () {
    showWorking.call(this);
    const indicator = this.activeStatusIndicator;
    if (!indicator || indicator.kind !== 'working') return;
    applied = indicatorOptions();
    const invalidate = indicator.invalidate;
    indicator.invalidate = function () {
      const options = indicatorOptions();
      if (options !== applied) {
        applied = options;
        this.setIndicator(options);
      }
      invalidate.call(this);
    };
  };
  host.setWorkingIndicator = function (options) {
    setWorking.call(this, options);
    applied = indicatorOptions();
    if (options === undefined && applied !== undefined && this.activeStatusIndicator?.kind === 'working') {
      this.activeStatusIndicator.setIndicator(applied);
    }
  };

  let markHeader: NativeHeader | undefined;
  let started: number | undefined;
  let settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finish: Finish | undefined;
  function settle(outcome: Parameters<Finish>[0], branch: BrandBranch) {
    clearTimeout(timer);
    timer = undefined;
    settled = true;
    (finish ?? diagnostics.start('startup.brand'))(outcome, undefined, branch);
    finish = undefined;
  }
  function abort(branch: BrandBranch) {
    clearTimeout(timer);
    timer = undefined;
    if (finish) settle(branch === 'runtime_failure' ? 'error' : 'aborted', branch);
    else settled = true;
  }
  function nextFrame() {
    timer = undefined;
    if (host.isShuttingDown || host.ui.stopped) return abort('shutdown');
    if (!markHeader || !host.headerContainer.children.includes(markHeader)) return abort('replaced');
    const theme = activeTheme();
    if (!isPolishedGold(theme)) abort('theme_changed');
    else if (theme.getColorMode() !== 'truecolor') settle('success', 'indexed');
    markHeader.invalidate();
    host.ui.requestRender();
  }
  function brand(text: string): string {
    const theme = activeTheme();
    if (!isPolishedGold(theme)) {
      if (!settled) abort('theme_changed');
      return text;
    }
    const newline = text.indexOf('\n');
    if (newline < 0) return text;
    const firstLine = text.slice(0, newline).replace(sgr, '');
    const rest = text.slice(newline + 1);
    const label = 'Pilcrow ' + theme.fg('dim', 'v' + version);
    if (firstLine.startsWith('Pi v')) {
      if (!settled) settle('success', 'wordmark');
      return label + '\n' + rest;
    }
    if (!firstLine.startsWith('▀▀█') || !logoPrefix.test(rest)) {
      if (!settled) abort('runtime_failure');
      return text;
    }
    const truecolor = theme.getColorMode() === 'truecolor';
    let progress = 1;
    if (!settled) {
      if (!truecolor) settle('success', 'indexed');
      else {
        const now = performance.now();
        if (started === undefined) {
          started = now;
          finish = diagnostics.start('startup.brand');
        }
        progress = Math.min(1, (now - started) / durationMs);
        if (progress === 1) settle('success', 'sweep');
        else if (!timer) timer = setTimeout(nextFrame, frameMs).unref();
      }
    }
    const { ramp, peak } = goldPalette(theme);
    const rows = mark.map((line, y) => {
      const center = -3 + progress * 22 - y * 1.15;
      const cells = line.padEnd(12);
      const colored = truecolor ? Array.from(cells, (glyph, x) => glyph === ' ' ? glyph :
        goldText(theme, glyph, ramp[Number(rampIndex[y][x])], peak,
          progress === 1 ? 0 : Math.max(0, 1 - Math.abs(x - center) / 2.4) * (glyph === '▒' ? 0.28 : 0.83))).join('')
        : goldText(theme, cells);
      return colored + (y === 1 ? '  ' + label : '');
    });
    return [...rows, '', rest.replace(logoPrefix, '')].join('\n');
  }

  const replace = host.setExtensionHeader;
  host.setExtensionHeader = function (factory) {
    replace.call(this, factory);
    if (factory && markHeader && !host.headerContainer.children.includes(markHeader)) abort('replaced');
  };
  const stop = mode.stop;
  mode.stop = function (...args) {
    abort('shutdown');
    return stop.apply(this, args);
  };
  const init = mode.init;
  mode.init = async function () {
    const container = host.headerContainer;
    const addChild = container.addChild;
    const descriptor = Object.getOwnPropertyDescriptor(container, 'addChild');
    container.addChild = function (child: NativeHeader) {
      if (!markHeader && child === host.builtInHeader && typeof child.build === 'function') {
        markHeader = child;
        const build = child.build.bind(child);
        child.build = () => brand(build());
        const nativeClick = child.onLogoClick;
        Object.defineProperty(child, 'onLogoClick', {
          configurable: true,
          get: () => isPolishedGold(activeTheme()) ? undefined : nativeClick,
        });
      }
      addChild.call(this, child);
    };
    try {
      await init.call(this);
    } catch (error) {
      abort('runtime_failure');
      throw error;
    } finally {
      if (descriptor) Object.defineProperty(container, 'addChild', descriptor);
      else delete (container as Partial<typeof container>).addChild;
    }
  };
}
