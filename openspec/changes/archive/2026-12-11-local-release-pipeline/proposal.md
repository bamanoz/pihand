# Local release pipeline

## Why

The installed command reports the embedded Pi version while its startup screen reports pihand's version. There is no Git baseline or repeatable way to tie a verified local tarball to a version and source revision.

## What Changes

- **BREAKING for callers parsing the old upstream value:** top-level `ph --version` and `ph -v` report the pihand package version. The interactive startup version and native subcommands retain their existing behavior.
- Provide an operator-run, provider-independent release pipeline: verify a clean Git revision, run project checks, build and smoke-test an exact npm tarball, and produce local checksums and source provenance. Allow an explicitly requested annotated tag only after the checks pass.
- Establish the first Git commit from a reviewed list of project files; propose `0.1.1` for the first tagged local artifact. The unreleased `0.1.0` history is not reconstructed. A tag identifies the verified artifact, not the currently installed copy.
- No GitHub Actions, hosted CI, push, registry publication, new hosting, global reinstall, or app self-update.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `cli-delivery`: add product version reporting and a verified, commit-bound local package and tag workflow.

## Impact

TypeScript CLI entrypoint and package metadata, a small Node release script and Node tests, release operator documentation, local Git refs, and disposable release staging. Existing PH requirements and runtime dependency pins stay unchanged. Product changes, Git baseline/tag, and any install require the applicable approvals and successful gates.
