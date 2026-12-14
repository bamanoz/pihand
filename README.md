<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/pilcrow-icon-dark.svg">
    <img src="./assets/pilcrow-icon.svg" width="80" height="80" alt="">
  </picture>
</p>

<h1 align="center">Pilcrow</h1>

<p align="center"><strong>Same Pi. Editable conversations.</strong></p>

<p align="center">
  <a href="#quickstart">Quickstart</a> ·
  <a href="#what-changes-from-pi">What changes</a> ·
  <a href="docs/usage.md">Usage guide</a>
</p>

Pilcrow is a profile for [Pi](https://pi.dev/). It keeps Pi’s terminal UI, model setup, sessions, skills, and extensions. The model starts with two tools: Bash and Codemode.

## Quickstart

Pilcrow requires **Bun 1.4.4+** on your `PATH` to run, even if you install it with npm. Choose one command to install or upgrade [`@bamanoz/pilcrow`](https://www.npmjs.com/package/@bamanoz/pilcrow):

**npm**

```sh
npm install --global --include=optional @bamanoz/pilcrow
```

**Bun**

```sh
bun install --global @bamanoz/pilcrow
```

Then start Pilcrow in your project:

```sh
pc
```

Already using Pi? Pilcrow uses the same profile at `~/.pi/agent/`. Otherwise, use `/login` and `/model` in the terminal UI. Use `--agent-dir <path>` for a separate profile.

<details>
<summary>Platform and runtime details</summary>

- **Optional dependencies:** Keep them enabled for the native Bash addon.
- **Release platforms:** macOS arm64 and Linux arm64. Windows (including `/restart`) and x64 are not qualified for this release.
- **Runtime:** Bun runs the agent. Python 3.9+ is only needed for Python cells. No separate Pi or OMP install is required.

</details>

## What changes from Pi

**The conversation is editable.** Model Bash and Codemode can rewrite earlier messages through a working JSON file. The edited branch reopens in stock Pi from the same session file. Original history remains, and Pi’s automatic compaction stays on.

**Bash and Codemode share a shell.** Direct Bash and `sh()` inside Codemode share live variables, aliases, and functions. JavaScript and Python keep their own bindings. Codemode shows source and nested calls in one terminal row; press `Ctrl+O` to expand it.

**Tools are available on demand.** Codemode can discover permitted Pi extension and MCP tools with `api()` and call them from a cell. Pi’s `defaultTools` still controls selection, and `codemode.mode: "only"` keeps script-callable tools behind Codemode. The Bash and Eval runtimes come from [Oh My Pi](https://github.com/can1357/oh-my-pi).

> **Not a sandbox.** Bash, Codemode, and extensions run with your local permissions. Only run Pilcrow in workspaces you trust and enable extensions and MCP servers you trust.

## A few useful commands

```sh
pc                                      # Open the TUI
pc -p 'Explain how this project starts' # Run one prompt and exit
pc --resume                             # Pick a saved session
```

Run the install command again to upgrade. Switching from `pihand`? Keep `ph` installed and [open the same Pi sessions in `pc`](docs/usage.md#switching-from-pihand). Use `pc --help` for all options or see the [usage guide](docs/usage.md) for tool access, profile isolation, and what survives a session reopen.

## Development

Use `bun install --frozen-lockfile` to install dependencies. To try the source build, run `bun run build`, pack it with `bun pm pack --ignore-scripts`, then install the printed tarball with `bun install --global ./<tarball>`.

```sh
bun run test           # Build and test (Node drives the tests, not the agent)
bun run spec:validate  # Validate specs and resolve evidence bindings
bun run spec:verify    # Run the bound evidence
```

[Specifications](openspec/specs/) · [OpenSpec and Focused Spec workflow](openspec/README.md) · [Release guide](docs/releasing.md)

## License

[MIT](LICENSE).
