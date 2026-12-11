# Local delivery and stock Pi surfaces

## Purpose
Install and run pihand locally as a Pi terminal application. The contract does not cover remote publication, npm publication, or live provider accounts.

## ADDED Requirements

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
