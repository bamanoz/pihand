# Releases

The local pipeline runs on demand on a macOS release host. It verifies private and explicitly configured public candidates; it needs no CI, Git remote, or publishing credentials. Publication is a separate operator action. Release 0.1.1 remains private.

Copy the checkboxes for the intended scope into the release handoff. A local candidate, npm publication, and source publication are separate outcomes; mark an out-of-scope step as such rather than done.

## Local visual previews

For a local visual check of uncommitted changes, build and pack the working tree without invoking the clean-commit release pipeline. In staging only, use a distinct private prerelease version and remove publication metadata; do not modify the source manifest or reuse a public release identity. Install into an isolated prefix with optional native dependencies and exercise the installed CLI before switching the user command. Resolve the actual command and its target first: npm’s default global prefix can differ from the prefix used by `pc`. Preserve the previous install and record the original command target for rollback. A local preview is not release evidence and creates no tag or publication.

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

The release script writes stage timings, count, traces, and outcome logs as JSON lines on stderr, with command failure details separate from the structured records. Its success receipt is one JSON line on stdout (the package-script runner may precede it with a lifecycle banner). For the version flags themselves, `PILCROW_DIAGNOSTICS=1` enables stderr diagnostics without changing stdout.

Before stable promotion, qualify the exact candidate on the claimed platforms, including real Windows terminal supervision and restart (PH-29). A skip does not qualify a platform. An anonymous npm consumer is an independent check, not the publishing driver. The aggregate Focused Spec run batches the real PTY and provider loopback tests in one Node runner with an eight-minute deadline; a runner timeout is not a test verdict.

**0.3.0 through 0.5.0 scope:** The operator deferred Windows and approved release on the verified macOS and Linux arm64 targets only. Do not claim Windows or x64 qualification. Keep PH-29 and its exact bindings in the separate, unaccepted Windows follow-up; its skip is not a pass. Neither the release runner nor the strict evidence rule is relaxed.

## Publish to public npm

- [ ] Verify the exact local tarball against `SHA256SUMS` and `release.json` from the clean release commit. Check that the package is `@bamanoz/pilcrow`, installs only `pc`, declares MIT and contains the approved `LICENSE`, and contains no unexpected files or private data. Confirm the release and the right to distribute those bytes. Do not rebuild the tarball after these checks.
- [ ] Verify `npm whoami --registry=https://registry.npmjs.org/` identifies the authorized publisher, then check the public name and exact version. Browser sign-in alone does not authenticate the CLI. Use npm's official web login when needed, and complete any publish-time 2FA with Bun. Run publication with a terminal (or a PTY) on both stdin and stdout so the publishing tool can open and wait for browser confirmation. Without a TTY, verification may fail even when `whoami` succeeds; check whether the version already exists before retrying. Do not paste credentials in chat or save them in the checkout or release directory. A public 404 is not proof of availability or publish rights.
- [ ] Dry-run, then publish the exact tarball with `bun publish <tarball> --registry=https://registry.npmjs.org/ --access public --tag latest`. A dry run does not establish registry authorization. A successful CLI exit is not proof of public availability: the registry may briefly return 404 for the exact version or show its `0.0.0-stage` placeholder while the release becomes visible. Use bounded, fresh, anonymous lookups for the exact version and `latest`. Compare integrity before any retry; do not retry an accepted publish merely because the package is not immediately visible. The archive URL and version metadata can become visible at different times: an early archive 404 can be edge-cached even after the exact version and latest resolve. Use an anonymous cache-busted download to compare the bytes, then wait for the canonical URL to resolve and retry only the anonymous install in a fresh prefix before tagging.
- [ ] From a fresh environment without npm credentials, confirm `latest`, the exact version, MIT metadata, and the downloaded tarball's digest. Install by package name and version into an empty temporary prefix with optional dependencies. Check both version flags, native help and the installed Bash/JavaScript Eval loopback fixture. Record the results locally. Do not replace the system installation.

## Close the release

- [ ] After a successful anonymous npm install and smoke check, create the annotated `v<version>` tag on the commit in `release.json` for the public release. Include the verified tarball's SHA-256 in the tag message. Check the commit the tag resolves to, not just the tag name or current `HEAD`.
- [ ] If source publication is authorized, push only the intended branch and this release tag to the approved repository. Read the remote refs back and check the branch, tag object, and the commit the tag points to. Do not push old or private tags to fill gaps. If the release was assembled in an isolated checkout, reconcile the local default branch with the published commit before calling the source handoff complete. Preserve pending work first; fast-forward and restore only the changes not already represented by the release. Verify local and remote refs and report any intentionally remaining changes. Do not stage a stale pre-release snapshot on top of the published revision. A GitHub Release entry with notes and a link to npm is optional and separate from the Git tag. No standalone binary or duplicate GitHub tarball is required for npm delivery.
- [ ] Record the source commit, archive path and SHA-256, verification results, and tag status in the release handoff. For a public release, also record the exact npm URL/version, observed `latest`, and anonymous install result. State whether the Git tag was pushed or kept local and whether a GitHub Release entry was created. Treat a global install as a separate action, not an acceptance criterion.

## Recover from interruption

After interruption, check only the release output directory for `.pilcrow-release-lock-<version>/owner.json` and its recorded `.pilcrow-release-*` staging directory. Confirm the owner PID and child processes have exited and the paths are inside the selected directory before removing leftovers. If the lock record is missing or stale, do not guess ownership or remove another runner's files. Never prune existing dependency caches or touch a verified artifact to clear staging.
