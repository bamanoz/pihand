## Why

Pilcrow's current documentation uses the `pc` identity, but the previous brand survives in runtime aliases, structured output, recovery paths, and compatibility-specific test scaffolding. Retire that compatibility without breaking native Pi profile or session portability.

## What Changes

- **BREAKING:** Stop reading the former diagnostics opt-in variable and injecting the former Bash context path variable. Users and scripts must use `PILCROW_DIAGNOSTICS` and `PILCROW_CONTEXT_FILE`.
- **BREAKING:** Emit only Pilcrow-branded run and metric identifiers in local diagnostics and release stage records. Structured consumers must update exact selectors.
- **BREAKING:** Create and recover only Pilcrow-branded temporary transcript artifacts. Upgraded versions leave older artifacts untouched; no broad deletion or migration scan is added.
- Preserve native Pi profile selection and continuation of existing Pi JSONL sessions. Replace obsolete launcher-specific test scaffolding with a native-session regression; keep archived OpenSpec changes and Git history.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `observability`: canonical diagnostics opt-in and identifiers.
- `context-management`: canonical invocation-local context variable and recovery namespace.
- `cli-delivery`: native profile/session continuation and release stage metric identifiers.

## Impact

`bin/pilcrow.ts`, retained Bash, runtime and release diagnostics, transcript ownership and cleanup, native developer/usage documentation, tests, and exact Focused Spec bindings. No new dependencies, no profile or session edits, no release or deployment.
