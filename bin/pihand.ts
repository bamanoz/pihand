#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import type { SettingsManager as PiSettingsManager } from '@earendil-works/pi-coding-agent';
import { createDiagnostics } from '../src/diagnostics.js';
import { packageVersion } from '../src/version.js';

const args = process.argv.slice(2);
const commandArgs: string[] = [];
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--') break;
  if (arg === '--agent-dir') i++;
  else commandArgs.push(arg);
}
if (args.length === 1 && (args[0] === '--version' || args[0] === '-v')) {
  const finish = createDiagnostics().start('cli.version');
  try {
    process.stdout.write(packageVersion() + '\n');
    finish('success');
  } catch {
    finish('error', 'invalid_manifest');
    console.error('ph: Cannot read a valid pihand package version. Reinstall pihand.');
    process.exitCode = 1;
  }
} else {
  const status = commandArgs[0] === 'mcp' && (commandArgs[1] === 'tools' || commandArgs[1] === 'call')
    ? await (await import('../src/bash-mcp.js')).bashMcpCommand(commandArgs)
    : undefined;
  if (status === undefined) await runPi();
  else process.exitCode = status;
}

async function runPi() {
  process.env.PI_SKIP_VERSION_CHECK = '1';
  const { main, parseArgs, SettingsManager } = await import('@earendil-works/pi-coding-agent');
  const { profileExtension } = await import('../src/extension.js');
  const { workerPath } = await import('../src/omp-runtime.js');
  const { installCliCommandHints } = await import('../src/resume-hint.js');
  const { installStartupBrand } = await import('../src/startup-brand.js');

  const command = commandArgs[0];
  const subcommands = new Set(['auth', 'install', 'remove', 'uninstall', 'list', 'config', 'update', 'mcp']);
  function fail(message: string): never {
    console.error(`ph: ${message}`);
    process.exit(1);
  }

  if (command === 'update') {
    const targets = commandArgs.slice(1);
    const positional = targets.find(arg => !arg.startsWith('-'));
    const packageTarget = targets.includes('--extensions') || targets.includes('--models') ||
      targets.includes('--extension') || (positional && positional !== 'pi' && positional !== 'self');
    if (targets.includes('--self') || targets.includes('--all') ||
        (!packageTarget && !targets.includes('--help') && !targets.includes('-h'))) {
      fail('The bundled Pi cannot update itself. Use ph update --extensions or reinstall pihand.');
    }
    // Pi treats a positional self alias with --extensions as an update of both.
    if ((positional === 'self' || positional === 'pi') && !targets.includes('--extension')) {
      fail('The bundled Pi cannot update itself.');
    }
  }

  let mainHelp = false;
  if (command === undefined || !subcommands.has(command)) {
    const separator = args.indexOf('--');
    const parsed = parseArgs(commandArgs);
    mainHelp = parsed.help === true;
    if (parsed.noTools || parsed.noBuiltinTools || parsed.noExtensions ||
        parsed.noMcp || parsed.systemPrompt !== undefined || parsed.appendSystemPrompt?.length || parsed.promptTemplates?.length) {
      fail('Tool, prompt, and resource overrides are not supported by the pihand profile.');
    }
    if (parsed.extensions?.includes('builtin:codemode')) fail('pihand supplies its own codemode replacement; builtin:codemode is not supported.');
    if (!parsed.help && !parsed.version && !parsed.listModels && !parsed.export) {
      const version = spawnSync('bun', ['--version'], { encoding: 'utf8', timeout: 5000 });
      const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version.stdout ?? '');
      const [major, minor, patch] = match?.slice(1).map(Number) ?? [0, 0, 0];
      if (version.status !== 0 || major < 1 || (major === 1 && (minor < 4 || (minor === 4 && patch < 4)))) {
        fail('Bun >=1.4.4 must be installed on PATH for the OMP workers.');
      }
      const runtime = spawnSync('bun', [workerPath, 'check'], { stdio: 'ignore', timeout: 10000 });
      if (runtime.status !== 0) fail('Cannot load the OMP workers. Reinstall pihand with optional dependencies on a supported platform.');
    }
    args.splice(separator === -1 ? args.length : separator, 0, '--no-prompt-templates');
  }

  // Pi 1.9's CLI does not expose a settings overlay in MainOptions. Apply the profile at
  // the effective getters, including after trust resolution, reload and session switches.
  // This affects only this process and never rewrites user or project settings.
  const getProjectSettings = SettingsManager.prototype.getProjectSettings;
  const getDefaultTools = SettingsManager.prototype.getDefaultTools;
  const pihandDefaultTools = ['bash', 'codemode'];
  Object.assign(SettingsManager.prototype, {
    getDefaultTools(this: PiSettingsManager) {
      const entries = this.getSettings().defaultTools;
      if (entries === undefined) return [...pihandDefaultTools];
      // Pi resolves a modifier-only list against its stock tools. Substitute just
      // that base; plain lists (including []) still go through Pi's own resolver.
      if (!Array.isArray(entries) || entries.length === 0 || !entries.every(entry =>
        typeof entry === 'string' && (entry[0] === '+' || entry[0] === '-'))) {
        return getDefaultTools.call(this);
      }
      const profile = this.getGlobalSettings().defaultTools;
      const selected = new Set(Array.isArray(profile) && profile.length === 0 ? [] : pihandDefaultTools);
      for (const entry of entries) {
        if (entry.length === 1) continue;
        if (entry[0] === '+') selected.add(entry.slice(1));
        else selected.delete(entry.slice(1));
      }
      return [...selected];
    },
    getProjectSettings(this: PiSettingsManager) {
      const settings = getProjectSettings.call(this);
      return { ...settings, extensions: [...(settings.extensions ?? []), '-builtin:codemode'] };
    },
    getCompactionEnabled: () => true,
    getCacheWarmingMode: () => 'off',
  });
  installStartupBrand();
  const restoreCommandHints = installCliCommandHints({ help: mainHelp });
  const restoreMcpHelp = command === 'mcp' ? (await import('../src/bash-mcp.js')).installMcpHelp() : () => {};
  try {
    await main(args, { extensionFactories: [{ name: 'pihand', factory: profileExtension, hidden: true }] });
  } finally {
    restoreMcpHelp();
    restoreCommandHints();
  }
}
