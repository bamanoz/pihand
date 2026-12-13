import { InteractiveMode, type Theme } from '@earendil-works/pi-coding-agent';

import { packageVersion } from './version.js';
const mark = [' ███████████', '██████  ██', ' █████  ██', '    ▒▒  ██', '    ▒▒  ██'];
const darkAmber = { kind: 'rgb', r: 230, g: 162, b: 60 } as const;
const lightAmber = { kind: 'rgb', r: 138, g: 82, b: 0 } as const;
const sgr = /\x1b\[[\d;]*m/g;
// Pi 1.9 prefixes the first hint with its four-cell mark and a space.
const logoPrefix = /^(?:(?:\x1b\[[\d;]*m)*[▀█ ]){5}/;

function brand(text: string, theme: Theme, version: string): string {
  const newline = text.indexOf('\n');
  if (newline < 0) return text;
  const firstLine = text.slice(0, newline).replace(sgr, '');
  const rest = text.slice(newline + 1);
  const label = 'Pilcrow ' + theme.fg('dim', 'v' + version);
  if (firstLine.startsWith('Pi v')) return label + '\n' + rest;
  if (!firstLine.startsWith('▀▀█') || !logoPrefix.test(rest)) return text;
  const amber = theme.appearance === 'light' ? lightAmber : darkAmber;
  const rows = mark.map((line, index) => theme.style(line.padEnd(12), { fg: amber }) + (index === 1 ? '  ' + label : ''));
  return [...rows, '', rest.replace(logoPrefix, '')].join('\n');
}

type NativeHeader = { build?: () => string; onLogoClick?: (...args: number[]) => void };
type HeaderHost = {
  builtInHeader?: NativeHeader;
  headerContainer: { addChild(child: NativeHeader): void };
  createExtensionUIContext(): { readonly theme: Theme };
};

// The public setHeader() replaces the whole header, including native help.
// Adapt Pi 1.9's built-in text builder as it mounts; leave its layout and state in place.
export function installStartupBrand(): void {
  const version = packageVersion();
  const init = InteractiveMode.prototype.init;
  InteractiveMode.prototype.init = async function () {
    const host = this as unknown as HeaderHost;
    const container = host.headerContainer;
    const addChild = container.addChild;
    const descriptor = Object.getOwnPropertyDescriptor(container, 'addChild');
    container.addChild = function (child) {
      if (child === host.builtInHeader && typeof child.build === 'function') {
        const build = child.build.bind(child);
        const ui = host.createExtensionUIContext();
        child.build = () => brand(build(), ui.theme, version);
        // The stock hit area and animation are specific to Pi's two-row mark.
        child.onLogoClick = undefined;
      }
      addChild.call(this, child);
    };
    try {
      await init.call(this);
    } finally {
      if (descriptor) Object.defineProperty(container, 'addChild', descriptor);
      else delete (container as Partial<typeof container>).addChild;
    }
  };
}
