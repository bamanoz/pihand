<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/pilcrow-icon-dark.svg">
    <img src="./assets/pilcrow-icon.svg" width="80" height="80" alt="">
  </picture>
</p>

<h1 align="center">Pilcrow</h1>

<p align="center"><strong>Built on Pi. Editable conversations.</strong></p>

<p align="center">
  <a href="#quickstart">Quickstart</a> ·
  <a href="#what-changes-from-pi">What changes</a> ·
  <a href="docs/usage.md">Usage guide</a> ·
  <a href="docs/docker.md">Docker</a>
</p>

Pilcrow is a terminal coding agent built on [Pi](https://pi.dev/). It uses Pi’s terminal UI, profiles, and session format, and lets the model revise its conversation history without overwriting the original messages. By default, the model has two tools: Bash and Codemode.

## Quickstart

### Standalone download

Download the archive for macOS arm64, Linux arm64 (glibc), or Windows x64 from [GitHub Releases](https://github.com/bamanoz/pilcrow/releases). Verify it against `SHA256SUMS`, extract the whole archive, and run `./pc` on macOS/Linux or `.\pc.exe` in PowerShell. Keep the bundled assets next to the executable. No separate Bun or Node installation is needed. See the [usage guide](docs/usage.md#standalone-downloads) for details.

### npm package

The npm package requires **Bun 1.4.4+** on your `PATH`. Choose one command to install or upgrade [`@bamanoz/pilcrow`](https://www.npmjs.com/package/@bamanoz/pilcrow):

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

By default, `pc` uses the same Pi profile as `pi` (`~/.pi/agent/`), including your model settings, sign-in, and saved sessions. If you’re new to Pi, use `/login` and `/model` in the terminal UI. To use a different profile, pass `--agent-dir <path>`.

<details>
<summary>Platform and runtime details</summary>

- **Optional dependencies:** Keep them enabled for the native Bash addon.
- **Standalone archives:** macOS arm64, Linux arm64 (glibc), and Windows x64.
- **Runtime:** Bun runs the agent. Python 3.9+ is only needed for Python cells. No separate install of Pi or Oh My Pi is required.

</details>

Prefer a container? [Run Pilcrow from Docker Hub](docs/docker.md) on Linux arm64 or amd64, or build it locally.

## What changes from Pi

**The model can revise its conversation history.** Through Bash or Codemode, it can replace, reorder, or summarize earlier messages. Accepted edits change what the model sees next, not what’s already on screen. The original history remains available in the session tree, and Pi’s automatic compaction still runs. After exiting `pc`, you can [reopen the edited branch in stock Pi 1.10.0](docs/usage.md#context-and-diagnostics) using the same profile and session file.

**Bash and Codemode share a shell.** Bash calls and `sh()` inside Codemode share variables, aliases, and functions for the life of the shell. Codemode runs JavaScript and Python, each with its own bindings across cells. Its tool row shows code and output; press `Ctrl+O` to expand it with Pi’s default keybindings. Standard Pi themes also show nested tool activity.

**Codemode can discover tools on demand.** Use `api()` inside a cell to discover permitted Pi extension and MCP tools. Pi’s `defaultTools` still controls which tools start active. In [Codemode’s `only` mode](docs/usage.md#bash-and-codemode), tools callable from a cell aren’t offered directly to the model. The shell and code execution runtimes come from [Oh My Pi](https://github.com/can1357/oh-my-pi).

Pilcrow uses Pi’s skill and extension discovery. Some extensions that override the model prompt, provider requests, tools, or compaction [may not be compatible](docs/usage.md#skills-extensions-and-mcp).

> **Not a sandbox.** Bash, Codemode, and extensions run with your local permissions. Only run Pilcrow in workspaces you trust and enable extensions and MCP servers you trust.

## A few useful commands

```sh
pc                                      # Open the TUI
pc -p 'Explain how this project starts' # Run one prompt and exit
pc --resume                             # Pick a saved session
```

Switching from `pihand`? You can [resume the same Pi sessions in `pc`](docs/usage.md#switching-from-pihand) without keeping `ph` installed. Use `pc --help` for command-line options or see the [usage guide](docs/usage.md) for tool access, profile isolation, and what survives a session reopen.

## Documentation

| If you want to… | Start here |
| --- | --- |
| Configure profiles, sessions, tools, or MCP | [Usage guide](docs/usage.md) |
| Run the published Docker image with a persistent profile, or build locally | [Docker guide](docs/docker.md) |
| Build from source, test, or propose a change | [Development](docs/development.md) |
| Understand the runtime and find the code | [Runtime and source layout](docs/runtime-compatibility.md) |
| Verify or publish a release | [Release guide](docs/releasing.md) |

## License

[MIT](LICENSE).
