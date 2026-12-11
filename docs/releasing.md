# Local releases

pihand is a private npm package. This pipeline runs on demand on a macOS release host; it needs no GitHub Actions, hosted CI, remote, or publishing credentials.

## Prepare a revision

- Use SemVer for the package. During early development, use patch releases for compatible fixes and minor releases for features or incompatible changes; document incompatibilities. Keep the package and both root lockfile versions in sync (for example, `npm version patch --no-git-tag-version`). Review the diff and commit the source before releasing.
- `ph --version` and `ph -v` report the installed pihand package version, not the bundled Pi version. Bundled dependency pins and the package version are separate. Do not reuse a release version for different bytes or move a tag.
- Before each release, check the upstream stable versions of the bundled Pi and OMP packages (including their paired TUI/native packages). Try exact, compatible pins in an isolated copy with a fresh install and run the runtime and specification checks before promoting the manifest and lockfile. Record why any older version is retained. The standalone `omp` installation is separate; do not upgrade it as part of a pihand release.
- Use Node.js 22.19+, npm, Git, Bun 1.4.4+, Python 3.9+ and Expect. Before starting, allow at least 2 GiB on the output filesystem. The pipeline installs dependencies there twice, in sequence, and never prunes shared caches. It requires access to the npm registry, not to a model provider.

## Build and verify

From a clean source checkout of the reviewed commit, choose an existing, operator-owned output directory outside the checkout. If unrelated work must remain in the primary checkout, use a temporary detached Git worktree of the release commit rather than moving that work or relaxing the clean-source check:

```sh
npm run release:local -- --output /path/to/local-releases --tag
```

Omit `--tag` to produce only the local artifact. The script stages the exact HEAD, runs the Node suite, OpenSpec and Focused Spec checks, builds one tarball, and installs those bytes into an empty temporary npm prefix. It checks the installed version, native help, and a scripted provider turn using Bash and Codemode. It does not replace the system installation, push, publish, or sign anything.

The versioned directory contains the tarball, `SHA256SUMS`, and `release.json` with the source commit, package identity, host and toolchain, and dependency pins. The optional annotated `v<version>` tag points to that commit and includes the archive's SHA-256. Keep the artifact and its checksum together. Independently check the checksum from inside the versioned directory before using the artifact. An existing artifact or tag is never intentionally replaced. If tagging fails after verification, keep the verified untagged artifact and inspect the failure before deciding whether to tag the recorded commit.

The release script writes stage timings, count, traces, and outcome logs as JSON lines on stderr, with command failure details separate from the structured records. Its success receipt is one JSON line on stdout (npm may precede it with a lifecycle banner). For the version flags themselves, `PIHAND_DIAGNOSTICS=1` enables stderr diagnostics without changing stdout.

After interruption, check only the release output directory for `.pihand-release-lock-<version>/owner.json` and its recorded `.pihand-release-*` staging directory. Confirm the owner PID and child processes have exited and the paths are inside the selected directory before removing leftovers. If the lock record is missing or stale, do not guess ownership or remove another runner's files. Never prune existing dependency caches or touch a verified artifact to clear staging.
