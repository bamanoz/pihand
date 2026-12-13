import type { Args } from '@earendil-works/pi-coding-agent';
export function workingMode(parsed: Pick<Args, 'mode' | 'print'>) {
  return parsed.mode === 'rpc' || parsed.mode === 'json' ? parsed.mode
    : parsed.print || !process.stdin.isTTY || !process.stdout.isTTY ? 'print' : 'tui';
}
