#!/usr/bin/env bun
import { createDiagnostics } from '../src/diagnostics.js';
import { packageVersion } from '../src/startup/version.js';
import { compiledVersion, supervisorMarker, workerMarker } from '../src/startup/runtime-launch.js';
import { dirname, join } from 'node:path';

if (!process.versions.bun) { console.error('pc: Bun is required (>=1.4.4).'); process.exit(1); }
// Model Bash receives these only from the active transcript lease, never from the launcher.
for (const key of Object.keys(process.env)) {
  const name = process.platform === 'win32' ? key.toUpperCase() : key;
  if (name === 'PILCROW_CONTEXT_FILE' || name === 'PIHAND_CONTEXT_FILE') delete process.env[key];
}
const args = process.argv.slice(2);
if (compiledVersion !== undefined) {
  const root = dirname(process.execPath);
  process.env.PI_PACKAGE_DIR = join(root, 'pi-assets');
  process.env.PI_NATIVES_DIR = join(root, 'omp-assets');
  if (args[0] === workerMarker) {
    if (!process.connected || args.length !== 2 || !['eval', 'python'].includes(args[1]!)) {
      console.error('pc: Invalid internal worker invocation.');
      process.exit(1);
    }
    await (await import('../src/codemode/worker.js')).runWorker(args[1]);
  }
  if (args.at(-2) === supervisorMarker && (!process.connected || process.platform !== 'win32' ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(args.at(-1) ?? ''))) {
    console.error('pc: Invalid internal supervisor invocation.');
    process.exit(1);
  }
}
if (!(compiledVersion !== undefined && args[0] === workerMarker)) await runCli();

async function runCli() {
  const attached = process.platform === 'win32' && process.connected
    ? await (await import('../src/startup/supervisor.js')).attachSupervisor(args) : undefined;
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
      console.error('pc: Cannot read a valid Pilcrow package version. Reinstall @bamanoz/pilcrow.');
      process.exitCode = 1;
    }
  } else {
    const status = commandArgs[0] === 'mcp' && (commandArgs[1] === 'tools' || commandArgs[1] === 'call')
      ? await (await import('../src/bash/mcp.js')).bashMcpCommand(commandArgs)
      : undefined;
    if (status === undefined) await runPi();
    else process.exitCode = status;
  }

  async function runPi() {
    process.env.PI_SKIP_VERSION_CHECK = '1';
    const { main, parseArgs, SettingsManager } = await import('@earendil-works/pi-coding-agent');
    const { profileExtension } = await import('../src/profile/extension.js');
    const { installCliCommandHints } = await import('../src/startup/command-hints.js');

    const command = commandArgs[0];
    const subcommands = new Set(['auth', 'install', 'remove', 'uninstall', 'list', 'config', 'update', 'mcp']);
    function fail(message: string): never {
      console.error(`pc: ${message}`);
      process.exit(1);
    }

    if (command === 'update') {
      const targets = commandArgs.slice(1);
      const positional = targets.find(arg => !arg.startsWith('-'));
      const packageTarget = targets.includes('--extensions') || targets.includes('--models') ||
        targets.includes('--extension') || (positional && positional !== 'pi' && positional !== 'self');
      if (targets.includes('--self') || targets.includes('--all') ||
          (!packageTarget && !targets.includes('--help') && !targets.includes('-h'))) {
        fail('The bundled Pi cannot update itself. Use pc update --extensions or reinstall @bamanoz/pilcrow.');
      }
      // Pi treats a positional self alias with --extensions as an update of both.
      if ((positional === 'self' || positional === 'pi') && !targets.includes('--extension')) {
        fail('The bundled Pi cannot update itself.');
      }
    }

    let mainHelp = false;
    let working = false;
    if (command === undefined || !subcommands.has(command)) {
      const separator = args.indexOf('--');
      const parsed = parseArgs(commandArgs);
      mainHelp = parsed.help === true;
      working = !parsed.help && !parsed.version && parsed.listModels === undefined && !parsed.export;
      if (parsed.noTools || parsed.noBuiltinTools || parsed.noExtensions ||
          parsed.noMcp || parsed.systemPrompt !== undefined || parsed.appendSystemPrompt?.length || parsed.promptTemplates?.length) {
        fail('Tool, prompt, and resource overrides are not supported by the Pilcrow profile.');
      }
      if (parsed.extensions?.includes('builtin:codemode')) fail('Pilcrow supplies its own codemode replacement; builtin:codemode is not supported.');
      if (working) {
        const [major, minor, patch] = process.versions.bun!.split('.').map(Number);
        if (major < 1 || (major === 1 && (minor < 4 || (minor === 4 && patch < 4)))) fail('Bun >=1.4.4 is required.');
        const { workingMode } = await import('../src/startup/mode.js');
        if (!attached && process.platform === 'win32' && workingMode(parsed) === 'tui' && !parsed.diagnostics.some(d => d.type === 'error')) {
          const { supervise } = await import('../src/startup/supervisor.js');
          const { resolveProfile, startupPath } = await import('../src/startup/session-selection.js');
          const { agentDir, args: rest } = resolveProfile(args, process.cwd());
          const native = parseArgs(rest);
          const resumeArgs = restartArgs(native, agentDir, startupPath);
          process.exitCode = await supervise(process.argv[1]!, args, resumeArgs);
          return;
        }
        try { await import('@oh-my-pi/pi-natives'); }
        catch { fail('Cannot load the OMP native addon. Reinstall @bamanoz/pilcrow with optional dependencies on a supported platform.'); }
      }
      args.splice(separator === -1 ? args.length : separator, 0, '--no-prompt-templates');
    }

    const { installProfileSettings } = await import('../src/startup/profile-settings.js');
    installProfileSettings(SettingsManager);
    const restoreCommandHints = installCliCommandHints({ help: mainHelp });
    const restoreMcpHelp = command === 'mcp' ? (await import('../src/bash/mcp.js')).installMcpHelp() : () => {};
    try {
      if (working) {
        const result = await (await import('../src/startup/run.js')).runWorkingSession(args, attached);
        if (result !== undefined) process.exitCode = result;
      } else await main(args, { extensionFactories: [{ name: 'pilcrow', factory: profileExtension, hidden: true }] });
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    } finally {
      restoreMcpHelp();
      restoreCommandHints();
    }
  }

}

// Carry only public, reproducible options. Paths are anchored at initial launch;
// credentials and unknown flags are not reconstructed or silently dropped.
function restartArgs(parsed: import('@earendil-works/pi-coding-agent').Args, agentDir: string,
  startupPath: (cwd: string, path: string) => string): string[] | undefined {
  if (parsed.apiKey || parsed.unknownFlags.size || parsed.noSession) return;
  const args = ['--agent-dir', agentDir, ...parsed.resumeFlags];
  if (parsed.offline) args.push('--offline');
  if (parsed.sessionDir) args.push('--session-dir', startupPath(process.cwd(), parsed.sessionDir));
  return args;
}
