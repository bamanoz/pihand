## Why

The Docker guide currently embeds a release number and digest and makes users look up and substitute a new tag for each release. Provide a standard `latest` entry point while preserving an immutable pin for repeatable deployments.

## What Changes

- Add an explicitly promoted, mutable Docker Hub `latest` alias for a stable, already-published multi-platform image. Keep publishing and protecting the exact SemVer tag first. Never publish previews to `latest` or change the contents of a versioned tag.
- Use the existing multi-platform index for both references. Verify the registry anonymously before publishing the consumer documentation.
- Make the README and Docker guide version-independent, with `:latest` for interactive use and instructions to select a version or digest for repeatable deployments. Keep the local build fallback, deriving its input version from the selected checkout rather than a hard-coded documentation example.
- First promotion: the existing `0.6.0` index, with native AMD64 verification still outstanding. Authorize this as a separate one-time exception for the exact existing digest, not a pass and not a precedent for later releases.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `cli-delivery`: add the stable Docker Hub release alias without altering the versioned OCI distribution or the CLI contract. `publish-dockerhub-image` owns the current PH-35 delta; this change adds PH-37 independently so neither draft replaces the other.

## Impact

The existing public Docker Hub repository, the maintainer release checklist, README and Docker guide. No application code, CI, extra architecture, payment, rebuild, npm republish, profile migration, or local deployment change.
