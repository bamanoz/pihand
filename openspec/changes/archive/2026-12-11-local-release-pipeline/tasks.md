# Tasks

## 1. Version and tests

- [x] After approval, implement the standalone version flags in `bin/pihand.ts`, share `src/version.ts` with `src/startup-brand.ts`, and add isolated diagnostic observations to `src/diagnostics.ts`.
- [x] Add exact Node test `node-test::test/cli.test.ts::PH-19 both version flags print the package version without Bun`. Capture exact stdout, zero exit, and silent stderr in an isolated profile with no Bun available; add companion tests for opt-in correlated events and invalid package identity.

## 2. Release pipeline and evidence

- [x] Add `scripts/release-local.mjs` and package script; bump `package.json` and the two package version fields in `package-lock.json` to 0.1.1 independently of dependency pins. Check stable Pi and OMP versions in isolation before promoting any compatible exact pins and lockfile; record deferred pins in `verification.md`. Add a documented local SemVer/tag policy and requirements in `docs/releasing.md`, linked from `README.md`; update its sample tarball version.
- [x] Add `node-test::test/release-local.test.ts::PH-20 dirty source cannot produce a local release or tag`. Exercise the real release entry point in temporary Git repositories under CC with history and a mutated tracked file; assert failure, no artifact or tag, and correlated denial signals. Add native tests for existing-tag/artifact guards, manifest mismatch, clean-source packaging and successful finalization using controlled fixtures, plus installed fixture smoke coverage in `test/cli.test.ts` or the existing installed Eval suite.
- [x] Enroll both exact selectors in `.focused-spec/evidence.yaml` under `local-release-pipeline`; leave all current bindings untouched. Run strict OpenSpec and Focused Spec validation, the working evidence, full Node suite, and runner test. Verify sensitivity in a disposable copy: route the version response back to Pi; separately bypass the dirty preflight guard and check that the dirty-source outcome fails, then restore exact source.
- [x] Record results in `verification.md` under this change; archive through OpenSpec and explicitly move the two exact bindings to `current`. Validate and execute final-scope evidence.

## 3. Post-archive release gates

These operator gates follow the verified specification archive. Record their actual outcomes in the local CC handoff and, on success, in the generated release receipt.

1. Review exact staged contents and create the first local Git commit on `main` after approved work is verified. Do not include generated dependencies, artifacts, machine-local state, or secrets.
2. On a host with sufficient free disk, run the clean-snapshot pipeline using an instance-owned output directory outside the checkout. Verify checksums, package/installed identity, local structured success, and the optional annotated `v0.1.1` tag at the verified commit. If the actual install or handover is blocked, do not tag and report that limit separately. No push or global install.
