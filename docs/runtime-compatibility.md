# Runtime and source layout

[Back to the README](../README.md) · [Development](development.md) · [Historical probes](runtime-probes.md)

## Current runtime

The published npm package runs the agent on Bun 1.4.4+. Bash is in-process through OMP Shell; JavaScript and Python Codemode use separate workers. npm remains a registry and installer, not a second supported agent runtime. Python 3.9+ is needed only for Python cells. See the [CLI delivery specification](../openspec/specs/cli-delivery/spec.md) and [released platform scope](releasing.md#build-and-verify).

The [archived Bun runtime change](../openspec/changes/archive/2026-12-14-bun-first-runtime/proposal.md) describes the transition from the Node host. Earlier standalone-compilation observations live in [historical runtime probes](runtime-probes.md); they do not establish support for a standalone release.

## Pi SDK and interactive UI

`@earendil-works/pi-coding-agent` ships both the stock `pi` CLI and the embeddable SDK. The SDK's session and runtime factories do not select a visual style for the host. The package's `InteractiveMode` composes its chat, editor, theme, and other UI behavior from `@earendil-works/pi-tui` primitives; the underlying agent loop is provided by `@earendil-works/pi-agent-core`.

Stock `main()` is not a one-line SDK invocation: it adds CLI argument and profile handling, session selection and project-trust handling, and registers built-in extensions such as MCP, tool search, and Codemode that a plain SDK session does not get automatically. It then uses `createAgentSessionRuntime` with a factory that prepares services and calls `createAgentSessionFromServices`, which delegates to `createAgentSession`. The CLI chooses `InteractiveMode`, print/JSON, or RPC on top of that shared session implementation.

Pilcrow's [working launcher](../src/startup/run.ts) constructs that same `InteractiveMode` with its [own session wiring](../src/startup/session-runtime.ts). Ordinary assistant messages, the input editor, and the theme controller remain Pi-owned. [The startup brand adapter](../src/startup/brand.ts) modifies the built-in header, and [Codemode's display](../src/codemode/display.ts) renders its own tool output. Pre-chat startup dialogs are [a separate surface](usage.md#skills-extensions-and-mcp) and may use fallback colors.

For upstream behavior comparisons, verify the package versions resolved by the executable under review. The manifest and lockfile identify the intended source build, not what an existing ignored `node_modules` contains. Do not mix installed-launcher and checkout dependency observations.

### What the Pilcrow profile changes

Pilcrow uses Pi’s native settings and resource loaders, but using the same profile is not the same as honoring every setting or CLI flag. The [profile settings adapter](../src/startup/profile-settings.ts) changes effective getters in the current process without editing profile files. It supplies the `bash`/`codemode` default and excludes Pi’s built-in Codemode. The [CLI entry](../bin/pilcrow.ts) also disables prompt templates and rejects some stock switches, including `--no-extensions` and system-prompt overrides. The [extension contract](../openspec/specs/pi-extensions/spec.md) lists the limits for extensions that replace model-facing behavior.

MCP routing and `--no-mcp` are separate. The [working launcher](../src/startup/session-runtime.ts) loads Pi’s MCP extension; its default `codemode` exposure does not declare individual MCP tools to the model. Explicit `direct` and `deferred` exposure follow Pi’s rules, and a selected `tool_search` can also promote eligible `codemode` tools. Disabling host tools does not create a direct route. The [Bash bridge](../src/bash/mcp.ts) uses the same live Pi session. `--no-mcp` disables only Pi’s built-in MCP integration for the invocation, including replacement sessions; it leaves profiles, independent extensions, and standalone `pc mcp` management commands alone.

Pilcrow honors Pi’s `cacheWarming` setting (default `idle` in Pi 1.10.0). Warming can issue paid requests on eligible models; `off` does not disable normal provider prompt caching. See the effective mode in `/session`.

Pi 1.10.0 enables both automatic threshold compaction and automatic compact-and-retry after overflow by default. With `compaction.enabled: false`, Pi skips both; manual `/compact` still works with compactable history. Pilcrow supplies the working transcript and observes compaction for diagnostics, but does not override Pi’s [compaction or overflow policy](../openspec/specs/context-management/spec.md#requirement-ph-09--native-safety-net).

The working launcher assembles session selection, project trust, and built-ins on top of the SDK; this does not automatically inherit new behavior from stock `pi.main()`. For example, Pi 1.10.0’s implicit llama.cpp registration is absent in Pilcrow. Compatibility claims for a new Pi pin must distinguish the shared profile format, the effective settings and extension behavior, and the CLI paths actually exercised.

### UI customization without overriding settings

Keep user-configurable presentation (theme, keybindings, startup visibility, padding, and TUI mode) under Pi's existing settings. Use the active theme when drawing new UI rather than switching it. Settings can load a user extension, but that is distinct from a native setting for the element an extension draws.

In Pi 1.10.0, public extension hooks can add footer status or widgets, customize the streaming indicator, and supply renderers for tool output and extension-defined messages. They can also replace the whole header, footer, or input editor; prefer an additive hook when possible so native behavior and other extensions are not displaced. The stock logo has no settings field or standalone replacement hook. `setHeader` replaces the whole header including stock hints; Pilcrow's [brand adapter](../src/startup/brand.ts) instead adapts the built-in header in-process. `registerMessageRenderer` does not replace ordinary assistant bubbles; `registerMarkdownTransformer` changes what the built-in renderer receives, not the renderer itself.

### Verifying animated terminal UI

Use the emitted source launcher (`PILCROW_BIN` unset) with a PTY and a loopback provider. An Expect script must actively drain the PTY to capture intermediate draws. Wait for the operation completion signal before checking settled output; a provider response or a fixed sleep is not proof the header has finished. Independently assert visible start, movement and final colors, not a frame count per second: a loaded terminal can coalesce draws. When running this together with latency-sensitive loopback tests, `npm test -- --test-concurrency=2` caps Node test-worker contention without changing product timers.

## Source layout

Name modules for the responsibility they own, not for the dependency they use. Keep vendor names at the implementation sites and in compatibility notes where they explain behavior.

| Directory | Owns |
| --- | --- |
| [startup](../src/startup/) | Profile settings, trust, selection, and TUI/print/RPC startup. [run.ts](../src/startup/run.ts) owns the output guards and mode dispatch. [session-runtime.ts](../src/startup/session-runtime.ts) constructs both initial and replacement sessions; new CLI routes should not duplicate that path. |
| [profile](../src/profile/) | The built-in Pi extension: instructions, tool policy, and session lifecycle wiring. |
| [bash](../src/bash/) | The model Bash tool, retained in-process shell, and invocation-scoped MCP bridge. Per-call overlays belong in the adapter; Pi still owns user Bash. |
| [codemode](../src/codemode/) | The Eval tool, rendering, worker lifecycle, IPC protocol, and JS/Python runners. Its workers are not involved in Bash execution. |
| [transcript](../src/transcript/) | The context meter, editable transcript, native session revision, validation, and cleanup. |

[The launcher](../bin/pilcrow.ts) routes the fast paths, native Pi commands, and working sessions. Only cross-cutting modules ([diagnostics](../src/diagnostics.ts), [execution failures](../src/execution-failure.ts), and [IPC environment](../src/ipc-environment.ts)) live directly under `src/`.
