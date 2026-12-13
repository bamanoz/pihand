<p align="center">
  <img src="./assets/pihand.svg" alt="pihand — gold p and h in a white pixel wordmark" width="960">
</p>

# pihand

**Pi in your terminal, with a minimal toolset for the model.**

pihand (`ph`) is a profile for [Pi](https://pi.dev/) that keeps Pi's terminal UI, model setup, sessions, skills, and extensions. By default the model gets `bash` and `codemode`; it can discover and call permitted extension and MCP tools from inside Codemode.

[Quickstart](#quickstart) · [What changes from Pi](#what-changes-from-pi) · [Usage guide](docs/usage.md) · [Development](#development)

## Quickstart

**You need:** Bun 1.4.4+ on `PATH`. Node is not an agent runtime. Python 3.9+ is optional for Python cells. You don't need a separate Pi or OMP install.

**0.3.0 release targets:** macOS arm64 and Linux arm64. Windows, including `/restart`, and x64 are not qualified for this release.

Install [`pihand` from npm](https://www.npmjs.com/package/pihand) to get the `ph` command. Keep optional dependencies enabled so npm can select the native Bash addon.

```sh
bun install --global pihand
# Or: npm install --global --include=optional pihand
ph --version
```

Run the same install command to upgrade. Use `ph --help` to see the available options. Then run `ph` in the project directory. If you already use Pi, `ph` uses the same default profile at `~/.pi/agent/`. Otherwise, use `/login` and `/model` inside the TUI to get started. Pass `--agent-dir <path>` to keep a separate profile.

```sh
ph                                       # Open the TUI
ph -p 'Explain how this project starts'  # Run one prompt and exit
ph --resume                              # Pick a saved session
```

## What changes from Pi

| Feature | What you get |
| --- | --- |
| **Native Pi tool settings** | Bash and pihand Codemode are selected by default. Pi's `defaultTools` changes selection; `codemode.mode: "only"` moves script-callable tools behind Codemode. `api()` discovers tools on demand. |
| **A shared shell** | Direct Bash calls and `sh()` inside Codemode share variables, functions, and aliases during a live session. JavaScript and Python keep their own bindings. |
| **Visible Codemode activity** | One terminal row shows syntax-highlighted source, nested call status, output, and time. Press `Ctrl+O` to expand it. |
| **Model-managed context** | Model Bash, JavaScript and Python can edit the working conversation as a JSON file. The edited branch resumes in stock Pi from the same session file. Original history remains, and Pi’s automatic compaction stays on. |

The Bash and Eval runtimes come from [Oh My Pi](https://github.com/can1357/oh-my-pi). See the [usage guide](docs/usage.md) for tool access, profile isolation, and what survives a session reopen.

> **Not a sandbox.** Bash, Codemode, and extensions run with your local permissions. Only run pihand in workspaces you trust and enable extensions and MCP servers you trust.

## Development

To install from a source checkout instead, run `bun install --frozen-lockfile`, then `bun run build` and `bun pm pack --ignore-scripts`, then install the printed tarball with `bun install --global ./<tarball>`. Development tests use Node as a test driver, not to host the agent.

```sh
bun run test                # Build and run the test suite
bun run spec:validate   # Validate OpenSpec and resolve Focused Spec bindings
bun run spec:verify     # Build and run the bound evidence
```

See the [current specifications](openspec/specs/) and the [OpenSpec + Focused Spec workflow](openspec/README.md).

For local tarballs and public npm releases, see [Releasing](docs/releasing.md) in the source checkout.

## License

[MIT](LICENSE).
