import {
  hasTrustRequiringProjectResources, ProjectTrustStore, SettingsManager,
  type CreateAgentSessionServicesOptions, type DefaultProjectTrust, type LoadExtensionsResult,
  type ProjectTrustContext, type ProjectTrustUpdate,
} from '@earendil-works/pi-coding-agent';
import { realpathSync } from 'node:fs';
import { dirname } from 'node:path';

interface TrustChoice {
  label: string;
  trusted: boolean;
  updates: ProjectTrustUpdate[];
}

function choices(cwd: string): TrustChoice[] {
  // Use the same canonical directory for the prompt and parent choice. The SDK
  // trust store still owns canonicalization, locking and persistence of updates.
  const path = realpathSync(cwd);
  const parent = dirname(path);
  return [
    { label: 'Trust', trusted: true, updates: [{ path, decision: true }] },
    ...(parent === path ? [] : [{ label: `Trust parent folder (${parent})`, trusted: true,
      updates: [{ path: parent, decision: true }, { path, decision: null }] }]),
    { label: 'Trust (this session only)', trusted: true, updates: [] },
    { label: 'Do not trust', trusted: false, updates: [{ path, decision: false }] },
    { label: 'Do not trust (this session only)', trusted: false, updates: [] },
  ];
}

interface ResolutionOptions {
  agentDir: string;
  override?: boolean;
  defaultTrust: DefaultProjectTrust;
  report: (extensionPath: string, error: unknown) => void;
}

interface PreparedTrust {
  settingsManager: SettingsManager;
  resourceLoaderReloadOptions?: CreateAgentSessionServicesOptions['resourceLoaderReloadOptions'];
}

// Scope remembered-in-process decisions to a single native runtime host. This
// instance is shared by its replacement factory, not by other launches.
export class StartupProjectTrust {
  readonly #store: ProjectTrustStore;
  readonly #decisions = new Map<string, boolean>();

  constructor(private readonly options: ResolutionOptions) {
    this.#store = new ProjectTrustStore(options.agentDir);
  }

  forDirectory(context: ProjectTrustContext): PreparedTrust {
    const { cwd } = context;
    const { agentDir, override } = this.options;
    const known = override ?? this.#decisions.get(cwd);
    if (known !== undefined || !hasTrustRequiringProjectResources(cwd)) {
      const projectTrusted = known ?? this.#store.get(cwd) ?? true;
      return { settingsManager: SettingsManager.create(cwd, agentDir, { projectTrusted }) };
    }
    // Pi constructs this callback's extension set while project settings and
    // resources are untrusted. Never dispatch trust from the final loaded set.
    return {
      settingsManager: SettingsManager.create(cwd, agentDir, { projectTrusted: false }),
      resourceLoaderReloadOptions: {
        resolveProjectTrust: async ({ extensionsResult }) => {
          const trusted = await this.#resolve(context, extensionsResult);
          this.#decisions.set(cwd, trusted);
          return trusted;
        },
      },
    };
  }

  async #resolve(context: ProjectTrustContext, extensions: LoadExtensionsResult): Promise<boolean> {
    const { cwd } = context;
    const participants = extensions.extensions.map(extension => ({
      path: extension.path,
      handlers: extension.handlers.get('project_trust')?.slice() ?? [],
    }));
    for (const { path, handlers } of participants) for (const handler of handlers) {
      let decision: unknown;
      try {
        decision = await handler({ type: 'project_trust', cwd }, context);
      } catch (error) {
        this.options.report(path, error);
        continue;
      }
      if (!decision || typeof decision !== 'object' || !('trusted' in decision) ||
          (decision.trusted !== 'yes' && decision.trusted !== 'no')) continue;
      const trusted = decision.trusted === 'yes';
      if ('remember' in decision && decision.remember === true) this.#store.set(cwd, trusted);
      return trusted;
    }
    const saved = this.#store.get(cwd);
    if (saved !== null) return saved;
    if (this.options.defaultTrust !== 'ask') return this.options.defaultTrust === 'always';
    if (!context.hasUI) return false;
    const available = choices(cwd);
    const label = await context.ui.select(
      `Trust project folder?\n${cwd}\n\nThis allows ph to load .pi settings and resources, install missing project packages, and execute project extensions.`,
      available.map(choice => choice.label), { blockedKind: 'permission' },
    );
    const selected = available.find(choice => choice.label === label);
    if (selected?.updates.length) this.#store.setMany(selected.updates);
    return selected?.trusted ?? false;
  }
}
