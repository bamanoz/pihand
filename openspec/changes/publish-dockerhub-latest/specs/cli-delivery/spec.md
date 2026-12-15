## ADDED Requirements

### Requirement: PH-37 · Stable Docker Hub alias

The public Docker Hub `latest` tag MUST identify the exact multi-platform OCI index of an explicitly promoted stable Pilcrow release. The version tag and digest remain usable as immutable references. A promotion MUST NOT change an existing version tag or promote a preview, partial matrix, or older release over a newer release.

#### Scenario: An operator promotes an immutable stable index

- **WHEN** an authorized maintainer explicitly promotes a stable published index for Linux arm64 and Linux amd64, the current alias state is known, and the platform qualification and destination checks pass
- **THEN** anonymous consumers can resolve the same OCI index by `latest`, version, or digest, and the release record reports the previous alias state and result without recording credentials

#### Scenario: Alias promotion is unsafe or ambiguous

- **WHEN** authorization, qualification, target integrity, or current alias state cannot be established, or a proposed update would replace a newer release
- **THEN** the procedure stops without changing either reference and records the failed stage
