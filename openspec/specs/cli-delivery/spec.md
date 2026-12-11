# cli-delivery Specification

## Purpose
Install and run pihand as a Pi terminal application from a verified local tarball or a public npm release. The contract does not cover live provider accounts.

## Requirements

### Requirement: PH-01 · Local install
Local installation MUST supply the supported ph executable and worker prerequisites.

#### Scenario: Local install contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given a local npm tarball, Node.js ≥22.19, npm and Bun ≥1.4.4 on `PATH`, installation to an empty npm prefix with optional dependencies selects the host's prebuilt Bash addon. The pihand package installs exactly one executable, `ph`. It displays help and runs a session in the application's working directory without a separate `pi` or `omp` executable. The upstream addon supplies macOS, Linux and Windows builds for x64 and arm64. A missing or unsupported Bun runtime or addon reports an actionable error; no fallback shell or evaluator runs. Python 3.9+ is optional and checked only when requested. A missing or unsupported Python runtime fails that cell with an actionable error without preventing Bash or JavaScript from running; pihand does not provision Python.

<!-- focused-spec:id=PH-01.cli-help -->
#### Scenario: Top-level help names the executable ph
- **WHEN** ph receives --help
- **THEN** the native help is presented under ph, including Pi’s profile override

<!-- focused-spec:id=PH-01.optional-python -->
#### Scenario: Missing Python leaves JavaScript and Bash usable
- **WHEN** the Python interpreter cannot be started
- **THEN** the Python cell reports an actionable error and JavaScript and Bash still run

### Requirement: PH-02 · Pi TUI with pihand startup mark
The terminal UI MUST retain native Pi interaction while showing pihand branding.

#### Scenario: Pi TUI with pihand startup mark contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given the installed command in a PTY and a configured provider, the Pi TUI shows the provider's final response and accepts its normal exit binding. Its startup header uses the pihand `ph` mark and package version, or the plain pihand wordmark where Pi falls back to text. Color the mark `#E6A23C` on dark themes and `#8A5200` on light themes. Pi's startup help, expand binding, quiet setting, session display, and footer remain native. The printed exit hint uses `ph` with the native session selector and any profile and directory arguments.

<!-- focused-spec:id=PH-02.resume-hint -->
#### Scenario: The quit hint reopens the same session through ph
- **WHEN** the operator exits a PTY session with explicit profile and session directory
- **THEN** the printed ph command retains both locations and its selector reopens that session

<!-- focused-spec:id=PH-02.quiet-startup -->
#### Scenario: Quiet startup hides the mark
- **WHEN** quiet startup is enabled
- **THEN** the pihand startup mark is absent

<!-- focused-spec:id=PH-02.wordmark -->
#### Scenario: The text fallback shows the pihand wordmark
- **WHEN** Pi uses the Apple Terminal text fallback
- **THEN** the header shows the pihand wordmark and version instead of the block mark

### Requirement: PH-03 · Native profile selection
Profile selection MUST follow Pi precedence without migrating state.

#### Scenario: Native profile selection contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given distinct Pi profiles, `ph` selects the profile for sessions and native management commands with `--agent-dir` → `PI_CODING_AGENT_DIR` → `~/.pi/agent` precedence. That profile supplies native model/auth and MCP settings, saved trust decisions, and default session storage. The former `~/.pihand/agent` profile is used only if explicitly selected; no state is copied or merged. Pi's native session-directory overrides and pre-trust `sessionDir` lookup are unchanged; the lookup does not authorize project extensions.

#### Scenario: Explicit profile wins
- **WHEN** the profile flag, environment and default name different profiles
- **THEN** the flag selects the profile without migrating the other profiles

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

### Requirement: PH-22 · Public npm delivery

An explicitly approved public release MUST deliver the verified `pihand@<version>` through the public npm registry with `ph` as its sole installed executable. Publication MUST be a separate operator action, never a side effect of local verification or tagging.

<!-- focused-spec:id=PH-22.public-candidate -->
#### Scenario: Explicit public metadata passes the local release gate
- **WHEN** the operator runs the local release command without tagging from a clean committed `pihand` revision configured explicitly for the public npm registry, and the project and installed smoke checks pass
- **THEN** the command emits the verified commit-bound tarball with the exact package name, version, public registry and access settings, and only the `ph` executable
- **AND** it performs no publication and creates no Git tag

#### Scenario: The public npm installation supplies ph
- **WHEN** the authorized operator publishes the verified tarball to the public npm registry on `latest`
- **THEN** an anonymous npm client can resolve `pihand` and the exact published version, retrieve the same verified bytes, and install by package name into an empty prefix with optional dependencies
- **AND** installed `ph --version` and `ph -v` report that pihand version, the native help works, and a fixture turn exercises Bash and JavaScript Eval without installing separate Pi or OMP executables

#### Scenario: The public npm release includes its MIT terms
- **WHEN** a consumer inspects a published pihand release
- **THEN** its npm metadata identifies `MIT` and the tarball contains the MIT license text with the approved copyright notice

#### Scenario: Missing authorization stops the release before a registry write
- **WHEN** the operator cannot confirm the public payload, distribution rights, registry identity or unique version before publication
- **THEN** the operator attempts no registry write and creates no public release Git tag

#### Scenario: Uncertain publication is reconciled before tagging or retrying
- **WHEN** the publish response or public verification is missing, inconsistent or unsuccessful
- **THEN** the operator reconciles the exact registry name, version and digest before retrying a write, and leaves the release untagged until registry consistency and the consumer install are verified
