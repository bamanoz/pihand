# Runtime compatibility

## Bun-only change

The [Bun runtime change](../openspec/changes/bun-first-runtime/proposal.md) replaces the Node agent host and Bash worker with one Bun agent and in-process OMP Shell. JS/Python remain separate workers. npm remains a registry and installer; no supported Node agent variant is shipped. Windows interactive terminal launches use a restart supervisor; they need real Windows coverage before release. This is an npm-style file layout, not a compiled standalone binary. The earlier probes below are historical.

Before this change, the npm command was Node-based: [the local CLI contract](../openspec/specs/cli-delivery/spec.md) required Node 22.19+ and Bun 1.4.4+. The launcher called the Pi npm API in the main process and started Bun workers for Bash and Codemode. Pi 1.9.0 likewise publishes a Node-shebang npm CLI, but ships a distinct Bun build entry and setup for the standalone executable. Running the npm entry with Bun is not the same as building or releasing the upstream standalone package.

## Pi SDK and interactive UI

`@earendil-works/pi-coding-agent` ships both the stock `pi` CLI and the embeddable SDK. The SDK's session and runtime factories do not select a visual style for the host. The package's `InteractiveMode` composes its chat, editor, theme, and other UI behavior from `@earendil-works/pi-tui` primitives; the underlying agent loop is provided by `@earendil-works/pi-agent-core`.

Stock `main()` is not a one-line SDK invocation: it adds CLI argument and profile handling, session selection and project-trust handling, and registers built-in extensions such as MCP, tool search, and Codemode that a plain SDK session does not get automatically. It then uses `createAgentSessionRuntime` with a factory that prepares services and calls `createAgentSessionFromServices`, which delegates to `createAgentSession`. The CLI chooses `InteractiveMode`, print/JSON, or RPC on top of that shared session implementation.

Pilcrow's [working launcher](../src/startup/run.ts) constructs that same `InteractiveMode` with its [own session wiring](../src/startup/session-runtime.ts). Ordinary assistant messages, the input editor, and the theme controller remain Pi-owned. [The startup brand adapter](../src/startup/brand.ts) modifies the built-in header, and [Codemode's display](../src/codemode/display.ts) renders its own tool output. Pre-chat startup dialogs are [a separate surface](usage.md#skills-extensions-and-mcp) and may use fallback colors.

For upstream behavior comparisons, verify the package versions resolved by the executable under review. The manifest and lockfile identify the intended source build, not what an existing ignored `node_modules` contains. Do not mix installed-launcher and checkout dependency observations.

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

## Local probe: Pi 1.9.0, Bun 1.4.4, Node 26.8.1, macOS arm64

- **Pi npm CLI:** `--help` ran with both Node and Bun. A local `bun build --compile` from the installed Pi Bun entry plus its two worker entries produced a ~100 MiB binary, and `--help` ran with no Node or Bun on `PATH`. `--version` printed `0.0.0`; this was not upstream release assembly and did not verify embedded release metadata or copied runtime assets.
- **pihand on Bun with the npm-style file layout:** using the existing emitted CLI, a disposable Bun launcher and the Node test driver, 27 of 28 CLI/runtime tests passed (Node control: 28 of 28, no skips). The cases exercised a loopback provider, real PTY interaction, resume, extension reload, MCP, Bash and retained JS/Python. The help contract alone failed: Pi prints with `console.log`; unlike the Node path, Bun's `console.log` bypasses pihand's `process.stdout.write` branding hook. Redirecting just the native help through the stream in a diagnostic preload recovered the expected heading and usage. No production fix was made. A separate Bash/JS fixture smoke passed with Node absent from the target launcher's `PATH`; the test driver still used Node.
- **pihand as a standalone Bun binary:** compiling the current emitted entry produced a ~98 MiB binary; both `--version` and `--help` failed because the package version reader looked for `/package.json` after bundling. This is the first observed blocker, not evidence that fixing it makes a release work. Normal runs also invoke external `bun` and expect an on-disk worker entry under the current layout.

**Decision:** Keep the existing Node launcher and Bun workers. A Bun-only launcher or standalone distribution is not planned; reopen this only if removing Node becomes a concrete delivery requirement. If reopened, evaluate a Bun launcher retaining the existing file layout first. Fix help output without assuming a console-to-stream path; verify package installation and management (Pi defaults to calling `npm`, although its command is configurable), provider authentication, RPC, and other supported platforms separately. A single executable without an external Bun runtime requires a separate worker/asset and metadata packaging design. No release, live provider, or installation was exercised by this probe.


## PH-25 Bun compilation rehearsal: Pi 1.10.0, macOS arm64

Pi 1.10.0 publishes a distinct Bun entry and a build:binary script. Its assembly compiles the CLI and two worker entries and copies runtime assets separately. A local compile of those published entries displayed help without Node or Bun on PATH, but printed 0.0.0; it was not the full upstream release assembly.

The unmodified PH-25 source compiled to Mach-O, but Bun's built-in Undici lacked the named install export and the result could not even report its version. In a disposable build only, make that call optional, embed pihand's package identity, dispatch workers by re-executing the compiled binary, and supply the matching OMP native addon plus Pi runtime assets beside it. The resulting probe reports 0.2.0 and drives Bash and JS in a real loopback session without Node/Bun on the target PATH. Selected checks also passed for direct and nested Bash, both Codemode languages and stock JSONL continuation, rollback and transient retry, Bash MCP, and the PTY resume hint and edit notice. The worker split is retained, including the IPC route; this does not address the existing Linux Bash child abort. Help still advertises pi, and extension console.log reaches response stdout in all three noninteractive modes, including malformed RPC JSON. Native addon plus executable are about 240 MiB before the other assets. No Linux/Windows prototype run, proxy/timeout equivalence, OAuth, image handling, package management, or standalone distribution certification.

Keep this as feasibility evidence, not a change to the supported Node delivery contract. A Bun delivery change would need its own approved scope and output/network/asset parity checks. A separate in-process Bash experiment could then evaluate the lifecycle and transport tradeoff; compilation alone cannot remove the worker. Rehearsal artifact, emitted-code diff and results: CC records/pihand-local-builds/ph25-bun-probe/.


### Bun console follow-up

On the same pinned Darwin arm64 stack, the previous compile reproduced four failures: root help branding and all three selected noninteractive output checks. A disposable output adapter routed Bun's root help console frame through the existing branding writer and scoped stdout console method redirection to noninteractive execution, retaining it during handoff to Pi's native RPC host. After recompilation, 13/13 selected checks passed, including management help, both version flags, native text/JSON/RPC output including RPC replacement, Bash MCP, Bash and Codemode transcript edits with stock reopen, and the PTY edit notice. The target passed a real loopback session with no external Node or Bun on PATH. This is not a raw descriptor guard. Runtime edits remain in the prototype only; the worker layout and Linux IPC issue remain unchanged. Artifact and red/green logs: CC records/pihand-local-builds/ph25-bun-output/.
