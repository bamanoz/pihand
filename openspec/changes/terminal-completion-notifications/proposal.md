# Terminal completion notifications

## Why

Operators switching away from an interactive `ph` session cannot tell when it has finished without checking the terminal. OMP 19.4.11 emits a completion notification using the route supported by the terminal, multiplexer, and desktop session. Match its completion routing in pihand without replacing Pi’s UI or importing OMP’s Bun-dependent terminal driver into Node.

## What Changes

- On normal interactive completion, dispatch one `pihand: Complete` notification using the OMP 19.4.11 routes: OSC 9, basic OSC 99, or BEL; tmux/Zellij adaptation; Herdr/cmux pane notifications; and best-effort Linux desktop fallback for BEL-only terminals. Enable it by default, with `PI_NOTIFICATIONS=off|0|false` opt-out.
- Do not notify for intermediate model/tool rounds, cancellation, terminal errors, or headless modes. Leave actual banner display, focus behavior, and permissions to the terminal or OS.
- Observe dispatch and failures through existing opt-in local diagnostics; do not send conversation or project data.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `cli-delivery`: add PH-21 to the local TUI delivery contract.
- `observability`: add a notification dispatch requirement to PH-11 and its own exact evidence.

## Impact

Local TypeScript profile extension, CLI/PTY tests, usage documentation, and native evidence registry. No new npm dependencies, settings changes, release, or installation. Use only installed helpers where the selected OMP route calls for one. This is completion routing, not full OMP integration: Kitty rich capability negotiation/click-to-focus, the special Warp CLI Agent protocol, error and approval notifications, and background-only heuristics are out of scope.
