# CLI delivery delta

## ADDED Requirements

### Requirement: PH-35 · Versioned Docker Hub delivery

A public Docker Hub version tag MUST identify one OCI index for the corresponding published Pilcrow version, with exact Linux arm64 and Linux amd64 runtime manifests. Native qualification of both is required except for the explicit stable `0.7.0` exception below. Publication requires an explicit release action and MUST NOT silently replace a versioned tag. A published image MUST be pullable without registry credentials.

#### Scenario: Release verified Linux arm64 and amd64 images under one version tag

- **WHEN** an authorized maintainer explicitly publishes the two exact platform images whose versions match the verified npm artifact and whose consumer checks pass on their declared target architectures under the default policy
- **THEN** the public version tag resolves to the published OCI index containing both verified manifests and fresh unauthenticated pulls by digest run the same Pilcrow version on both architectures without requiring the host Pi profile

<!-- focused-spec:id=PH-35.release-0.7.0-matrix -->
#### Scenario: Qualify the exact two-platform 0.7.0 index without amd64 runtime tests

- **WHEN** the operator qualifies stable `0.7.0` and supplies both exact platform candidates with matching npm/source identity, manifest and config digests, and passing native Linux arm64 acceptance
- **THEN** the release gate may qualify the two-platform index and records amd64 runtime acceptance as `not_run`, never as passed; it does not require or count an emulated amd64 run

#### Scenario: Verify the exact published 0.7.0 index

- **WHEN** a separately authorized maintainer publishes the qualified `0.7.0` index
- **THEN** the version tag resolves anonymously to that exact two-platform index, both recorded child manifests and their blobs are retrievable without credentials on a clean pull path, and the downloaded arm64 image passes its native consumer run; there is no downloaded amd64 runtime check for `0.7.0`.

<!-- focused-spec:id=PH-35.release-denial -->
#### Scenario: Refuse unsafe publication

- **WHEN** an existing tag points to different content, its state cannot be determined, a required platform artifact, identity check or runtime result is missing, mismatched or fails, or registry authorization fails
- **THEN** the release procedure stops without replacing the tag or claiming publication success and identifies the failed stage

### Requirement: PH-36 · Container profile and startup

The released image MUST start Pilcrow as a non-root user and keep profile storage separate from the mounted workspace. It MUST NOT ship credentials or host profile contents.

<!-- focused-spec:id=PH-36.container-profile -->
#### Scenario: Start directly and retain a mounted profile

- **WHEN** an operator runs the image with a workspace and a writable dedicated profile volume, then replaces the container using the same volume and working directory
- **THEN** Pilcrow runs in the selected workspace and can reopen a session saved in the volume without access to the ordinary host profile
