# Planned exact evidence

Planning only. The existing OpenSpec Markdown, registry and node-test composition remains unchanged. Add these final rows to `.focused-spec/evidence.yaml` in `standalone-binary-delivery` after approval, then move them explicitly to `current` at archive. No live evidence-registry edits now. During apply, use `planned:` only while an exact target is absent.

```yaml
  standalone-binary-delivery:
    PH-33.standalone-cli:
      evidence:
        - "node-test::test/standalone-delivery.test.ts::PH-33 extracted standalone runs a retained session without external runtimes"
    PH-33.standalone-python:
      evidence:
        - "node-test::test/standalone-delivery.test.ts::PH-33 missing Python does not disable standalone Bash and JS"
    PH-33.standalone-windows-restart:
      evidence:
        - "node-test::test/standalone-delivery.test.ts::PH-33 Windows standalone restarts once without runtime or replay"
    PH-34.release-verified-matrix:
      evidence:
        - "node-test::test/standalone-release.test.ts::PH-34 complete standalone matrix records the exact release bytes"
    PH-34.release-incomplete-matrix:
      evidence:
        - "node-test::test/standalone-release.test.ts::PH-34 incomplete standalone matrix cannot advance"
```

## Assertions and controls

- `standalone-cli`: run the archive extracted outside the source tree, in a path with spaces. Confirm the child cannot resolve external Bun, Node, npm, Pi or OMP. Assert both version flags against release metadata, branded native help, expected Bash/JS fixture values, and actual native session reopening with a prior turn visible to the loopback provider. Only the fixture listener is reachable during exercise. Preserve an unrelated profile canary and assert no download. Temporarily omit a required runtime asset or disable compiled worker routing in disposable artifacts; require the full-turn assertion to fail, then restore and rerun.
- `standalone-python`: launch a fresh extracted candidate with no Python path; assert an actionable Python-cell error followed by expected Bash/JS results in the same session. Use a separate positive control with explicit Python. In a disposable copy make a missing interpreter fatal to the whole session and require the continuation assertion to fail.
- `standalone-windows-restart`: on real Windows x64 ConPTY track agent/supervisor IDs and termination, exact session file and open profile; use a fixture request counter to rule out replay, exercise JS after reopen, and check clean process teardown. Perturb compiled child selection in a disposable copy and require restart evidence to fail. Run this selector only in the Windows x64 artifact job. Keep Windows-target and POSIX assertions separate, with no SKIP counted as a pass.
- `release-verified-matrix`: invoke the actual gate on test-owned matching files and receipts; compare manifest identities and independently computed digests with expected fixtures, inspect correlated stderr spans/metrics/logs, no tag or network write, and check that modifying a byte invalidates the gate. This tests local gate behavior; on an actual release only, read back the authorized tag and GitHub assets and compare their exact bytes against the real retained manifest. A fixture is not publication evidence.
- `release-incomplete-matrix`: exercise missing, failed, skipped, wrong-target, wrong-commit/version and digest mismatch at the real gate. Assert nonzero status, unchanged output/refs, no successful receipt, bounded denial diagnostics and no injected private data. Bypass a validation branch in a disposable copy and require the denial test to go red before restoration. Run selected scenarios per target with the exact runner titles and independently gate on all candidate receipts.

## Windows operator handoff

- Before building, confirm the Windows version, build and **System type** in Windows Settings → System → About. The initial matrix requires x64 Windows. An existing npm installation confirms neither target architecture nor standalone behavior; leave it and its profile intact.
- Deliver the exact `pilcrow-<version>-windows-x64.zip`, its SHA-256, and the acceptance harness with a temporary profile, saved fixture session and a loopback provider. Extract into a fresh path with spaces. Launch the extracted `pc.exe`, never the npm shim. The harness must exclude external Bun, Node, npm, Pi and OMP from the candidate's environment without changing the machine's persistent PATH. No provider keys or user sessions are needed.
- Observe both version flags and help, a successful Bash and JavaScript Codemode turn, optional-Python failure with Bash/JS still usable, and native session reopen. In a real Windows pseudoconsole, exercise `/restart` from a saved idle session: it reopens the same history once, does not replay the initial prompt, handles new JS work and leaves no worker/supervisor after exit.
- Return the archive digest, Windows version/build and architecture, and sanitized scenario results including the restart trace (process lifecycle and fixture-session identity), or the first failure. A manual npm smoke test or visual observation alone does not replace the exact artifact evidence. Do not send credentials, real profiles or real sessions.

## Runner invocation boundaries

Use named selectors for the standalone tests and validate all registered references strictly without filtering. The ordinary npm release executes its configured working/current npm evidence but not the standalone-only selectors. At archive, update `package.json`'s `spec:verify` route with a checked explicit evidence partition (all registered `current` IDs except the five listed standalone IDs, which have separate mandatory runners). Fail if either partition names a stale or duplicate ID or omits a registered ID; do not make a blanket `--allow-skip` an acceptance path. Use the existing exact test runner with `--scope` and `--scenario`; run the PH-33 version/session and Python selectors per candidate, the Windows restart selector on Windows, and PH-34 gate selectors on the release host. An artifact-driven test without the exact extracted candidate is not a pass. Archive only after both paths have been observed and rerun their surviving selections.

## Planned owners and paths

- Runtime changes: `bin/pilcrow.ts`, new `src/startup/runtime-launch.ts`, `src/startup/supervisor.ts`, `src/codemode/worker-runtime.ts`, and `src/codemode/worker.ts` for dispatch contracts. Resource locations and release identity are handled at compiled startup/build, without modifying installed dependencies.
- Release tooling: new `scripts/build-standalone.mjs` and `scripts/release-standalone.mjs`; `package.json` exposes explicit build and gate entries (lockfile only if dependency metadata changes). Keep `scripts/release-local.mjs` as the npm producer, but deny stable `--tag` there and run the npm-only evidence subset; add a denial assertion in `test/release-local.test.ts`. Any new dependency, OS signing or installer work needs scope review before apply.
- Evidence: the two tests named above, `.focused-spec/evidence.yaml`; focus changes only in the documented selected scope. Additive docs: `README.md`, `docs/usage.md`, `docs/releasing.md`. Archive owner: `openspec/specs/cli-delivery/spec.md` through OpenSpec, not by direct edit during planning.
