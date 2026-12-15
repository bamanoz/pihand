## Why

Installing Pilcrow from npm does not install Bun. On a clean machine, the current `pc` cannot launch until the user separately installs Bun and puts it on `PATH`. OMP offers a separate compiled download; Pilcrow needs the same installation option without replacing its npm channel.

## What Changes

- Add a compiled `pc` / `pc.exe` with an embedded Bun runtime, distributed as one downloadable archive per target with any required assets and notices. No separate Bun or Node install, npm install, or first-launch runtime download is required for core use.
- Proposed first standalone-enabled stable release matrix: macOS arm64, Linux arm64 (glibc), and Windows x64. Gate all three on the actual candidate artifacts running on their target platforms. Other architectures and Linux musl are not part of this proposal; Windows x64 is a target, not a current qualification claim.
- Require same-commit, same-version npm and standalone artifacts, checksums, target verification, and provenance before announcing a standalone-enabled stable release. Publish the exact gated archives to the matching GitHub Release only with release authorization. npm remains supported as-is and still requires Bun on `PATH`.
- Document download, checksum verification, extraction and launch. An OMP-style remote installer script, auto-update, OS signing/notarization and additional distribution channels are separate work. Python remains optional for Python cells.

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `cli-delivery`: Add a standalone installation channel and its release acceptance gate without replacing the npm contract.

## Impact

Build and release tooling, compiled startup/resource discovery, Codemode worker and Windows supervisor dispatch, release documentation, and installed-artifact tests. Existing Pi profiles and sessions do not migrate. A real Windows x64 target with ConPTY is a prerequisite; verify access before committing to a release date. No binary has been built or published under this proposal. See [design](design.md), [tasks](tasks.md) and [evidence plan](evidence-plan.md) for the approval scope.
