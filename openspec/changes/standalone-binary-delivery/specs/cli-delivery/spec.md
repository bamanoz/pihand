## ADDED Requirements

### Requirement: PH-33 · Standalone Pilcrow installation

Pilcrow MUST provide a compiled standalone installation with its Bun runtime and required first-party runtime assets included. The installed command MUST preserve the native profile and session contract used by the npm installation. Features that explicitly use an external program retain that prerequisite.

<!-- focused-spec:id=PH-33.standalone-cli -->
#### Scenario: An extracted build runs on its target without a separately installed runtime

- **WHEN** a user extracts the archive into a fresh directory, including a path with spaces, on a qualified target and launches `pc` (or `pc.exe`) directly with no external Bun, Node, npm, Pi or OMP available to the process
- **THEN** both version flags report the release version, native help works, and an isolated session completes a scripted-provider turn using Bash and JavaScript Codemode and can reopen its native session under the selected profile
- **AND** the core runtime does not download additional files or require a global install; existing user profile files are not moved or overwritten as a condition of starting.

<!-- focused-spec:id=PH-33.standalone-python -->
#### Scenario: Python remains optional in a standalone installation

- **WHEN** a standalone user invokes Python Codemode with no configured or discoverable interpreter
- **THEN** only the Python call fails with an actionable message, and the same session can continue with Bash and JavaScript Codemode.

<!-- focused-spec:id=PH-33.standalone-windows-restart -->
#### Scenario: The Windows standalone executable restarts an interactive session

- **WHEN** the standalone Windows build runs in a real Windows pseudoconsole and an idle saved session requests `/restart` with no external Bun or Node available
- **THEN** one replacement reopens the same saved session and profile after the original agent exits, without replaying the initial prompt; it can complete a new Codemode call and exit with no retained supervisor or worker processes.

### Requirement: PH-34 · Standalone release qualification

Once standalone delivery is enabled, every stable release MUST pass the local matrix gate before tagging or publishing to either channel. The gate MUST require the verified npm candidate and an exact verified standalone artifact for every declared target, bound to one version and one source commit. Standalone publication MUST be explicitly authorized and use only those verified bytes.

<!-- focused-spec:id=PH-34.release-verified-matrix -->
#### Scenario: A standalone-enabled release has a complete verified matrix

- **WHEN** the release operator supplies the npm candidate and the exact standalone candidates for macOS arm64, Linux arm64 glibc and Windows x64 with successful acceptance on each actual target
- **THEN** the local release gate records one source commit and version, artifact names, SHA-256 digests, build toolchain and per-target evidence, without tagging or publishing by default
- **AND** a separately authorized publication uses those files on the matching GitHub Release and checks that downloaded public artifacts match their verified digests; the npm channel remains separate.

<!-- focused-spec:id=PH-34.release-incomplete-matrix -->
#### Scenario: The release gate rejects an incomplete or inconsistent matrix

- **WHEN** any required target artifact or acceptance result is missing, skipped, failed or mismatched by target, version, commit or digest
- **THEN** standalone stable promotion is denied, nothing is tagged or published by the gate, and local diagnostics identify the failed stage and bounded reason.
