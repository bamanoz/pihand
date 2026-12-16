# Releases

The local pipeline runs on demand on a macOS release host. It verifies private and explicitly configured public candidates; it needs no CI, Git remote, or publishing credentials. Publication is a separate operator action. Release 0.1.1 remains private.

Copy the checkboxes for the intended scope into the release handoff. A stable public release includes the versioned Docker Hub image as well as npm and the applicable source/GitHub artifacts. Track each publication separately. The local release script does not publish to any registry; do not mark a skipped or blocked artifact as published. Private and local previews do not publish Docker images.

## Local visual previews

For a local visual check of uncommitted changes, build and pack the working tree without invoking the clean-commit release pipeline. In staging only, use a distinct private prerelease version and remove publication metadata; do not modify the source manifest or reuse a public release identity. Install into an isolated prefix with optional native dependencies and exercise the installed CLI before switching the user command. Resolve the actual command and its target first: npm’s default global prefix can differ from the prefix used by `pc`. Preserve the previous install and record the original command target for rollback. A local preview is not release evidence and creates no tag or publication.

Do not attach a working-tree preview or an archive built from another revision to an existing stable GitHub Release. A Git tag is not a GitHub Release entry; creating the entry later does not change the source revision it represents. A public preview requires its own approved prerelease identity and provenance from a clean, reviewed commit. Leave the existing stable tag and npm package unchanged.

## Prepare a revision

- [ ] Use SemVer for the package. During early development, use patch releases for compatible fixes and minor releases for features or incompatible changes; document incompatibilities. Update the package manifest and keep `bun.lock` frozen and in sync with its dependency metadata. Review the diff and commit the source before releasing.
- [ ] `pc --version` and `pc -v` report the installed Pilcrow package version, not the bundled Pi version. Bundled dependency pins and the package version are separate. Do not reuse a release version for different bytes or move a tag.
- [ ] Before each release, check the upstream stable versions of the bundled Pi and OMP packages (including their paired TUI/native packages). Try exact, compatible pins in an isolated copy with a fresh install and run the runtime and specification checks before promoting the manifest and lockfile. Record why any older version is retained. The standalone `omp` installation is separate; do not upgrade it as part of a Pilcrow release.
- [ ] Use Node.js 22.19+, npm, Git, Bun 1.4.4+, Python 3.9+ and Expect. Before starting, allow at least 2 GiB on the output filesystem. The pipeline performs isolated source, npm consumer, and Bun consumer installs, and never prunes shared caches. It requires access to the npm registry, not to a model provider.

## Build and verify

- [ ] From a clean source checkout of the reviewed commit, choose an existing, operator-owned output directory outside the checkout. If unrelated work must remain in the primary checkout, use a temporary detached Git worktree of the release commit rather than moving that work or relaxing the clean-source check:

  ```sh
  bun run release:local --output /path/to/local-releases
  ```

  Add `--tag` only for an explicitly requested local-only tag. Leave it off for a public npm candidate. The script stages the exact HEAD, runs the test suite against the Bun agent, OpenSpec and Focused Spec checks, uses Bun to build and pack one tarball, and installs those same bytes through npm and Bun into separate temporary prefixes. It checks the installed version, native help, and a scripted provider turn using Bash and Codemode. It does not replace the system installation, push, publish, or sign anything.

Bun flattens the scope in the tarball basename: `@bamanoz/pilcrow` becomes `bamanoz-pilcrow`. Keep the exact scoped name in the manifest and receipt, not in a filesystem path. Verify the manifest independently of the filename.

- [ ] Retain the three files together: the exact `bamanoz-pilcrow-<version>.tgz`, `SHA256SUMS`, and `release.json` (source commit, package identity, host, toolchain, and dependency pins). From inside the versioned directory, run `shasum -a 256 -c SHA256SUMS` and match the digest and source commit to `release.json`. If a local tag was requested, verify that the annotated `v<version>` tag points to that commit and contains the archive's SHA-256. Never overwrite an existing artifact or move a tag. If tagging fails after verification, keep the verified untagged artifact and investigate before retrying.

Allow a full end-to-end run to finish, including the fresh install after packing; a produced tarball is not the release receipt. If a rehearsal is interrupted, use the owner record and the recovery steps below before retrying. Keep rehearsal versions and temporary commits separate from publishable release artifacts.

The release script writes traces and outcome logs, plus `pilcrow_release_stages_total` and `pilcrow_release_stage_duration_ms` metrics, as JSON lines on stderr, with command failure details separate from the structured records. Its success receipt is one JSON line on stdout (the package-script runner may precede it with a lifecycle banner). For the version flags themselves, `PILCROW_DIAGNOSTICS=1` enables stderr diagnostics without changing stdout.

Before stable promotion, qualify the exact candidate on the claimed platforms, including real Windows terminal supervision and restart (PH-29). A skip does not qualify a platform. An anonymous npm consumer is an independent check, not the publishing driver. The npm evidence run validates all bindings but executes only npm/source evidence; standalone execution and the exact Docker candidate profile selector run in their own artifact jobs. The aggregate Focused Spec run batches the real PTY and provider loopback tests in one Node runner with an eight-minute deadline; a runner timeout is not a test verdict.

**0.3.0 through 0.5.0 scope:** The operator deferred Windows and approved release on the verified macOS and Linux arm64 targets only. Do not claim Windows or x64 qualification. Keep PH-29 and its exact bindings in the separate, unaccepted Windows follow-up; its skip is not a pass. Neither the release runner nor the strict evidence rule is relaxed.

## Standalone release

Do not backfill `v0.5.0` or promote previews. From one clean reviewed commit, produce the npm receipt without `--tag` and one archive for each of `darwin-arm64`, `linux-arm64-gnu`, and `windows-x64`. Obtain the native addon from the target package at the exact version pinned in `package.json`.

```sh
bun run build:standalone <target> <archive-dir> <native-package-dir>
bun run build
npm run accept:standalone -- <exact-archive-path>
npm run release:standalone -- <npm-release.json> <archive-dir> <new-matrix-dir>
```

Run acceptance from the matching native host. The 0.6.0 operator exception omits only Windows runtime execution; its exact Windows x64 ZIP and digest are still mandatory. Record the exception in the private matrix, not as a passing result. Later versions require native Windows x64 ConPTY evidence as well. The matrix rejects previews, missing archives, mismatched source identity/digests, and skipped required evidence. Preserve its private `release.json` and publish only the standalone archives and public `SHA256SUMS`. Verify the released tag resolves to the recorded commit, download all public assets independently, and compare their digests.

## Preflight the stable release

Before the first public write (including npm), check the prerequisites for every intended channel. For Docker, identify both authorized native Linux runners and the private path for loading the exact candidates, and verify tag protection for the new version. These checks do not require a published npm tarball. If a prerequisite is missing, surface it before starting publication and keep the affected channel open; an exception for an earlier release does not apply.

## Publish to public npm

- [ ] Verify the exact local tarball against `SHA256SUMS` and `release.json` from the clean release commit. Check that the package is `@bamanoz/pilcrow`, installs only `pc`, declares MIT and contains the approved `LICENSE`, and contains no unexpected files or private data. Confirm the release and the right to distribute those bytes. Do not rebuild the tarball after these checks.
- [ ] Verify `npm whoami --registry=https://registry.npmjs.org/` identifies the authorized publisher, then check the public name and exact version. Browser sign-in alone does not authenticate the CLI. Use npm's official web login when needed, and complete any publish-time 2FA with Bun. Run publication with a terminal (or a PTY) on both stdin and stdout so the publishing tool can open and wait for browser confirmation. Without a TTY, verification may fail even when `whoami` succeeds; check whether the version already exists before retrying. Do not paste credentials in chat or save them in the checkout or release directory. A public 404 is not proof of availability or publish rights.
- [ ] Dry-run, then publish the exact tarball with `bun publish <tarball> --registry=https://registry.npmjs.org/ --access public --tag latest`. A dry run does not establish registry authorization. A successful CLI exit is not proof of public availability: the registry may briefly return 404 for the exact version or show its `0.0.0-stage` placeholder while the release becomes visible. Use bounded, fresh, anonymous lookups for the exact version and `latest`. Compare integrity before any retry; do not retry an accepted publish merely because the package is not immediately visible. The archive URL and version metadata can become visible at different times: an early archive 404 can be edge-cached even after the exact version and latest resolve. Use an anonymous cache-busted download to compare the bytes, then wait for the canonical URL to resolve and retry only the anonymous install in a fresh prefix before tagging.
- [ ] From a fresh environment without npm credentials, confirm `latest`, the exact version, MIT metadata, and the downloaded tarball's digest. Install by package name and version into an empty temporary prefix with optional dependencies. Check both version flags, native help and the installed Bash/JavaScript Eval loopback fixture. Record the results locally. Do not replace the system installation.

## Publish the versioned Docker Hub image

Run this operator-driven stage for the same stable version as npm. Use the existing public repository [valerysidorin/pilcrow](https://hub.docker.com/r/valerysidorin/pilcrow) and first publish the exact SemVer tag (no `v` prefix). Promote `latest` separately after verification. The index must contain `linux/arm64` and `linux/amd64`. [The Docker release design](../openspec/changes/publish-dockerhub-image/design.md) owns the release gates. There is no CI or automatic push.

- [ ] **Before publication**, confirm authorized native Linux Docker runners for both architectures, a way to load the exact candidates without public staging, and enough disk space on the host and Docker builder. Confirm authorized access to the existing public Docker Hub repository; check that its immutable rule covers **this release’s tag**, not just an earlier version.
- [ ] **After anonymous npm verification**, use the same tarball from the release receipt. Match its SHA-256 to the anonymously downloaded npm archive. Review the [Dockerfile](../Dockerfile): its embedded tarball checksum must match this release, and its digest-pinned base must support both platforms. Build a local OCI archive, not a registry push, from a context containing only the tarball named `pilcrow.tgz`. Set OCI source, version and revision labels and record the recipe and base digests, the index digest and both child manifest digests. Retain the exact bytes for promotion; do not rebuild or retag the local preview as the public release.
- [ ] Run the [release smoke harness](../scripts/docker-release-smoke.mjs) against both exact child images on matching native Linux engines. Check the version, non-root startup, workspace access, synthetic provider loopback and profile persistence across container replacement. Inspect for unintended files or credentials. An emulated or skipped run does not qualify a platform. Update the release-version pins in the harness and [release gate](../scripts/docker-release-gate.mjs) and validate the inputs before use. The gate evaluates evidence; it does not push.
- [ ] Immediately before an explicit push, recheck authorized ownership, public visibility, the exact version tag and immutability. An anonymous 404 is not proof of absence. Stop on a failed or missing qualification, a different digest or an ambiguous tag state. If the exact index already exists, skip the push and verify it. Otherwise publish one index with both qualified children, without overwriting any tag. After an uncertain push, resolve the remote digest before deciding whether to retry.
- [ ] Verify the public tag resolves to the retained index digest with both expected children. With empty Docker credentials and a clean image store, pull by digest and run each child on its matching native Linux runner; compare `pc --version` with npm. Record the tag, index and child digests, run ID and sanitized stage outcomes in the release receipt. Keep the [Docker guide](docker.md) version-independent. If download-back or runtime checks fail, record the published state separately and do not overwrite or delete the tag to retry.

## Promote Docker Hub latest

Follow the [stable alias design](../openspec/changes/publish-dockerhub-latest/design.md). `latest` is a mutable alias for a stable release, not a second build or a substitute for the protected version tag.

- [ ] After the versioned release passes both native platform gates and public download checks, confirm authority to promote the stable release. Verify public repository identity, version-tag immutability and single-writer control of `latest`. Recheck the alias with authorized credentials immediately before writing. Skip the write if it already matches. If it differs, advance it only from a known older stable release; stop on ambiguous state, an unexpected writer, or a proposed downgrade.
- [ ] Promote only the existing raw OCI index to `latest`; do not rebuild, move a version tag, or change tag protection. With no credentials, verify that `latest`, the version tag, and the index digest resolve to identical bytes with both expected platform manifests. Resolve the current alias before retrying an uncertain write.
- [ ] Record the previous alias state, version, index and child digests, and the verified result in the release receipt. Record any explicit one-time release exception separately; it never waives later native checks. Change the consumer guide only when the launch instructions change, not whenever the alias advances.

## Close the release

- [ ] After a successful anonymous npm install and smoke check, create the annotated `v<version>` tag on the commit in `release.json` for the public release. Include the verified tarball's SHA-256 in the tag message. Check the commit the tag resolves to, not just the tag name or current `HEAD`.
- [ ] If source publication is authorized, push only the intended branch and this release tag to the approved repository. Read the remote refs back and check the branch, tag object, and the commit the tag points to. Do not push old or private tags to fill gaps. If the release was assembled in an isolated checkout, reconcile the local default branch with the published commit before calling the source handoff complete. Preserve pending work first; fast-forward and restore only the changes not already represented by the release. Verify local and remote refs and report any intentionally remaining changes. Do not stage a stale pre-release snapshot on top of the published revision. A GitHub Release entry is separate from the Git tag. The historical npm-only workflow did not require a GitHub Release or a duplicate npm tarball; for the next stable release, follow the [standalone checklist above](#standalone-release).
- [ ] Record the source commit, archive path and SHA-256, verification results, and tag status in the release handoff. For a public release, also record the exact npm URL/version, observed `latest`, and anonymous install result. State whether the Git tag was pushed or kept local and whether a GitHub Release entry was created. Include the Docker tag, index and child digests, and platform qualification and public verification results, or the exact justifying reason the Docker stage remains open. Do not close the stable release as complete while its Docker stage is pending. Treat a global install as a separate action, not an acceptance criterion.

## Recover from interruption

After interruption, check only the release output directory for `.pilcrow-release-lock-<version>/owner.json` and its recorded `.pilcrow-release-*` staging directory. Confirm the owner PID and child processes have exited and the paths are inside the selected directory before removing leftovers. If the lock record is missing or stale, do not guess ownership or remove another runner's files. Never prune existing dependency caches or touch a verified artifact to clear staging.
