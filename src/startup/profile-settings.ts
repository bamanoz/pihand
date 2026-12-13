import type { SettingsManager as PiSettingsManager } from '@earendil-works/pi-coding-agent';

export function installProfileSettings(SettingsManager: typeof PiSettingsManager): void {
  // Pi's CLI does not expose a settings overlay in MainOptions. Apply the profile at
  // the effective getters, including after trust resolution, reload and session switches.
  // This affects only this process and never rewrites user or project settings.
  const getProjectSettings = SettingsManager.prototype.getProjectSettings;
  const getDefaultTools = SettingsManager.prototype.getDefaultTools;
  const pilcrowDefaultTools = ['bash', 'codemode'];
  Object.assign(SettingsManager.prototype, {
    getDefaultTools(this: PiSettingsManager) {
      const entries = this.getSettings().defaultTools;
      if (entries === undefined) return [...pilcrowDefaultTools];
      // Pi resolves a modifier-only list against its stock tools. Substitute just
      // that base; plain lists (including []) still go through Pi's own resolver.
      if (!Array.isArray(entries) || entries.length === 0 || !entries.every(entry =>
        typeof entry === 'string' && (entry[0] === '+' || entry[0] === '-'))) {
        return getDefaultTools.call(this);
      }
      const profile = this.getGlobalSettings().defaultTools;
      const selected = new Set(Array.isArray(profile) && profile.length === 0 ? [] : pilcrowDefaultTools);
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
}
