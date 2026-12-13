import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import {
  getAgentDir, ExtensionInputComponent, ExtensionSelectorComponent, initTheme, SessionManager, SessionSelectorComponent,
  type ProjectTrustContext, type SettingsManager,
} from '@earendil-works/pi-coding-agent';
import { getKeybindings, KeybindingsManager, ProcessTerminal, setCapabilityOverrides, setKeybindings, TUI_KEYBINDINGS, TuiMainScreen, type KeybindingsConfig, type Component, type ProgramStatus } from '@earendil-works/pi-tui';
import type { SessionSelectionUI } from './session-selection.js';

type BlockedKind = NonNullable<ProgramStatus['kind']>;
type TrustUI = ProjectTrustContext['ui'];

// Only bindings used before InteractiveMode starts. The native host reads and
// applies the full profile keymap itself once it takes ownership of the TUI.
const startupActions = {
  'app.tools.expand': { defaultKeys: 'ctrl+o', description: 'Toggle tool output' },
  'app.session.toggleNamedFilter': { defaultKeys: 'ctrl+n', description: 'Toggle named session filter' },
  'app.session.togglePath': { defaultKeys: 'ctrl+p', description: 'Toggle session path display' },
  'app.session.toggleSort': { defaultKeys: 'ctrl+s', description: 'Toggle session sort' },
  'app.session.delete': { defaultKeys: 'ctrl+d', description: 'Delete session' },
  'app.session.deleteNoninvasive': { defaultKeys: 'ctrl+backspace', description: 'Delete session when query is empty' },
  'app.session.rename': { defaultKeys: 'ctrl+r', description: 'Rename session' },
} as const;
const legacy: Record<string, string> = { selectConfirm: 'tui.select.confirm', selectCancel: 'tui.select.cancel',
  selectUp: 'tui.select.up', selectDown: 'tui.select.down', selectPageUp: 'tui.select.pageUp', selectPageDown: 'tui.select.pageDown',
  submit: 'tui.input.submit', tab: 'tui.input.tab', expandTools: 'app.tools.expand',
  toggleSessionPath: 'app.session.togglePath', toggleSessionSort: 'app.session.toggleSort', toggleSessionNamedFilter: 'app.session.toggleNamedFilter',
  renameSession: 'app.session.rename', deleteSession: 'app.session.delete', deleteSessionNoninvasive: 'app.session.deleteNoninvasive' };
function startupKeybindings(agentDir: string) {
  const definitions = { ...TUI_KEYBINDINGS, ...startupActions };
  const overrides: KeybindingsConfig = {};
  try {
    const raw = JSON.parse(readFileSync(join(agentDir, 'keybindings.json'), 'utf8').replace(/^\uFEFF/, ''));
    for (const [key, value] of Object.entries(raw as object)) {
      const name = legacy[key] ?? key;
      if (Object.hasOwn(definitions, name) && (!Object.hasOwn(raw, name) || key === name) &&
          (typeof value === 'string' || Array.isArray(value) && value.every(item => typeof item === 'string'))) {
        Object.assign(overrides, { [name]: value });
      }
    }
  } catch { /* The native host reports malformed profile bindings. */ }
  return new KeybindingsManager(definitions, overrides);
}

function startupTheme(setting: string | undefined): string | undefined {
  const auto = setting?.split('/').map(name => name.trim());
  if (auto?.length !== 2) return setting;
  const background = Number(process.env.COLORFGBG?.split(';').at(-1));
  return auto[background === 7 || background >= 9 && background <= 15 ? 0 : 1];
}

// Own the terminal only for the lifetime of a single startup dialog. All input
// handling and list rendering remain in Pi's public native components.
async function dialog(settings: SettingsManager, build: (ui: TuiMainScreen, finish: (value?: string) => void) => {
  component: Component; focus?: Component; dispose?: () => void;
}, agentDir: string, theme: string | undefined, status?: { kind: BlockedKind; message: string }): Promise<string | undefined> {
  setCapabilityOverrides(settings.getTerminalCapabilityOverrides());
  initTheme(startupTheme(theme ?? settings.getThemeSetting()), false);
  const terminal = new ProcessTerminal();
  const ui = new TuiMainScreen(terminal, settings.getShowHardwareCursor());
  ui.setClearOnShrink(settings.getClearOnShrink());
  const keybindings = getKeybindings();
  setKeybindings(startupKeybindings(agentDir));
  let widget: ReturnType<typeof build> | undefined;
  try {
    return await new Promise<string | undefined>(resolve => {
      widget = build(ui, resolve);
      ui.addChild(widget.component);
      ui.setFocus(widget.focus ?? widget.component);
      if (status) terminal.setProgramStatus({ state: 'blocked', app: 'pc', ...status });
      ui.start();
    });
  } finally {
    widget?.dispose?.();
    ui.stop();
    setKeybindings(keybindings);
    if (process.stdout.writableNeedDrain) await new Promise<void>(resolve => process.stdout.once('drain', resolve));
  }
}

export function startupUI(settings: SettingsManager, mode: ProjectTrustContext['mode'], agentDir = getAgentDir(), theme?: string): SessionSelectionUI & {
  trustContext(cwd: string): ProjectTrustContext;
} {
  const hasUI = mode === 'tui';
  const select = (title: string, options: string[], kind: BlockedKind = 'question') => dialog(settings, (ui, finish) => {
    const component = new ExtensionSelectorComponent(title, options, finish, () => finish(), { tui: ui });
    return { component, dispose: () => component.dispose() };
  }, agentDir, theme, { kind, message: title.split('\n', 1)[0] });
  const trustUI: TrustUI = {
    select: (title, options, opts) => hasUI ? select(title, options, opts?.blockedKind) : Promise.resolve(undefined),
    confirm: async (title, message, opts) => hasUI && (await select(
      title + '\n' + message, ['Yes', 'No'], opts?.blockedKind ?? 'permission')) === 'Yes',
    input: (title, placeholder, opts) => hasUI ? dialog(settings, (ui, finish) => {
      const component = new ExtensionInputComponent(title, placeholder, finish, () => finish(), { tui: ui });
      return { component, dispose: () => component.dispose() };
    }, agentDir, theme, { kind: opts?.blockedKind ?? 'question', message: title }) : Promise.resolve(undefined),
    notify: message => { if (!hasUI) console.error(message); },
  };
  return {
    trustContext: cwd => ({ cwd, mode, hasUI, ui: trustUI }),
    pickSession: (cwd, directory) => dialog(settings, (ui, finish) => {
      const component = new SessionSelectorComponent(
        (progress, signal) => SessionManager.list(cwd, directory, progress, signal),
        (progress, signal) => SessionManager.listAll(directory, progress, signal),
        finish, () => finish(), () => finish(), () => ui.requestRender(), { showRenameHint: false },
      );
      return { component, focus: component.getSessionList() };
    }, agentDir, theme),
    async confirmCrossProjectFork(project) {
      console.error(`Session found in different project: ${project}`);
      const input = createInterface({ input: process.stdin });
      try {
        process.stderr.write('Fork this session into current directory? [y/N] ');
        for await (const line of input) return /^(y|yes)$/i.test(line);
        return false;
      } finally { input.close(); }
    },
    async missingWorkingDirectory(path, storedCwd, cwd) {
      if (!hasUI) throw new Error(`Stored session working directory does not exist: ${storedCwd}\nSession file: ${path}\nCurrent working directory: ${cwd}`);
      const continueLabel = `Continue in ${cwd} (asks again next time)`;
      const forkLabel = `Fork into ${cwd} (new session ID, original kept)`;
      const choice = await select(`Session cwd does not exist: ${storedCwd}`, [continueLabel, forkLabel, 'Cancel']);
      return choice === continueLabel ? 'continue' : choice === forkLabel ? 'fork' : undefined;
    },
  };
}
