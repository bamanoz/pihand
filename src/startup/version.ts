import { readFileSync } from 'node:fs';
import { compiledVersion } from './runtime-launch.js';

const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

export function packageVersion(): string {
  const { name, version } = compiledVersion === undefined
    ? JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'))
    : { name: '@bamanoz/pilcrow', version: compiledVersion };
  if (name !== '@bamanoz/pilcrow' || typeof version !== 'string' || version.trim() !== version || !semver.test(version)) {
    throw new Error('Invalid pilcrow package identity');
  }
  return version;
}
