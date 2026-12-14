import { stripVTControlCharacters } from 'node:util';
import { Theme, getMarkdownTheme, type InteractiveMode, type SettingsManager, type ThemeAppearance, type ThemeBg, type ThemeColor } from '@earendil-works/pi-coding-agent';
import { detectCapabilities, getTerminalColorMode, rgbColor } from '@earendil-works/pi-tui';
import { goldPalette, goldPalettes, goldText, isPolishedGold, polishedGold } from './gold.js';

import type { Diagnostics } from '../diagnostics.js';

const names = { light: 'pilcrow-light', dark: 'pilcrow-dark' } as const;
const automatic = names.light + '/' + names.dark;
const hex = (rgb: number) => '#' + rgb.toString(16).padStart(6, '0');

function bundledTheme(appearance: ThemeAppearance, settings: SettingsManager) {
  const light = appearance === 'light';
  const pick = (dark: string, pale: string) => light ? pale : dark;
  const palette = goldPalettes[appearance];
  const bronze = hex(palette.bronze);
  const gold = pick('#e6a23c', '#8a5200');
  const muted = pick('#b8aca0', '#625952');
  const dim = pick('#9e9186', '#72665c');
  const green = pick('#9ac4a9', '#245e43');
  const red = pick('#f0a69e', '#972b29');
  const blue = pick('#9dbde4', '#335f96');
  const fg: Record<ThemeColor, string> = {
    accent: gold, border: bronze, borderAccent: gold, borderMuted: dim,
    success: green, error: red, warning: gold, muted, dim, text: '', thinkingText: muted,
    scrollbarTrack: dim, scrollbarThumb: muted,
    searchMatchText: pick('#ffebc1', '#512f12'),
    userMessageText: pick('#f3e8dc', '#372a21'), customMessageText: muted, customMessageLabel: gold,
    toolTitle: gold, toolOutput: muted,
    mdHeading: gold, mdLink: blue, mdLinkUrl: dim, mdCode: pick('#e3bb85', '#7b491e'),
    mdCodeBlock: green, mdCodeBlockBorder: dim, mdQuote: muted, mdQuoteBorder: dim,
    mdHr: dim, mdListBullet: bronze,
    toolDiffAdded: green, toolDiffRemoved: red, toolDiffContext: muted,
    syntaxComment: dim, syntaxKeyword: blue, syntaxFunction: gold, syntaxVariable: muted,
    syntaxString: green, syntaxNumber: gold, syntaxType: blue, syntaxOperator: muted, syntaxPunctuation: muted,
    thinkingOff: bronze, thinkingMinimal: pick('#c48b45', '#84501a'), thinkingLow: pick('#cf944a', '#805019'),
    thinkingMedium: pick('#dca04f', '#7b4713'), thinkingHigh: pick('#e6ae58', '#764509'),
    thinkingXhigh: pick('#f0bc68', '#6a3b07'), thinkingMax: pick('#f9c978', '#623403'),
    bashMode: green,
  };
  const bg: Record<ThemeBg, string> = {
    selectedBg: pick('#463525', '#ecd8b8'), searchMatchBg: pick('#5c4124', '#ecd3aa'),
    userMessageBg: pick('#342e29', '#efe5d8'), customMessageBg: pick('#302c29', '#f3eae0'),
    toolPendingBg: pick('#2d2a27', '#f1ebe2'), toolSuccessBg: pick('#27322c', '#e7eee6'),
    toolErrorBg: pick('#3a2927', '#f2e4df'),
  };
  const mode = getTerminalColorMode({ ...detectCapabilities(() => false), ...settings.getTerminalCapabilityOverrides() });
  const theme = new Theme(fg, bg, mode, { appearance, name: names[appearance] });
  return Object.defineProperty(theme, polishedGold, { value: true });
}

// The loader and controller share this cwd-bound manager. Keep the overlay in
// its getter, so trust, reload and explicit native writes remain Pi-owned.
export function terminalThemePolicy(settings: SettingsManager, disabled = false) {
  const getThemeSetting = settings.getThemeSetting.bind(settings);
  let available = false;
  let failed = false;
  settings.getThemeSetting = () => getThemeSetting() ?? (available ? automatic : undefined);
  return {
    selection(explicit?: string) {
      if (disabled) return 'disabled';
      if (!available) return 'unavailable';
      return explicit !== undefined || getThemeSetting() !== undefined ? 'explicit' : 'default';
    },
    get failed() { return failed; },
    themesOverride<T extends { themes: Theme[] }>(base: T): T {
      available = false;
      failed = false;
      if (disabled || base.themes.some(theme => theme.name === names.light || theme.name === names.dark)) return base;
      try {
        const themes = [bundledTheme('light', settings), bundledTheme('dark', settings)];
        available = true;
        return { ...base, themes: [...base.themes, ...themes] };
      } catch {
        failed = true;
        return base;
      }
    },
  };
}

type MarkdownHost = {
  createExtensionUIContext(): { readonly theme: Theme };
  getMarkdownThemeWithSettings(): ReturnType<typeof getMarkdownTheme>;
};

export function installPilcrowMarkdown(mode: InteractiveMode): void {
  const host = mode as unknown as MarkdownHost;
  const native = host.getMarkdownThemeWithSettings;
  let liveTheme: Theme | undefined;
  host.getMarkdownThemeWithSettings = function () {
    const markdown = native.call(this);
    return { ...markdown, bold(text: string) {
      const theme = liveTheme ??= host.createExtensionUIContext().theme;
      const strong = markdown.bold(text);
      if (!isPolishedGold(theme)) return strong;
      return goldText(theme, strong, goldPalette(theme).ramp[theme.appearance === 'light' ? 2 : 3]);
    } };
  };
}

export const terminalRgb = (hex: number) => rgbColor(hex >> 16 & 255, hex >> 8 & 255, hex & 255);

export function displayToolText(text: string): string {
  return stripVTControlCharacters(text)
    .replace(/\r\n/g, '\n')
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\t/g, '   ');
}

export type ToolInterruption = 'timeout' | 'cancelled';
export const toolInterruption = (reason: unknown): ToolInterruption | undefined =>
  reason === 'timeout' || reason === 'cancelled' ? reason : undefined;

export function toolDuration(ms: number | undefined): string | undefined {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return;
  return ms < 1000 ? Math.round(ms) + 'ms' : (ms / 1000).toFixed(1) + 's';
}

export function toolFooter(theme: Theme, isError: boolean, reason: ToolInterruption | undefined, ms?: number, timeout?: number): string {
  const time = toolDuration(ms);
  return [
    timeout === undefined ? undefined : theme.fg('muted', 'Timeout ' + timeout + 's'),
    time && theme.fg('muted', 'Took ' + time),
    theme.fg(isError ? 'error' : 'success', isError
      ? reason === 'timeout' ? 'Timed out' : reason === 'cancelled' ? 'Cancelled' : 'Failed'
      : 'Succeeded'),
  ].filter(Boolean).join(theme.fg('muted', ' · '));
}

export type ToolPresentationState = { observedPresentation?: true; fallbackTheme?: Theme };

export function presentTool<T>(interactive: boolean, diagnostics: Diagnostics, tool: 'bash' | 'codemode', theme: Theme,
  state: ToolPresentationState, native: () => T, bundled: () => T): T {
  if (!interactive || state.fallbackTheme === theme) return native();
  const finish = !state.observedPresentation && diagnostics.start('tool.presentation', tool);
  state.observedPresentation = true;
  if (!isPolishedGold(theme)) {
    const result = native();
    if (finish) finish('success', undefined, 'native');
    return result;
  }
  try {
    const result = bundled();
    if (finish) finish('success', undefined, 'bundled');
    return result;
  } catch {
    state.fallbackTheme = theme;
    if (finish) finish('error', 'runtime_failure', 'fallback');
    return native();
  }
}
