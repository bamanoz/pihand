import type { AgentSession, ExtensionAPI } from '@earendil-works/pi-coding-agent';
import type { TranscriptAccess } from './access.js';
import type { Diagnostics, Finish } from '../diagnostics.js';
import { TranscriptSession } from './session.js';
import { materializeTranscript, TranscriptSnapshot, type TranscriptFile, type TranscriptRevision } from './snapshot.js';

type Lease = { file: TranscriptFile; finish: Finish; nestedFailed: boolean };
type Candidate = { revision: TranscriptRevision; finish: Finish };
type Request = { anchor: string; snapshot: TranscriptSnapshot };
const conflictNotice = '[pilcrow transcript] Conflicting edits in one tool batch; no edit was accepted. If you retry, use one editing invocation.';
const rollbackNotice = '[pilcrow transcript] The provider rejected the edited history. The last accepted context was restored.';

// One coordinator per native session. No worker or extension owns the branch.
export class TranscriptCoordinator implements TranscriptAccess {
  #request?: Request;
  #trialOutcome?: Finish;
  #retry = false;
  #requestNotice?: string;
  #retried = false;
  #status?: number;
  #refreshContext?: () => void;
  #notifyAccepted?: () => void;
  #roots = new Map<string, 'bash' | 'codemode'>();
  #parents = new Map<string, string>();
  #files = new Map<string, Lease>();
  #candidates = new Map<string, Candidate>();

  constructor(readonly session: TranscriptSession, private readonly diagnostics: Diagnostics, private readonly interactive = false) {}

  takeRequestNotice(): string | undefined {
    const notice = this.#requestNotice;
    this.#requestNotice = undefined;
    return notice;
  }

  async path(id: string, route: 'bash' | 'codemode', signal?: AbortSignal): Promise<string | undefined> {
    if (signal?.aborted) return;
    const parent = this.#parents.get(id);
    if (parent) return this.#files.get(parent)?.file.path;
    if (this.#roots.get(id) !== route || !this.#request) return;
    if (this.#files.has(id)) return this.#files.get(id)?.file.path;
    const finish = this.diagnostics.start('context.edit');
    try {
      const file = await materializeTranscript(this.#request.snapshot);
      if (signal?.aborted || this.#roots.get(id) !== route) {
        await file.close();
        finish('aborted', 'parent_failed');
        return;
      }
      this.#files.set(id, { file, finish, nestedFailed: false });
      return file.path;
    } catch { finish('denied', 'invalid_manifest'); }
  }

  install(pi: ExtensionAPI): void {
    if (this.interactive) pi.on('session_start', (_event, ctx) => {
      this.#notifyAccepted = ctx.hasUI ? () => ctx.ui.notify('Context edited.', 'info') : undefined;
    });
    pi.on('tool_call', ({ toolCallId, toolName, parentToolCallId }) => {
      if (toolName !== 'bash' && toolName !== 'codemode') return;
      if (!parentToolCallId) this.#roots.set(toolCallId, toolName);
      else if (toolName === 'bash' && this.#roots.get(parentToolCallId) === 'codemode') this.#parents.set(toolCallId, parentToolCallId);
    });
    pi.on('tool_result', async ({ parentToolCallId, toolCallId, isError, content }, ctx) => {
      if (parentToolCallId) {
        if (this.#parents.delete(toolCallId) && isError) {
          const lease = this.#files.get(parentToolCallId);
          if (lease) lease.nestedFailed = true;
        }
        return;
      }
      this.#roots.delete(toolCallId);
      const lease = this.#files.get(toolCallId);
      if (!lease) return;
      this.#files.delete(toolCallId);
      try {
        if (ctx.signal?.aborted || isError || lease.nestedFailed) {
          lease.finish(ctx.signal?.aborted ? 'aborted' : 'denied', 'parent_failed');
        } else {
          const revision = await lease.file.read();
          if (revision) this.#candidates.set(toolCallId, { revision, finish: lease.finish });
        }
      } catch {
        lease.finish('denied', 'invalid_manifest');
        return { content: [...content, { type: 'text', text: 'Invalid, stale, or oversized transcript edit. The previous context is unchanged.' }], isError: true };
      }
      finally { await lease.file.close().catch(() => undefined); }
    });
    pi.on('after_provider_response', ({ status }) => { this.#status = status; });
    pi.on('agent_before_settle', () => {
      if (!this.#retry) return;
      this.#retry = false;
      return { continue: true };
    });
    pi.on('agent_settled', async () => {
      this.#retried = false;
      this.#retry = false;
      if (this.session.pending) {
        this.session.rollback();
        this.#refreshContext?.();
      }
      this.#trialOutcome?.('error', 'provider_error');
      this.#trialOutcome = undefined;
      await this.#discard();
    });
    pi.on('session_shutdown', () => { this.#notifyAccepted = undefined; return this.#discard(); });
  }

  attach(host: AgentSession): void {
    const { agent } = host;
    this.#refreshContext = () => host.refreshContext();
    const restore = () => { this.session.rollback(); host.refreshContext(); };
    const publish = () => {
      try { this.session.accept(); host.refreshContext(); this.#trialOutcome?.('success'); }
      catch {
        restore();
        this.#trialOutcome?.('denied', 'invalid_boundary');
        agent.abort();
        return;
      } finally { this.#trialOutcome = undefined; }
      // A rendering problem must not undo an already accepted revision.
      try { this.#notifyAccepted?.(); } catch { /* Best effort in the native UI. */ }
    };
    const prepareRequest = agent.prepareRequest;
    agent.prepareRequest = async (request, signal) => {
      const result = await prepareRequest?.(request, signal);
      const { messages } = result?.context ?? request.context;
      const model = result?.model ?? request.model;
      const anchor = this.session.manager.getLeafId();
      this.#status = undefined;
      this.#request = undefined;
      if (anchor && !signal?.aborted) {
        try { this.#request = { anchor, snapshot: new TranscriptSnapshot(messages, { api: model.api, provider: model.provider, model: model.id }) }; }
        catch { /* A missing or oversized snapshot cannot change execution. */ }
      }
      return result ?? undefined;
    };
    const prepareNext = agent.prepareNextTurnWithContext;
    agent.prepareNextTurnWithContext = async (turn, signal) => {
      await this.#stage(turn.toolResults, signal);
      return await prepareNext?.(turn, signal);
    };
    const finishTurn = agent.finishTurn;
    agent.finishTurn = async (turn, signal) => {
      const decision = await finishTurn?.(turn, signal);
      const message = turn.message;
      if (this.session.pending && (signal?.aborted || message.stopReason === 'aborted' ||
          message.stopReason === 'error' && rejectedHistory(this.#status, message.errorMessage))) {
        const aborted = signal?.aborted || message.stopReason === 'aborted';
        this.session.rollback();
        host.refreshContext();
        this.#trialOutcome?.(aborted ? 'aborted' : 'error', aborted ? 'parent_failed' : 'provider_error');
        this.#trialOutcome = undefined;
        if (!aborted && !this.#retried) {
          this.#retry = this.#retried = true;
          this.#requestNotice = rollbackNotice;
        }
      }
      if (this.session.pending && !signal?.aborted && message.stopReason !== 'error' && message.stopReason !== 'aborted') publish();
      if (decision?.action === 'end' || signal?.aborted || message.stopReason === 'aborted') await this.#discard();
      return decision ?? undefined;
    };
    // Check already-detectable divergence before dispatching tools. Actual
    // publication waits for finishTurn so stock reopen cannot see a half batch.
    agent.subscribe(event => {
      if (event.type !== 'message_end' || event.message.role !== 'assistant' || !this.session.pending ||
          !event.message.content.some(block => block.type === 'toolCall')) return;
      try { this.session.assertCurrent(); }
      catch {
        restore();
        this.#trialOutcome?.('denied', 'invalid_boundary');
        this.#trialOutcome = undefined;
        agent.abort();
      }
    });
  }

  async #stage(results: readonly { toolCallId: string; isError: boolean }[], signal?: AbortSignal): Promise<void> {
    const request = this.#request;
    const edits: Candidate[] = [];
    for (const [id, edit] of this.#candidates) {
      if (results.find(result => result.toolCallId === id)?.isError === false) edits.push(edit);
      else edit.finish('denied', 'parent_failed');
    }
    this.#candidates.clear();
    if (!request || edits.length !== 1 || signal?.aborted) {
      if (request && edits.length > 1 && !signal?.aborted) this.#requestNotice = conflictNotice;
      for (const edit of edits) edit.finish(signal?.aborted ? 'aborted' : 'denied', signal?.aborted ? 'parent_failed' : 'mutation_limit');
      return;
    }
    const [edit] = edits;
    try { this.session.begin(request.anchor, edit.revision); this.#trialOutcome = edit.finish; }
    catch { edit.finish('denied', 'invalid_boundary'); }
  }

  async #discard(): Promise<void> {
    this.#requestNotice = undefined;
    const files = [...this.#files.values()];
    for (const edit of this.#candidates.values()) edit.finish('aborted', 'shutdown');
    this.#candidates.clear();
    this.#files.clear(); this.#roots.clear(); this.#parents.clear(); this.#request = undefined;
    await Promise.all(files.map(async ({ file, finish }) => { finish('aborted', 'shutdown'); await file.close().catch(() => undefined); }));
  }
}

// Do not treat auth, quota, overflow, transport, or an arbitrary 400 as history rejection.
function rejectedHistory(status: number | undefined, error: string | undefined): boolean {
  return (status === 400 || status === 422) && !!error &&
    /(?:invalid_(?:message|history|tool_call)|(?:messages|conversation history)[.\[\s].*(?:invalid|schema|pair|must)|tool (?:call|result).*(?:unmatched|missing|must follow))/i.test(error) &&
    !/context_length_exceeded|context window|maximum context length/i.test(error);
}
