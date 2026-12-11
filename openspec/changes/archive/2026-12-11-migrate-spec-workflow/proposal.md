# Migrate specifications to OpenSpec and Focused Spec

## Why

The root prose and flat change notes do not distinguish current requirements, working deltas, and executable evidence.

## What Changes

- Move the existing PH-01 through PH-18 contract into seven OpenSpec capability specs. Keep the old URL as a navigation page and retain the eight historical change notes.
- Bind the outcomes with matching persistent tests through Focused Spec, without claiming evidence for other clauses.
- Make proposal, approval, apply, verification and archival the normal repository workflow. No change to ph behavior, runtime dependencies, installation, or release.

## Capabilities

### New Capabilities

- `cli-delivery`: Local delivery, startup and native profile selection.
- `model-interface`: Provider prompt and tool declarations.
- `context-management`: Context editing and native compaction.
- `observability`: Request meter and local diagnostics.
- `pi-extensions`: Discovery, package management, trust and compatibility.
- `pi-skills`: Native skill loading.
- `retained-execution`: Bash, Eval and Eval presentation.

### Modified Capabilities

None. These capabilities are new to OpenSpec, not new product behavior.

## Impact

Development tooling and documentation only. Runtime source, product tests and deployed commands are outside scope.
