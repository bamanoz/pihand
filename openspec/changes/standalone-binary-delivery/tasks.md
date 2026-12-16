## 1. Confirm prerequisites and preserve the baseline

- [ ] 1.1 Confirm build inputs and access to real macOS arm64 and Linux arm64 glibc environments, and Windows x64 cross-build inputs. Record toolchain/host baselines and disk budgets before running builds; stop rather than waive unavailable targets.
- [ ] 1.2 Acquire the configured Focused Spec verify guidance and capture the current npm test/evidence baseline. Do not repurpose the historical prototype artifact or change dependencies just to make a compile succeed.

The operator approved shipping the Windows x64 archive for 0.6.0 without Windows runtime checks. Record the exception as `not_run`, never as a pass. Outside the version-specific exceptions, Windows x64 qualification requires a native Windows environment that can drive a real ConPTY session. The operator offered their existing Windows machine for a manual handoff; confirm its OS version and architecture and agree on running the supplied candidate and returning its evidence before recording the target as available. An operator-run harness can return the same evidence without granting remote access or pushing a public branch. See the [Windows operator handoff](evidence-plan.md#windows-operator-handoff). A cross-build, a Linux container, a previously installed npm launcher or a skipped restart test cannot satisfy Windows acceptance. If a hosted runner is needed instead, treat any push to the public repository as a separate publication action. The operator additionally requested an early local Windows preview before formal qualification. A distinct prerelease-labeled archive with `mode: preview` and `acceptance: not_run` may be handed off for feedback without satisfying any stable qualification.

## 2. Implement the standalone path after approval

- [ ] 2.1 Add compiled release identity, runtime asset resolution and private child dispatch. Keep the existing npm startup behavior and compare worker, supervisor, profile, and machine-readable output behavior.
- [ ] 2.2 Add the isolated build and archive steps; package the matching native addon, required Pi assets, license and notices. No writes outside the staging/install target and no runtime download for core use.
- [ ] 2.3 Add the local matrix gate, digest checks, per-target receipts and stage diagnostics. Preserve npm installation and the nonpublishing npm candidate path, including authorization/dirty-check/no-overwrite boundaries. Update the npm producer to refuse stable `--tag` before matrix verification. Reject incomplete, skipped, failed or mismatched target evidence before stable tagging/publication.
- [ ] 2.4 Update `README.md`, `docs/usage.md` and `docs/releasing.md` with the download/extract path, no-runtime distinction, platform limits, and stable release, separate publication and download-back checklist. Preserve unrelated usage-guide changes.

## 3. Verify exact artifacts and reconcile evidence

- [ ] 3.1 Implement the tests and scope-local bindings in [evidence-plan.md](evidence-plan.md); run `npm run spec:validate`, `npm test` and `npm run spec:verify` for the npm baseline. Keep npm-only runs independent of target artifacts: explicitly select the current baseline scenarios excluding the standalone-only selectors at archive, and require those excluded selectors via per-target artifact runs and the matrix gate instead. Exercise exact extracted artifacts with a clean target environment and no Bun/Node/npm/standalone Pi or OMP available to the launched application. A separately installed test driver is allowed, but not visible to the app.
- [ ] 3.2 Observe a real loopback provider turn, Bash and JS Codemode, optional Python failure and continued use, and session reopen. Verify print/JSON/RPC parity on the two required platforms. Deny malformed child handoff. Test release-gate success and failures, observe actual correlated diagnostics, and run evidence sensitivity controls on disposable copies with exact restoration.
- [ ] 3.3 Verify the npm candidate independently via the existing workflow. Retain actual per-target receipts and distinguish passed, failed, skipped and not run. Do not use a local rehearsal to claim live GitHub publication.
- [ ] 3.4 On authorized archive, reconcile scenario bindings from the working scope to current and rerun strict validation and surviving exact evidence. Update the release handoff; new artifacts, tags, installation changes and public uploads are not authorized by planning. For a separately authorized release, upload the exact bytes and verify public downloads against the approved manifest.

## 0.7.0 release qualification amendment

- [x] Apply the approved [0.7.0 qualification plan](release-0.7.0.md): extend the local Windows exception to exact `0.7.0`, preserving ZIP identity/digest and native macOS/Linux arm64 requirements. Update the maintainer instructions.
- [x] Exercise the local PH-34 positive and denial cases, including evidence sensitivity on disposable copies.
- [ ] Verify and retain the exact `0.7.0` candidate matrix. Do not provision a Windows runner or run ConPTY for this release; retain Windows runtime as `not_run`.
