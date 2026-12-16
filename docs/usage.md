# Using Pilcrow

[Back to the README](../README.md) · [Docker guide](docker.md) · [Pi documentation](https://github.com/earendil-works/pi/tree/v1.10.0/packages/coding-agent/docs)

## Install or upgrade

Install or upgrade [`Pilcrow` from npm](https://www.npmjs.com/package/@bamanoz/pilcrow) using npm or Bun. Either way, running `pc` requires **Bun 1.4.4+** installed separately and on your `PATH`. This applies on macOS, Linux, and Windows; the npm package does not bundle the Bun executable.

```sh
npm install --global --include=optional @bamanoz/pilcrow
# Or: bun install --global @bamanoz/pilcrow
pc --version
```

See the [README quickstart](../README.md#quickstart) for first launch.

### Standalone downloads

Use [GitHub Releases](https://github.com/bamanoz/pilcrow/releases) if you do not want to install Bun. Choose the archive for macOS arm64, Linux arm64 (glibc), or Windows x64. Compare its SHA-256 with the corresponding line in `SHA256SUMS` (`shasum -a 256 <archive>`, or `Get-FileHash <archive> -Algorithm SHA256` in PowerShell). Extract the entire archive and run `./pc --version` or `.\pc.exe --version` from the extracted directory. Do not copy the executable away from its sidecar assets. The standalone command uses the same Pi profile and sessions as the npm command. Python 3.9+ remains optional and is needed only for Python cells.

Jump to [profiles and sessions](#profiles-and-sessions), [Bash and Codemode](#bash-and-codemode), [skills, extensions, and MCP](#skills-extensions-and-mcp), or [context and diagnostics](#context-and-diagnostics).

## Profiles and sessions

`pc` reads the same Pi profile as `pi`: `--agent-dir` overrides `PI_CODING_AGENT_DIR`, which overrides `~/.pi/agent/`. The selected profile supplies provider credentials, settings, extensions, MCP servers, trust decisions, and default session storage. Use `/login` and `/model` or configure a provider in the profile's `models.json`. Selecting a profile never copies or merges its state.

| Command | Use it to |
| --- | --- |
| `pc --continue` | Continue the latest session for the current directory. |
| `pc --resume` | Pick a saved session. |
| `pc --session <path-or-id>` | Open a specific session. |
| `pc --agent-dir <path>` | Use a separate Pi profile. |
| `pc --no-context-files` | Leave out Pi-discovered `AGENTS.md` and `CLAUDE.md`. |

Pi's session-directory overrides still apply. Pi can read the project's `sessionDir` setting before trust is resolved; this does not authorize project code. Shell variables and language bindings are live process state, not session history. Reopening a session created with `codemode` retains its conversation, committed context edits, and tool display details, not the workers. Start a new session rather than reopening a pre-change `eval` session; there is no migration or alias.

Windows is not qualified for the current 0.5.0 release; see [release scope](releasing.md#build-and-verify). The experimental Windows interactive terminal path runs under a restart supervisor. In a saved idle session, `/restart` reopens the same native Pi session after the old agent stops. It does not replay the initial prompt or restore live shell/kernel state. Print, JSON, RPC, and non-Windows runs are not supervised.

## Bash and Codemode

In the bundled Pilcrow themes, model Bash shows `user@host:cwd$`, with the full working directory (`~` for home) and a decorative `$` for every account on a black or white terminal surface. Codemode shows read-only, numbered source. Output or errors appear without labels just below its contrasting status line, on the same background as the source. A block caret marks incoming command or source text only while arguments stream. Both tools put timing and the outcome after the output; Bash also shows a configured timeout. Use the usual **Ctrl+O** expansion for more output or source. Codemode keeps nested call details in the session; their separate activity view appears in native themes, not in the bundled pane.

By default the model sees `bash` and `codemode`. These are model tools, not shell subcommands. The Codemode parameters are `{ language, code, title?, timeout? }` with `language` set to `js` or `py`. Pilcrow replaces Pi's stock QuickJS tool; it shares Pi's activation and presentation settings, not its script format, globals, or sandbox. `codemode.inlineBudget` is not used by Pilcrow.

Set `codemode.mode` in the selected Pi profile's `settings.json` (normally `~/.pi/agent/settings.json`) or a trusted project's `.pi/settings.json`:

```json
{
  "codemode": { "mode": "only" }
}
```

`on` (the default) keeps active direct tools visible. `only` hides active tools that Codemode can call; with the default selection the model sees only `codemode`, and `sh()` still uses the same Bash. Model-only tools are not moved into Codemode. Use `/reload` in the TUI to reload the setting.

`defaultTools` selects which tools start active. Plain lists replace the selection (for example `["bash"]`); a list of `+name` / `-name` entries modifies the inherited selection. `pc` uses `bash` and `codemode` as its fallback. `--tools` and `--exclude-tools` use Pi's native CLI precedence. To hard-disable Codemode for one launch, use `pc --exclude-tools codemode`. To keep it off in a profile, explicitly drop it from the selection (for example `"defaultTools": ["-codemode"]`) and set `"autoEnableCodemode": false` beside `mcpServers` in `mcp.json`. The latter alone does not turn off a manually selected or default-active Codemode. Changes to the startup selection are clearest in a fresh session; Pi `/reload` does not deactivate tools merely removed from defaults. Pi’s compaction settings apply independently of the tool selection.

| Surface | State and behavior |
| --- | --- |
| `bash` | Functions, aliases, variables, and shell options persist across calls. Each command starts in the session working directory, so `cd` lasts only for that command. Nonzero exit reports status; timeout or cancellation resets the shell. |
| JavaScript cell | Retains bindings across cells. Supports top-level `await`. Use `await sh(command)` to use the same Bash shell as direct `bash` calls. |
| Python cell | Retains separate bindings, supports top-level `await`, and displays printed text and the final expression. Use synchronous `sh(command)` for the shared Bash shell. Requires Python 3.9+ discoverable by OMP on the system or in a virtual environment. Pilcrow does not provision it. |

Both Codemode languages can use `await api()` to list callable tools, `await api(name)` to inspect a schema, and `await tool.name(args)` to call a tool. Pi still validates nested calls and applies its normal hooks and access checks. Timeout or cancellation resets the affected language runtime, not the other language or an idle Bash shell. If an active Bash call was also cancelled, the shell resets too.

For example, a JavaScript cell can inspect its callable tools and use the shared shell in one step:

```js
print(await api());
print(await sh("pwd"));
```

The existing Eval renderer shows `codemode · JavaScript` or `codemode · Python`, with language, title, source, nested calls and statuses, output, and elapsed time. Press `Ctrl+O` with Pi's default bindings to expand the preview. The row does not duplicate nested arguments or results; text printed by the cell is still visible.

## Skills, extensions, and MCP

- **Skills:** Pi loads profile skills from `<agent-dir>/skills/` and `~/.agents/skills/`. In trusted projects it also searches the working directory's `.pi/skills/` and `.agents/skills/` up to the Git root (filesystem root outside Git). Settings, packages, `--skill <path>`, and `--no-skills` are native Pi controls. Eligible skills expose names, descriptions, and paths to the model, not bodies until requested. Use `/skill:<name>` to invoke a loaded skill explicitly.
- **Extensions:** Put personal extensions in `<agent-dir>/extensions/` and project extensions in `.pi/extensions/`, or register them in Pi's `settings.json`. Use `pc -e ./extension.ts` for one run and `/reload` to reload. Use `pc install <source>` for local, npm, or Git Pi packages; `--local` registers the package in the project. Manage packages with `pc list`, `pc config`, `pc remove <source>`, and `pc update --extensions`. To update `pc` itself and its bundled runtimes, [upgrade Pilcrow from npm](#install-or-upgrade).
- **MCP:** Register stdio with `pc mcp add <name> -- <command> [args...]` or Streamable HTTP with `pc mcp add <name> --url <url>`. Both write to `<agent-dir>/mcp.json` by default; `--local` writes `.pi/mcp.json`, which Pi reads in trusted projects. You can also edit `mcpServers` directly. Check connections with `pc mcp list` or `/mcp`. By default, Pi gives MCP tools `codemode` exposure rather than declaring them directly. Explicit `direct` and `deferred` exposure follow Pi’s rules; native `tool_search`, when selected, can also promote eligible `codemode` tools. Turning off Bash and Codemode does not make MCP tools direct. Run `pc --no-mcp` to disable the built-in servers and their routes for the entire invocation without changing config, independent extensions, or `pc mcp` management commands. Permitted MCP tools are callable inside Codemode, including their result envelope (`result.structuredContent`). In `on`, MCP exposure controls direct declarations; `only` hides direct tools callable from cells.

### Call MCP tools from Bash

Inside an active Bash tool call, including Codemode’s `sh()`, use:

```bash
pc mcp tools docs                         # List permitted tools and short descriptions
pc mcp tools docs search                  # Read one input schema
pc mcp call docs search '{"query":"setup"}' # Dispatch on Pi’s live connection
```

No launch flag or Codemode activation is required. The model gets a short list of eligible server names once Pi discovers their tools. Each command writes one JSON value on success. A call preserves Pi’s MCP result envelope (including `structuredContent`, when present); an MCP error result is still JSON, with a nonzero exit status. Invalid, denied, expired or oversized requests fail without retrying. These two commands cannot be used from a separate terminal or Pi’s `!` shell; `pc mcp --help` also lists the management commands that work outside Bash. CLI calls do not bypass Pi’s validation or nested tool hooks.

Pi's native project trust governs project extensions, packages, and MCP. Use `/trust` for saved trust decisions or `--approve` / `--no-approve` for a single run. MCP calls do not prompt for approval by default: you can disable a server with `enabled: false`, configure visibility with `exposure: "hidden"` and `toolExposure`, or use a Pi `tool_call` hook to block or confirm specific nested calls. None of these settings restrict direct filesystem or network access from Bash or Codemode.

Extensions that require direct provider tool declarations, replace the system prompt or provider payload, or override Pilcrow's tools or compaction may not be compatible. Automatic prompt-template loading is disabled; Pi's context-file and skill discovery remain available.

In print, JSON, and RPC modes, ordinary extension logs and writes to the JavaScript stdout stream go to stderr. Stdout carries the answer or the machine-readable output, including during plugin startup. This does not isolate extensions or redirect writes directly to the operating system's file descriptor.

In the interactive chat, an unconfigured profile follows terminal appearance with the bundled `pilcrow-light/pilcrow-dark` pair. This default does not write a theme setting. The bundled themes use the Polished Gold startup mark, working indicator, editor border, bold Markdown accents, and bold orange default tool names. Other themes retain the native Pi header and working indicator. Use `/settings` → **Theme** to save a choice, or `--use-theme system` to opt out for one run and use Pi’s system theme. Both bundled variants can also be selected individually. Explicit CLI and saved themes keep their normal precedence; `--no-themes` disables the bundled default and discovery. Package themes still work in the running chat. On Pi 1.10.0, the session picker and project trust prompt shown before the chat may use fallback colors. This does not change the saved theme, the selected session, or project trust.

## Compaction and cache warming

Pi 1.10.0 turns on both automatic compaction near the context limit and automatic compact-and-retry after a context overflow. Set `"compaction": { "enabled": false }` in the Pi profile to disable both. Manual `/compact` is still available when there is compactable history. Pilcrow does not set its own threshold or overflow retry policy.

Pi’s `cacheWarming` defaults to `idle`; use `"cacheWarming": "off"` to suppress warming requests. Warming may incur charges on eligible models. Normal provider prompt caching is independent. `/session` shows the effective warming mode.

## Context and diagnostics

The model can rewrite the dialogue, including reordering messages, replacing one result, or substituting a summary. Read and write the invocation-local JSON file through `$PILCROW_CONTEXT_FILE` in model Bash or `await context_path()` in Codemode JavaScript and Python. An allowed nested `sh()` shares its cell’s file. Edit the `messages` array, leave `version` and `revision` alone, and preserve the task and constraints. The file is not available in the user’s `!` shell. The former `context_memory` tool is no longer provided.

The next ordinary request automatically tries a valid edit from a successful call, preserving the current tool batch. Invalid edits are not adopted. If multiple successful calls edit the transcript in one tool batch, none of those edits is accepted. Recognized provider history rejection restores the previous prefix and retries once without executing tools again. In either case, Pilcrow adds a one-time notice beside the context meter in the next model request; the notice is not saved to the session. The context meter and native Pi compaction use the working transcript.

Once an edit is accepted, the interactive chat shows `Context edited.` without changing the messages already on screen. Reopen or navigate the session to see the revised conversation. The notice is not saved or sent to the model.

After an abrupt exit, the next working launch removes marked Pilcrow drafts and staging files when it can confirm their owner is gone on the same boot. It leaves files from older versions that used different recovery names untouched. On macOS and Linux, live or reused PIDs and unmarked, linked, or ambiguous files are left untouched. If ownership cannot be checked (including on other platforms), automatic recovery skips those files.

After `pc` exits, open the same native JSONL with stock Pi 1.10.0 and the same profile. No extension, converter, or sidecar is needed. The edited branch is the default; original entries remain available in the session tree. Use one writer at a time; the atomic file replacement is not a lock or a power-loss guarantee. Shell and Codemode keep local process authority, and transcript validation is not a sandbox.

The SDK-backed working-session launcher does not implicitly load Pi’s built-in llama.cpp provider or `/llama` on Pi 1.10.0. Explicit providers and extensions continue to work; standalone Pi and existing profile data are unchanged.

Set `PILCROW_DIAGNOSTICS=1` for structured diagnostic events on stderr. The session operation is `pilcrow.run`; the count and duration metric names are `pilcrow_operations_total` and `pilcrow_operation_duration_ms`. `extension.profile_check` records the effective `codemode_mode`, `codemode_active`, and `bash_direct`; `eval.run` records cell outcomes and timing, and `mcp.bash.dispatch` records Bash MCP call outcomes and timing without server names or payloads. In the interactive TUI, `tool.presentation` records the first renderer selection for each model Bash or Codemode row (bundled, native, or fallback) without including its contents. Pilcrow does not export telemetry. This does not change what you choose to send to a configured model provider.
