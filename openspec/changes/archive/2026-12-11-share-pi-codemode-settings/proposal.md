## Why

Operators who use both Pi and pihand should control tool selection and Codemode presentation with the same Pi settings, not keep a second pihand-only switch. pihand should still use its retained JavaScript/Python runtimes and shared shell.

## What Changes

- **BREAKING:** Replace the model tool name `eval` with `codemode` in fresh sessions; register the pihand tool as Pi's supported Codemode replacement. The input remains `{ language, code, title?, timeout? }`. Do not migrate or add an alias for pre-change `eval` sessions or clients.
- Use native `defaultTools`, supported native CLI selection/exclusion, and `codemode.mode` with the pihand fallback `bash` + `codemode` and Pi's default mode `on`. No new setting or flag.
- Preserve the Pi exposure and MCP lifecycle, retained runtimes and context editing, and native automatic compaction. Document what is and is not compatible with stock Pi Codemode.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `model-interface`: Tool naming, selection and provider-visible presentation (PH-04 and PH-05).
- `pi-extensions`: Direct versus nested extension/MCP visibility and hook behavior (PH-15).
- `context-management`: Context management through the renamed parent tool (PH-06–PH-08); PH-09 stays unchanged.
- `retained-execution`: New wire name and displayed Codemode row title (PH-17 and PH-18).
- `observability`: Observable effective mode and denial outcomes (PH-11).

## Impact

Changes the provider-facing tool contract, profile launcher and extension hooks, native terminal tool row label, documentation and fixture-backed tests. No dependency change, profile file rewrite, deployment, package publication, or old-session migration. New sessions saved after this change remain resumable.
