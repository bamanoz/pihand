# Publish pihand on npm

## Why

The verified 0.1.1 release is installable only from a local tarball. Public npm distribution gives users an install path independent of the release host.

## What Changes

- Make `pihand@0.1.2` the first proposed public npm release, exposing only `ph`. Preserve the private 0.1.1 artifact, commit and tag. Do not claim the npm package name `ph`, which is already taken.
- Distribute the pihand payload under the MIT License. Include the license text in the published tarball and identify it in npm metadata.
- Allow the commit-bound local pipeline to verify explicit public package metadata without adding any publish or push capability.
- Publish those exact verified bytes separately to `https://registry.npmjs.org/` with the `latest` dist-tag. Verify registry metadata and a real anonymous npm installation before announcing success or creating the annotated Git tag `v0.1.2`.
- Keep runtime behavior and dependency pins unchanged in this delivery-only change. No Git remote, CI, system install, standalone OMP upgrade, or terminal-notification changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `cli-delivery`: permit local verification of a public candidate and define publication and public installation acceptance.

## Impact

Package metadata, lockfile, local release validation and tests, Focused Spec evidence, README and release documentation, local Git refs, and one public npm version. Publishing requires confirmation of the copyright notice and rights to distribute the exact payload under MIT, as well as an authorized npm identity and any required 2FA. Existing third-party dependencies retain their own licenses.
