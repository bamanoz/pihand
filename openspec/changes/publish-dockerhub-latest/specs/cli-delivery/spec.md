## ADDED Requirements

### Requirement: PH-37 · Stable Docker Hub alias

The public Docker Hub `latest` tag MUST identify the exact multi-platform OCI index of an explicitly promoted stable Pilcrow release. The version tag and digest remain usable as immutable references. A promotion MUST NOT change an existing version tag or promote a preview, partial matrix, or older release over a newer release.

#### Scenario: An operator promotes an immutable stable index

- **WHEN** an authorized maintainer explicitly promotes a stable published index for Linux arm64 and Linux amd64, the current alias state is known, and the platform qualification applicable to that exact stable version under PH-35 and the destination checks pass
- **THEN** anonymous consumers can resolve the same OCI index by `latest`, version, or digest, and the release record reports the previous alias state and result without recording credentials

#### Scenario: The qualified 0.7.0 index can be promoted with amd64 runtime not run

- **WHEN** stable `0.7.0` has passed its version-specific PH-35 qualification and public verification, including both anonymous pulls and the downloaded native arm64 consumer run, and alias promotion is separately authorized with a safe destination
- **THEN** promotion copies that exact published two-platform index without requiring amd64 runtime or emulation, records its `not_run` limitation, and verifies that anonymous resolution of `latest`, the version and the index digest returns the same bytes.

#### Scenario: Alias promotion is unsafe or ambiguous

- **WHEN** authorization, qualification, target integrity, or current alias state cannot be established, or a proposed update would replace a newer release
- **THEN** the procedure stops without changing either reference and records the failed stage
