# cli-delivery Specification

## Purpose
Install and run pihand as a Pi terminal application from a verified local tarball or a public npm release. The contract does not cover live provider accounts.

## Requirements

### Requirement: PH-01 · Local install
Local installation MUST supply one pc executable using Bun as its only supported agent runtime.

#### Scenario: Local install contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given a local npm tarball, Bun ≥1.4.4 and an installer (Bun or npm) with optional dependencies enabled, installation selects the matching prebuilt OMP addon and exposes exactly one executable, `pc`. Running pc uses Bun and does not require Node, a separate `pi` or `omp` executable, or a runtime-dependent backend. An explicit Node launch of the JS entry fails with a Bun-required message before loading the agent. The intended platform matrix remains macOS, Linux and Windows on x64 and arm64; the 0.4.0 verified release targets are macOS and Linux arm64 only. Do not promote a release with unverified support claims. Missing or unsupported runtime/addon failures are actionable when the launcher can run; an absent Bun executable is an interpreter prerequisite, not a fallback. Python 3.9+ remains optional and checked only on demand; missing Python fails that cell without disabling Bash or JavaScript.

<!-- focused-spec:id=PH-01.cli-help -->
#### Scenario: Top-level help names the executable ph
- **WHEN** pc receives --help
- **THEN** the native help is presented under pc, including Pi’s profile override

<!-- focused-spec:id=PH-01.optional-python -->
#### Scenario: Missing Python leaves JavaScript and Bash usable
- **WHEN** the Python interpreter cannot be started
- **THEN** the Python cell reports an actionable error and JavaScript and Bash still run

### Requirement: PH-02 · Pi TUI with pihand startup mark
The terminal UI MUST retain native Pi interaction while showing Pilcrow branding.

#### Scenario: Pi TUI with pihand startup mark contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given the installed command in a PTY and a configured provider, the Pi TUI shows the provider's final response and accepts its normal exit binding. Its startup header uses the approved five-row paragraph mark with aligned stems and the Pilcrow name and package version, or the plain Pilcrow wordmark where Pi falls back to text. Color the mark `#E6A23C` on dark themes and `#8A5200` on light themes. Pi's startup help, expand binding, quiet setting, session display, and footer remain native. The printed exit hint uses `pc` with the native session selector and any profile and directory arguments.

<!-- focused-spec:id=PH-02.pilcrow-mark -->
#### Scenario: An ordinary interactive startup displays the Pilcrow mark
- **WHEN** the installed pc starts in a PTY on a terminal that supports Pi’s block mark, without quiet startup
- **THEN** it displays the five-row amber paragraph mark with aligned stems and the Pilcrow version, without the former mark, and retains Pi's native header hints

<!-- focused-spec:id=PH-02.resume-hint -->
#### Scenario: The quit hint reopens the same session through ph
- **WHEN** the operator exits a PTY session with explicit profile and session directory
- **THEN** the printed pc command retains both locations and its selector reopens that session

<!-- focused-spec:id=PH-02.quiet-startup -->
#### Scenario: Quiet startup hides the mark
- **WHEN** quiet startup is enabled
- **THEN** the Pilcrow startup mark is absent

<!-- focused-spec:id=PH-02.wordmark -->
#### Scenario: The text fallback shows the pihand wordmark
- **WHEN** Pi uses the Apple Terminal text fallback
- **THEN** the header shows the Pilcrow wordmark and version instead of the block mark

<!-- focused-spec:id=PH-02.llama-sdk-exception -->
#### Scenario: An unavailable built-in llama.cpp integration does not block startup
- **WHEN** the installed SDK-backed pc creates a session on a Pi version whose public SDK does not expose the built-in llama.cpp extension
- **THEN** pc does not implicitly register that extension’s provider or its `/llama` command, continues to honor explicitly configured providers and extensions, and requires no configuration or session migration

#### Scenario: Startup dialog colors can fall back without changing chat themes
- **WHEN** the installed SDK-backed pc opens a session selector or trust dialog before the normal interactive chat on a Pi version without public startup theme registration and color discovery
- **THEN** the dialog can use fallback colors without changing the configured theme, package loading or trust policy of the running chat

### Requirement: PH-03 · Native profile selection
Profile selection MUST follow Pi precedence without migrating state.

#### Scenario: Native profile selection contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given distinct Pi profiles, `pc` selects the profile for sessions and native management commands with `--agent-dir` → `PI_CODING_AGENT_DIR` → `~/.pi/agent` precedence. That profile supplies native model/auth and MCP settings, saved trust decisions, and default session storage. The former `~/.pihand/agent` profile is used only if explicitly selected; no state is copied or merged. Pi's native session-directory overrides and pre-trust `sessionDir` lookup are unchanged; the lookup does not authorize project extensions.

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
- **WHEN** the standalone version command runs with `PILCROW_DIAGNOSTICS=1` or the supported legacy diagnostic opt-in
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
- **THEN** local structured records identify the invocation, stage, outcome, count, and elapsed time without credentials or arbitrary child output

### Requirement: PH-22 · Public npm delivery

An explicitly approved public release MUST deliver the verified `@bamanoz/pilcrow@<version>` through the public npm registry with `pc` as its sole installed executable. The authorized operator MUST use Bun to publish the exact verified tarball (not repack from a source directory). Publication remains separate from local verification or tagging.

<!-- focused-spec:id=PH-22.public-candidate -->
#### Scenario: Explicit public metadata passes the local release gate
- **WHEN** the operator runs the local release command without tagging from a clean committed `@bamanoz/pilcrow` revision configured explicitly for the public npm registry, and the project and installed smoke checks pass
- **THEN** the command emits the verified commit-bound tarball with the exact package name, version, public registry and access settings, and only the `pc` executable
- **AND** it performs no publication and creates no Git tag

#### Scenario: The public npm installation supplies ph
- **WHEN** the authorized operator uses Bun to publish the verified tarball to the public npm registry on `latest`
- **THEN** an anonymous npm client can resolve `@bamanoz/pilcrow` and the exact published version, retrieve the same verified bytes, and install by package name into an empty prefix with optional dependencies
- **AND** `pc --version` and `pc -v` report that Pilcrow version, the native help works, and a fixture turn exercises Bash and JavaScript Eval without installing separate Pi or OMP executables

#### Scenario: The public npm release includes its MIT terms
- **WHEN** a consumer inspects a published Pilcrow release
- **THEN** its npm metadata identifies `MIT` and the tarball contains the MIT license text with the approved copyright notice

#### Scenario: Missing authorization stops the release before a registry write
- **WHEN** the operator cannot confirm the public payload, distribution rights, registry identity or unique version before publication
- **THEN** the operator attempts no registry write and creates no public release Git tag

#### Scenario: Uncertain publication is reconciled before tagging or retrying
- **WHEN** the publish response or public verification is missing, inconsistent or unsuccessful
- **THEN** the operator reconciles the exact registry name, version and digest before retrying a write, and leaves the release untagged until registry consistency and the consumer install are verified

### Requirement: PH-26 · Clean noninteractive output
In a working session, pc MUST keep ordinary extension stream writes out of the answer or protocol stream, including during initial extension loading.

<!-- focused-spec:id=PH-26.print-output -->
#### Scenario: Text and JSON preserve their output when extensions print
- **WHEN** an extension writes via console or the Node stdout stream during load, a text/JSON session, or shutdown
- **THEN** those writes go to stderr, text stdout carries only the answer, and JSON stdout carries the native session header and ordered Pi events without extra lines

<!-- focused-spec:id=PH-26.rpc-output -->
#### Scenario: RPC protects startup and subsequent sessions
- **WHEN** an extension writes through the Node stdout stream before RPC starts or during initial and replacement sessions
- **THEN** stdout carries only valid RPC events and responses, and the extension output goes to stderr

<!-- focused-spec:id=PH-26.print-error -->
#### Scenario: A failed text request does not emit a false answer
- **WHEN** a provider request terminates with an error in print text mode
- **THEN** pc reports the failure on stderr and exits nonzero without answer bytes on stdout

### Requirement: PH-28 · Bun CLI compatibility
Pilcrow MUST use one Bun build and runtime while preserving its documented Pi-facing behavior, including the native session format, profile decisions and output streams.

<!-- focused-spec:id=PH-28.bun-cli -->
#### Scenario: The Bun build preserves the installed CLI interfaces
- **WHEN** the Bun-built tarball is installed and exercised in isolated profiles against a scripted provider
- **THEN** version/help, native management, RPC events and replacement, and PTY startup/resume obey the existing contracts; ordinary extension writes remain on stderr in text, JSON and RPC modes
- **AND** Bash, both Codemode languages, MCP permissions, writable transcript adoption and stock Pi reopen keep their existing outcomes without a Node executable on the target PATH unless the fixture or a user-selected integration explicitly requires Node

<!-- focused-spec:id=PH-28.bun-network -->
#### Scenario: The Bun CLI respects the Pi HTTP settings
- **WHEN** controlled requests use the profile HTTP proxy, loopback bypass, and configured idle timeout
- **THEN** proxied and bypassed requests take their intended routes, a stalled response fails within the tested budget, and no partial error answer is emitted on stdout

### Requirement: PH-30 · Migration from pihand

Pilcrow MUST open existing Pi-compatible sessions without moving or modifying profile configuration merely to adopt the new command.

<!-- focused-spec:id=PH-30.legacy-session -->
#### Scenario: The new command resumes a legacy session from the same profile
- **WHEN** a saved `pihand@0.3.0` native session is opened via `pc` with its existing profile and session selector
- **THEN** the same JSONL identity and original bytes are preserved, the accepted prior branch continues, and any generated exit command uses `pc` without changing the existing profile, auth or storage configuration
