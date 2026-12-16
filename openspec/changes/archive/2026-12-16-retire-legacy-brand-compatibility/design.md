## Context

The active compatibility spans the CLI bootstrap, Bash shim, stderr diagnostics, and private transcript directories. The native session is Pi-owned JSONL and has no former-launcher data conversion. The working `transcript-missing-tool-result-diagnostic` change modifies PH-25 too; its new outcome must survive either archive order.

## Decisions

- Strip the canonical context variable from ambient environment at CLI startup and in retained-shell setup, then inject it only for an eligible direct or nested invocation. Remove special handling for the old variable; if the operator defines it independently it is ordinary ambient data, never a Pilcrow context alias. Do not clear any other user variable or expand shell authority.
- Read only the canonical diagnostics setting. Replace the run operation and both general metric identifiers, plus the two release stage metric identifiers; do not emit dual records. Keep correlation, privacy, and stdout unchanged.
- Change both recovery directory prefixes and the ownership marker together. Preserve current validation and deletion protections. The new implementation skips old artifacts; do not scan unrelated namespaces, add fallback cleanup, rename persisted artifacts, or remove any actual user data as part of this source change.
- Preserve the native profile precedence and JSONL continuation. Keep the existing synthetic native JSONL bytes but rename the fixture to `test/fixtures/native-pi-session.jsonl`. Drop the optional old binary/generation branch and test the same persisted bytes deterministically.
- Archives stay immutable. Editorial changes outside the compatibility delta can proceed independently; test selectors, emitted strings, and recovery behavior change only after approval.

## Risks and migration

Scripts must switch to `PILCROW_CONTEXT_FILE` and operators to `PILCROW_DIAGNOSTICS`. Structured consumers must switch exact `operation` and metric labels. Unreaped private artifacts from older crashes will remain after upgrade; no automatic deletion is promised for that namespace. Existing Pi profiles and canonical sessions require no migration. Rollback uses the prior executable and reverses the naming expectations; neither version is expected to reap the other's private artifacts.

## Parallel change

Before applying or archiving, reconcile against the current PH-25 block and `openspec/changes/transcript-missing-tool-result-diagnostic/specs/context-management/spec.md`. After both changes, the current spec must retain the missing-tool-result rejection scenario as well as this change's canonical context and cleanup behaviors. Keep all existing scope-specific evidence. If the diagnostic change is still active, update its duplicated PH-25 wording/evidence with the same scope-local selector only during approved apply; do not edit the parallel change merely to make planning pass.
