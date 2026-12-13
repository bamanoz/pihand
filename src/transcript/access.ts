import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

// Model worker integration depends only on invocation access, never on a
// session manager, a native branch, or edit acceptance policy.
export interface TranscriptAccess {
  install(pi: ExtensionAPI): void;
  takeRequestNotice(): string | undefined;
  path(id: string, route: 'bash' | 'codemode', signal?: AbortSignal): Promise<string | undefined>;
}
