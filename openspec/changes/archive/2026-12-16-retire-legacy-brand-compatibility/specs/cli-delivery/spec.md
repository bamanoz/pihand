## MODIFIED Requirements

### Requirement: PH-03 · Native profile selection
Profile selection MUST follow Pi precedence without migrating state.

#### Scenario: Native profile selection contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given distinct Pi profiles, `pc` selects the profile for sessions and native management commands with `--agent-dir` → `PI_CODING_AGENT_DIR` → `~/.pi/agent` precedence. That profile supplies native model/auth and MCP settings, saved trust decisions, and default session storage. Non-default profiles can still be selected explicitly; no state is copied or merged. Pi's native session-directory overrides and pre-trust `sessionDir` lookup are unchanged; the lookup does not authorize project extensions.

#### Scenario: Explicit profile wins
- **WHEN** the profile flag, environment and default name different profiles
- **THEN** the flag selects the profile without migrating the other profiles

### Requirement: PH-19 · Product version reporting

The standalone version command MUST report the Pilcrow package version without starting the agent. Native help and management subcommands MUST retain their argument handling.

<!-- focused-spec:id=PH-19.package-version -->
#### Scenario: Both version flags report the package version without Bun
- **WHEN** the supported Bun interpreter invokes the installed entry with `--version` or `-v`, with no additional Bun executable on PATH and no OMP worker or addon available
- **THEN** each prints the installed Pilcrow package version and one newline, not the Pi version, with exit status zero and does not load Pi, start a worker or scan the profile

The scenario title is retained for OpenSpec continuity; the interpreter itself is required.

#### Scenario: Opt-in version diagnostics preserve stdout
- **WHEN** the standalone version command runs with `PILCROW_DIAGNOSTICS=1`
- **THEN** stderr carries the correlated `cli.version` span, count, latency, and completion log without paths, command arguments, or provider data
- **AND** stdout remains the package SemVer followed by one newline

#### Scenario: Invalid package identity fails cleanly
- **WHEN** the standalone version command cannot obtain a valid package SemVer
- **THEN** it fails without printing a version and records a closed error outcome if diagnostics are enabled

### Requirement: PH-20 · Verified local release

The Bun local release command MUST produce a verified, commit-bound npm tarball with provenance and checksum. It MUST refuse unsafe source or destination states and MUST NOT tag without explicit request and successful verification. It MUST NOT push or publish remotely.

<!-- focused-spec:id=PH-20.dirty-denial -->
#### Scenario: A dirty checkout cannot become a release
- **WHEN** the operator requests a local release with tagging from a checkout with a modified tracked file
- **THEN** the release is refused, leaving no release output or tag

#### Scenario: Verified output has exact source and package identity
- **WHEN** a clean committed revision has matching package and lockfile metadata and the Bun build and project checks pass
- **THEN** the release command installs locked dependencies, builds and packs from that revision using Bun, independently installs the same tarball bytes in an empty prefix with optional dependencies enabled, and verifies the installed Bun entry
- **AND** the local release contains `bamanoz-pilcrow-<version>.tgz`, its SHA-256, and a manifest identifying the full scoped package name, version, source commit, and actual host toolchain, Bun packer and installed runtime results

#### Scenario: Existing output and tags are preserved
- **WHEN** the requested release destination or version tag already exists
- **THEN** the release command refuses to overwrite it

#### Scenario: Tagging follows verification
- **WHEN** the operator explicitly requests tagging and verification succeeds
- **THEN** the release creates an annotated `v<version>` tag on the verified commit
- **AND** failed verification creates neither a tag nor a published local release directory

#### Scenario: Release outcomes are locally observable
- **WHEN** a significant release stage completes or fails
- **THEN** local structured records identify the invocation, stage, outcome, count, and elapsed time without credentials or arbitrary child output; count and elapsed time use `pilcrow_release_stages_total` and `pilcrow_release_stage_duration_ms`

### Requirement: PH-30 · Native session continuation

Pilcrow MUST open existing Pi-compatible sessions without moving or modifying profile configuration merely to launch `pc`.

<!-- focused-spec:id=PH-30.legacy-session -->
#### Scenario: An existing native session continues from the same profile
- **WHEN** an existing Pi-compatible JSONL session is opened via `pc` with its existing profile and session selector
- **THEN** the same JSONL identity and original bytes are preserved, the accepted prior branch continues, and any generated exit command uses `pc` without changing the existing profile, auth or storage configuration
