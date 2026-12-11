# Local verification

## Dependency review for 0.1.1

- The public npm stable tags advertised Pi coding agent/TUI 1.9.1, OMP coding agent 19.5.0, and OMP natives 19.5.1. The OMP agent pins natives to 19.5.0; use the tested 19.5.0 pair rather than installing two native versions. TypeBox stays at the Pi agent’s own exact 1.3.27 dependency. The standalone `omp` installation is out of scope.
- In a disposable CC copy on macOS arm64 (Node 26.8.1, npm 11.19.0, Bun 1.4.4, Python 3.13.7, Expect 5.45), a fresh `npm ci --include=optional` with both new pairs built but passed only 24/32 Node tests; eight interactive PTY tests timed out. The exact quiet-startup test failed again with Pi 1.9.1 and passed in the same environment after returning only the Pi pair to 1.9.0. The upstream cause was not established. Keep Pi at 1.9.0 until the PTY regressions are understood and the full suite passes.
- Regenerating the lock from the original with only the OMP pair moved to 19.5.0 passed fresh install, 32/32 Node tests, strict OpenSpec (8/8), strict Focused Spec validation (24 exact enrollments), `local-release-pipeline` 2/2, `current` 22/22, and the runner self-test 1/1. No skips. The isolated candidate did not include `terminal-completion-notifications`; that unrelated working delta is not validated here.

## Working-scope observations

- `focused-spec run --root . --scope local-release-pipeline --scenario PH-19.package-version`: passed; routing the flags to Pi in the disposable copy produced the expected assertion failure (`1.9.0` versus `0.1.1`); after byte-for-byte restoration and rebuild it passed again. The Node suite also exercised opt-in version diagnostics and invalid-manifest denial.
- `focused-spec run --root . --scope local-release-pipeline --scenario PH-20.dirty-denial`: passed; bypassing the preflight dirty check in the copy reached stages forbidden by that check, failing the correlated preflight-only signal assertion; after byte-for-byte restoration the exact target passed again. The Node suite also exercised existing-tag/output guards and install-failure cleanup in separate controlled Git fixtures.

## Archive and final scope

- OpenSpec archived the approved delta on 2026-12-11 and added PH-19 and PH-20 to `cli-delivery`. The evidence registry moves exactly `PH-19.package-version` and `PH-20.dirty-denial` to `current`; their selectors are unchanged. Strict current enrollment resolved all 24 targets. `npm run spec:validate` in the isolated release candidate passed all seven current capabilities, and `npm run spec:verify` executed 24/24 final-scope scenarios with no failures, skips, or errors. The pending terminal change stayed outside this candidate.

The exact tarball install, installed Bash/Eval probe and real annotated tag are post-archive gates; neither a successful checkout test nor a controlled fixture certifies them.
