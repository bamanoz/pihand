## Why

Freehand lets the model rewrite its working conversation as a file, not just prune tool results. The operator explicitly asked for that freedom in pihand, including from both Codemode languages. The earlier selective CLI `export`/`apply` proposal does not satisfy this goal and is superseded.

## What Changes

- Give model Bash and Codemode JS/Python a writable JSON transcript of the active conversation through the same file interface. The model can rewrite, remove, reorder and insert messages, or replace the entire editable prefix with its own summary. Adopt file changes automatically; do not require a separate apply command.
- The file edits the model-visible conversation, not Pi's original session history, system instructions, tool declarations or runtime state. Preserve the current assistant response and its entire tool-result batch as the tail. Validate structural constraints, preserve revisions across reopen and branch navigation, and recover the last accepted projection from malformed or rejected edits.
- Keep exactly the stock Pi profile/config conventions and session JSONL format, with no required pihand-specific persistent file, field, or entry semantics. A matching unmodified `pi` must continue the same accepted branch, with its edited conversation, directly from that file without an extension or a conversion.
- Make the accepted pihand projection the source of truth for subsequent requests, compaction, accounting and recovery. Compose the unmodified Pi SDK; do not rewrite provider payloads. Retire the redundant Codemode `context_memory` callable (`list`, `replace`, `checkpoint`) when the file interface ships. Preserve targeted replacement and model-authored summarization through file edits, keep existing saved Pi records readable, and leave the native compaction policy enabled. Any change to the owner of the safeguards, including PH-09, requires a spec delta and approval before implementation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `context-management`: add PH-25 for whole-transcript editing; revise PH-06 through PH-08 to use the file instead of the legacy callable. Preserve PH-09.
- `cli-delivery`: document the approved PH-02 exception for Pi’s built-in llama.cpp integration when it is unavailable through the public SDK; keep native session UI and explicit provider configuration, allow fallback colors for the two pre-chat dialogs, and preserve clean text/JSON/RPC output across the launcher cutover.
- `model-interface`: revise PH-04 and PH-05 to advertise the available file routes in the system prompt and remove `context_memory` from discovery and dispatch. Preserve PH-23 and the existing provider tool loadout.

## Impact

The native JSONL representation and the public AgentSession boundary have been exercised in disposable probes. Upstream Pi changes are out of scope, including a new hook or an upstream PR. The proposed integration moves session startup into `ph` using the existing public Pi SDK and keeps native mode hosts and management commands. Verify native startup, selection and trust parity before applying this revised integration scope. The local build routes working modes through the SDK-backed host. The released installation remains unchanged. See `design.md`, `tasks.md`, and `verification.md` for the distinction between local build evidence and remaining compatibility gates.
