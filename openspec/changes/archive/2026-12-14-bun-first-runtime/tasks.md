# Implementation tasks

Implementation starts only after approval of the proposal, deltas, runtime/supervisor/release design and exact evidence plan.

## 1. Prerequisites and Linux red test

- [ ] In a CC-owned isolated checkout from the applicable PH-25 working tree, verify exact installed public Shell/cleanup exports, earliest Bun entry, child-spawn IPC timing and Pi/Undici network interop; confirm the migrated resolved Bun lock against the supported platform matrix. Preserve current pins unless a separate dependency promotion is reviewed.
- [x] Preserve the real Linux pre-fix failure and add Bun model-launch regressions (child exit and skipped continuation; MCP has effects before a subsequent Bash failure). Add the final scope-local evidence from evidence-plan.md and keep unrelated rows unchanged.

## 2. In-process Bash

- [ ] Implement one in-process retained shell and queue with existing env/overlay and output semantics. Scrub supervised attach and every fresh/reset shell using the two-layer design. Remove the Bash worker and retain both Eval workers. Close active work on session ownership transitions and verify a hard-wedge limitation without pretending isolation on Bun.
- [ ] Run real Bash lifecycle and IPC controls, including inherited canary, phase-specific transport cleanup, Node child success, && continuation, no duplicate MCP side effects and stock continuation. Exercise correlated startup/run observations and no sensitive contents.

## 3. Windows supervisor

- [ ] Verify pinned Pi public command/shutdown and native resume support. Implement shared mode routing, Windows TTY-only supervisor, validated child attach and graceful one-shot handoff with /restart. Preserve native session and profile, deny unsafe restart before shutdown, omit prompts/attachments and prevent duplicate or orphaned agents.
- [ ] Test real Windows terminal supervision, clean restart and refused restarts, headless/management exclusions, process exit ordering and diagnostics. Verify no supervisor on ordinary POSIX TTY. Require Windows acceptance before claiming this feature or certifying the release.

## 4. Bun-only build and visible compatibility

- [x] Use Bun nonbundled JS emission and type checking with one Bun-only installed entry. Migrate to the Bun text lock without changing approved dependency pins; check packed optional dependencies and assets. Explicit Node invocation is not a fallback.
- [ ] Port help/stream fixes without touching Pi internals. Verify native network proxy, loopback and timeout paths, auth/config/extensions/package management as scoped, PTY/text/JSON/RPC, Bash and both Codemode languages, MCP denial and PH-25 state through replacement and stock reopen. On Bun, exercise a real turn with no external Node on the target PATH.

## 5. Bun release pipeline and documentation

- [ ] Migrate local build/pack pipeline, exact tarball and installed runtime validation and receipt to Bun-first while retaining independent npm consumption. Rehearse Bun's tarball publish and authentication path without a public write; keep explicit publication/tag/push gates and restore-only rollback.
- [ ] Update Bun-only user install and Windows restart instructions, compatibility matrix and release/recovery playbook. Verify release failure with no output or tag and no public mutation, and a real clean-commit local rehearsal with matching digests.

## 6. Final verification and reconciliation

See [verification.md](verification.md) for completed slices and outstanding release gates.

- [ ] Run strict OpenSpec, the native suite on the Bun agent, exact Focused Spec scopes including the open PH-25 scope, runner checks and isolated regression/restore checks. Run the exact installed candidate on macOS, Linux and Windows; Windows supervisor acceptance is required and the earlier deferral is not a pass. Explicitly reconcile other unexercised architectures before stable promotion. Archive only after gates and approval, migrate its exact evidence to current and reverify. Record retained artifact, revision, toolchains, limits and next action in CC. No version bump, publish/tag/push or local installation replacement as part of implementation unless separately reconciled for the new verified artifact.

## Planned file boundary (project-relative)

| Phase | Paths |
| --- | --- |
| Host/worker implementation | `bin/pihand.ts`, `src/ipc-environment.ts`, `src/execution-failure.ts`, `src/bash/`, `src/profile/extension.ts`, `src/codemode/` |
| Supervisor | `src/startup/supervisor.ts` (new), `src/startup/mode.ts` (new), `bin/pihand.ts`, `src/startup/run.ts`, `src/startup/session-selection.ts`, `src/startup/session-runtime.ts`, `src/profile/extension.ts` |
| CLI compatibility | `src/startup/run.ts`, `src/startup/output.ts`, `src/startup/network.ts`, `src/startup/command-hints.ts`, `src/startup/brand.ts`, `src/startup/version.ts`, `src/startup/profile-settings.ts`, `src/bash/mcp.ts` |
| Build/release | `package.json`, `package-lock.json` (remove after lock migration), `bun.lock` (new), `scripts/build-bun.mjs` (new), `scripts/release-local.mjs` |
| Real fixtures and gates | `test/bun-runtime.test.ts` (new), `test/windows-supervisor.test.ts` (new), `test/fixture-provider.ts`, `test/cli.test.ts`, `test/startup-output.test.ts`, `test/bash-mcp.test.ts`, `test/release-local.test.ts`; existing Bash, Eval, PTY and transcript tests run as regression evidence |
| Durable docs/evidence | `README.md`, `docs/usage.md`, `docs/runtime-compatibility.md`, `docs/releasing.md`, `.focused-spec/evidence.yaml`, `openspec/changes/bun-first-runtime/tasks.md`, `openspec/changes/bun-first-runtime/verification.md` (new) |
| After successful gate only | Native archive of `openspec/changes/bun-first-runtime/` into `openspec/changes/archive/<archive-date>-bun-first-runtime/`, generated changes to `openspec/specs/cli-delivery/spec.md` and `openspec/specs/retained-execution/spec.md`, and scope migration in `.focused-spec/evidence.yaml` |

Do not change open PH-25 or unrelated specs to force a pass. If a necessary new path, public SDK limitation, network semantic difference or delivery shape escapes this scope, report it and reconcile the plan before implementing that part.
