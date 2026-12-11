## ADDED Requirements

### Requirement: PH-19 · Product version reporting

The standalone version command MUST report the pihand package version without starting the agent. Native help and management subcommands MUST retain their argument handling.

<!-- focused-spec:id=PH-19.package-version -->
#### Scenario: Both version flags report the package version without Bun
- **WHEN** the operator runs the standalone `ph --version` or `ph -v` with Bun absent
- **THEN** each prints the installed pihand package version and one newline, not the Pi version, with exit status zero

#### Scenario: Opt-in version diagnostics preserve stdout
- **WHEN** the standalone version command runs with `PIHAND_DIAGNOSTICS=1`
- **THEN** stderr carries the correlated `cli.version` span, count, latency, and completion log without paths, command arguments, or provider data
- **AND** stdout remains the package SemVer followed by one newline

#### Scenario: Invalid package identity fails cleanly
- **WHEN** the standalone version command cannot obtain a valid package SemVer
- **THEN** it fails without printing a version and records a closed error outcome if diagnostics are enabled

### Requirement: PH-20 · Verified local release

The local release command MUST produce a verified, commit-bound npm tarball with provenance and checksum. It MUST refuse unsafe source or destination states and MUST NOT tag without explicit request and successful verification. It MUST NOT push or publish remotely.

<!-- focused-spec:id=PH-20.dirty-denial -->
#### Scenario: A dirty checkout cannot become a release
- **WHEN** the operator requests a local release with tagging from a checkout with a modified tracked file
- **THEN** the release is refused, leaving no release output or tag

#### Scenario: Verified output has exact source and package identity
- **WHEN** a clean committed revision has matching package and lockfile versions and the project checks pass
- **THEN** the release command builds from that revision and verifies installation of those same tarball bytes in an empty temporary npm prefix with optional dependencies enabled
- **AND** the local release contains the tarball, its SHA-256, and a manifest identifying the package version, source commit, and actual host toolchain

#### Scenario: Existing output and tags are preserved
- **WHEN** the requested release destination or version tag already exists
- **THEN** the release command refuses to overwrite it

#### Scenario: Tagging follows verification
- **WHEN** the operator explicitly requests tagging and verification succeeds
- **THEN** the release creates an annotated `v<version>` tag on the verified commit
- **AND** failed verification creates neither a tag nor a published local release directory

#### Scenario: Release outcomes are locally observable
- **WHEN** a significant release stage completes or fails
- **THEN** local structured records identify the invocation, stage, outcome, count, and elapsed time without credentials or arbitrary child output
