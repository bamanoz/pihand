import { workingMode } from './mode.js';
import type { AttachedSupervisor } from './supervisor.js';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { reapAbandonedTranscripts } from '../transcript/ownership.js';
import { createAgentSessionRuntime, parseArgs, SettingsManager, InteractiveMode, runRpcMode,
  detectSupportedImageMimeTypeFromFile, hasTrustRequiringProjectResources, type Args } from '@earendil-works/pi-coding-agent';
import { setCapabilityOverrides, takeProgramResumeToken } from '@earendil-works/pi-tui';
import { StartupProjectTrust } from './project-trust.js';
import { resolveProfile, resolveSessionDir, selectStartupSession, startupPath } from './session-selection.js';
import { startupUI } from './ui.js';
import { configureNetwork } from './network.js';
import { runSeparatedPrint, separateConsole, separateOutput } from './output.js';
import { createDiagnostics } from '../diagnostics.js';
import { installStartupBrand } from './brand.js';
import { installPilcrowMarkdown } from './pilcrow-theme.js';
import { sessionRuntimeFactory } from './session-runtime.js';

const enabled = (value: string | undefined) => /^(?:1|true|yes)$/i.test(value ?? '');

async function initialInput(args: Args, cwd: string) {
  const messages = [...args.messages];
  const parts: string[] = [];
  const initialImages: { type: 'image'; mimeType: string; data: string }[] = [];
  if (!process.stdin.isTTY) {
    process.stdin.setEncoding('utf8');
    const chunks: string[] = [];
    for await (const chunk of process.stdin) chunks.push(String(chunk));
    const input = chunks.join('').trim();
    if (input) parts.push(input);
  }
  for (const arg of args.fileArgs) {
    const path = startupPath(cwd, arg.replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, ' '));
    const bytes = await readFile(path);
    if (!bytes.length) continue;
    const mimeType = await detectSupportedImageMimeTypeFromFile(path);
    if (mimeType) initialImages.push({ type: 'image', mimeType, data: bytes.toString('base64') });
    parts.push(`<file name="${path}">${mimeType ? '' : '\n' + bytes.toString('utf8').replace(/^\uFEFF/, '') + '\n'}</file>\n`);
  }
  if (messages.length) parts.push(messages.shift()!);
  return { initialMessage: parts.length ? parts.join('') : undefined, initialImages, messages };
}

export async function runWorkingSession(argv: string[], supervisor?: AttachedSupervisor): Promise<number | void> {
  const cwd = process.cwd();
  const { agentDir, args } = resolveProfile(argv, cwd);
  const parsed = parseArgs(args);
  const mode = workingMode(parsed);
  const programResumeToken = takeProgramResumeToken();
  const offline = parsed.offline || enabled(process.env.PI_OFFLINE);
  if (offline) process.env.PI_OFFLINE = '1';
  for (const diagnostic of parsed.diagnostics) console.error(diagnostic.message);
  if (parsed.diagnostics.some(d => d.type === 'error')) return 1;
  if (mode === 'rpc' && parsed.fileArgs.length) throw new Error('@file arguments are not supported in RPC mode');
  if (parsed.provider && !parsed.model) throw new Error('--provider requires --model');
  if (parsed.resume && !process.stdin.isTTY) throw new Error('--resume requires a terminal');

  const startupSettings = SettingsManager.create(cwd, agentDir);
  const global = SettingsManager.create(cwd, agentDir, { projectTrusted: false });
  configureNetwork(global);
  const ui = startupUI(global, mode, agentDir, parsed.useTheme);
  const restoreConsole = mode === 'tui' ? undefined : separateConsole();
  const output = mode === 'tui' ? undefined : separateOutput();
  try {
    const cleanupDiagnostics = createDiagnostics();
    reapAbandonedTranscripts(tmpdir(), 'draft', cleanupDiagnostics);
    const manager = await selectStartupSession(parsed, cwd, resolveSessionDir(parsed.sessionDir, startupSettings), ui);
    if (!manager) return;
    const trust = new StartupProjectTrust({ agentDir, override: parsed.projectTrustOverride,
      defaultTrust: startupSettings.getDefaultProjectTrust(), report: (file, error) => console.error(file, error) });
    const interactiveDiagnostics = mode === 'tui' ? createDiagnostics() : undefined;
    const createRuntime = sessionRuntimeFactory({ cwd, agentDir, parsed, mode, global, ui, trust, supervisor, cleanupDiagnostics, interactiveDiagnostics });
    const input = mode === 'rpc' ? undefined : await initialInput(parsed, cwd);
    const runtime = await createAgentSessionRuntime(createRuntime, { cwd: manager.getCwd(), agentDir, sessionManager: manager });
    const diagnostics = runtime.takeUnreportedDiagnostics();
    if (mode !== 'tui' || diagnostics.some(d => d.type === 'error')) for (const d of diagnostics) console.error(d.message);
    if (diagnostics.some(d => d.type === 'error') || mode !== 'tui' && !runtime.session.model) {
      if (!runtime.session.model) console.error('No models available. Configure a provider or use pc auth login.');
      await runtime.dispose();
      return 1;
    }
    setCapabilityOverrides(runtime.services.settingsManager.getTerminalCapabilityOverrides());
    if (mode === 'rpc') {
      if (!offline) void runtime.services.modelRuntime.refresh({ signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
      // The native RPC runner installs its guard synchronously, with no async gap.
      output!.restore();
      return await runRpcMode(runtime);
    }
    if (mode === 'tui') {
      const tui = new InteractiveMode(runtime, { initialMessage: input?.initialMessage, initialImages: input?.initialImages,
        initialMessages: input?.messages, verbose: parsed.verbose, tuiMode: parsed.tuiMode, initialThemeSetting: parsed.useTheme,
        startupDiagnostics: diagnostics, programResumeToken, programResumeFlags: parsed.resumeFlags,
        autoTrustOnReloadCwd: parsed.projectTrustOverride === undefined && !hasTrustRequiringProjectResources(manager.getCwd()) ? manager.getCwd() : undefined });
      installStartupBrand(tui, interactiveDiagnostics!);
      installPilcrowMarkdown(tui);
      if (enabled(process.env.PI_STARTUP_BENCHMARK)) { try { await tui.init(); } finally { tui.stop(); await runtime.dispose(); } }
      else await tui.run();
      return;
    }
    return await runSeparatedPrint(runtime, { ...input, mode: mode === 'json' ? 'json' : 'text' }, output!.response);
  } finally { output?.restore(); restoreConsole?.(); }
}
