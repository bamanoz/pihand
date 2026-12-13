# Bun runtime, Windows restart supervision and releases

## Why

pihand's Bash worker exposed IPC transport environment to a Linux shell child. Run OMP Shell directly in one supported Bun runtime, so the agent's execution topology does not vary with its launcher. Use the same Windows terminal restart-supervisor policy as OMP and prevent its IPC metadata from reaching shell children.

## What Changes

- **BREAKING (runtime):** Bun is the only supported pihand build and agent runtime. There is no Node build, explicit Node agent entry, fallback Bash worker or runtime-selected backend. Bun hosts retained model Bash directly; JS/Python remain separate worker processes.
- Recreate OMP's Windows restart-supervisor trigger for the corresponding pihand terminal route and make it functional through a minimal Windows supervised /restart command. Do not fork for print, JSON, RPC, management, help or version; do not copy unrelated OMP subcommands or add a POSIX restart path.
- After supervised attach, remove only the two IPC channel environment variables without disconnecting the active channel. Also scrub those variables in every new retained Shell before any caller script, including after resets.
- Build, pack and explicitly publish the exact verified tarball using Bun to the existing public npm registry. Bun or npm can install the sole ph command; npm remains an independent consumer check. No compiled standalone executable in this scope.

## Capabilities

### Modified Capabilities

- retained-execution: one in-process Bash topology, isolated launch environment and unchanged retained-shell semantics.
- cli-delivery: Bun-only build/runtime, Windows TTY restart supervision, existing observable CLI contracts and Bun release pipeline.

## Impact

Bun launch path and Windows supervisor, Bash lifecycle, Pi stdout and networking, npm entry and lock, release tooling and real-launcher evidence. The open PH-25 change still owns context and PH-26 behavior; neither it nor the unrelated notification/retry scope is rewritten here. Windows is now especially relevant and must be exercised before certifying the new supervisor or claiming it in a stable release.
