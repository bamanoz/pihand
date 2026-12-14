import type { Theme, WorkingIndicatorOptions } from '@earendil-works/pi-coding-agent';
import { rgbColor } from '@earendil-works/pi-tui';

const dark = {
  ramp: [0xaa631f, 0xc9822b, 0xe6a23c, 0xfbc864, 0xffe8ab], peak: 0xfff4cc,
  bronze: 0xbd8340, shine: 0xffe5a7,
};
const light = {
  ramp: [0x623403, 0x764509, 0x8a5200, 0xa56b15, 0xb9812d], peak: 0xca8127,
  bronze: 0x87531d, shine: 0xae641a,
};

export const goldPalettes = { light, dark };
export const goldPalette = (theme: Theme) => goldPalettes[theme.appearance];

// Pi forwards property reads through its live theme proxy. A private instance
// marker survives that proxy but cannot be set by a same-named theme JSON.
export const polishedGold = Symbol('Pilcrow Polished Gold');
export const isPolishedGold = (theme: Theme): boolean =>
  (theme as Theme & { [polishedGold]?: true })[polishedGold] === true;
const channels = [16, 8, 0].map(shift => (rgb: number) => rgb >> shift & 255);

export function goldText(theme: Theme, text: string, rgb = goldPalette(theme).ramp[2], peak = rgb, mix = 0): string {
  const [r, g, b] = channels.map(channel => Math.round(channel(rgb) + (channel(peak) - channel(rgb)) * mix));
  return theme.style(text, { fg: rgbColor(r, g, b) });
}

export function workingGold(theme: Theme): WorkingIndicatorOptions {
  const { bronze, shine } = goldPalette(theme);
  if (theme.getColorMode() !== 'truecolor') return { frames: [goldText(theme, '▪▪▪▪▪')] };
  return { intervalMs: 170, frames: Array.from({ length: 9 }, (_, step) =>
    Array.from({ length: 5 }, (_, i) => goldText(theme, '▪', Math.abs(step - 2 - i) < 1.1 ? shine : bronze)).join('')) };
}
