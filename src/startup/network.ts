import type { SettingsManager } from '@earendil-works/pi-coding-agent';
import { createRequire } from 'node:module';

// Bun treats the bare 'undici' specifier as a builtin shim. Resolve the
// declared npm package entry explicitly so install and dispatch use one stack.
const require = createRequire(import.meta.url);
const { EnvHttpProxyAgent, install, setGlobalDispatcher }: typeof import('undici') = require('undici/index.js');

let configured: string | undefined;
export function configureNetwork(settings: SettingsManager): void {
  const proxy = settings.getGlobalSettings().httpProxy?.trim();
  if (proxy) {
    process.env.HTTP_PROXY ??= proxy;
    process.env.HTTPS_PROXY ??= proxy;
  }
  const timeout = settings.getHttpIdleTimeoutMs();
  const key = JSON.stringify([timeout, process.env.HTTP_PROXY, process.env.HTTPS_PROXY, process.env.NO_PROXY]);
  if (key === configured) return;
  setGlobalDispatcher(new EnvHttpProxyAgent({ allowH2: false, proxyTunnel: true,
    headersTimeout: timeout, bodyTimeout: timeout, connect: { autoSelectFamilyAttemptTimeout: 2000 } }));
  if (configured === undefined) install();
  configured = key;
}
