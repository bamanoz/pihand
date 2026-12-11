# pi-extensions Specification

## Purpose
Retain Pi’s native extension discovery, package management, trust decisions and tool lifecycle in pihand.

## Requirements

### Requirement: PH-12 · User extension discovery
User extensions MUST load through native Pi discovery and reload.

#### Scenario: User extension discovery contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given a Pi extension file, a directory entry point, or a manifest-declared entry point in `<agent-dir>/extensions/`, or a native `extensions` entry in that profile's `settings.json`, the installed `ph` discovers it without `-e`, using Pi's layouts and its normal extension API. An explicit `-e`/`--extension` still loads an extension for that invocation. `/reload` picks up changes to discovered extensions using Pi's native lifecycle.

#### Scenario: A native profile extension loads without a flag
- **WHEN** a user extension is present in a Pi-discovered profile location
- **THEN** ph loads it without -e and picks up changes on native reload

### Requirement: PH-13 · Project extension trust
Project resources MUST follow native Pi trust.

#### Scenario: Project extension trust contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given a project with an extension in `.pi/extensions/`, an extension path or package in `.pi/settings.json`, or a project MCP configuration, `pihand` uses Pi's native project-trust flow and precedence. After trust is granted, Pi loads the project resources supported by this profile. When trust is declined or unresolved in a noninteractive run, it neither loads the project extension code nor installs project packages. A saved decision belongs to the selected profile; `--approve`/`--no-approve` override it for one run. A user or explicitly selected extension can participate in trust resolution as in Pi.

#### Scenario: Untrusted project resources do not load
- **WHEN** project trust is declined or unresolved in a noninteractive run
- **THEN** ph does not load project extension code or install project packages

### Requirement: PH-14 · Pi packages
Pi packages MUST use native resource selection and package management.

#### Scenario: Pi packages contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given a Pi package containing an extension, `pihand` accepts Pi's package sources (local paths, npm and Git), honors package resource selection, and delegates native package management (`install`, `list`, `remove`, `config`, and extension-targeted `update`). Default installs belong to the selected profile; `install --local` registers the package in `.pi/settings.json` and startup loading follows PH-13. This does not enable updating Pi itself through `pihand`.

#### Scenario: A local package registration follows project trust
- **WHEN** the operator installs a Pi package with --local
- **THEN** the declaration is written to .pi/settings.json and startup loading follows project trust

### Requirement: PH-15 · Extension tool compatibility
Compatible extension tools MUST retain Pi behavior through Codemode.

#### Scenario: Extension tool compatibility contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

An active `direct` tool or a `codemode`/`deferred` tool can be used through Codemode without adding a provider tool declaration, including after reload. Existing Pi exposure values are unchanged. Bridged calls preserve Pi tool hooks and structured results, including the MCP result envelope. `hidden` and `model-only` tools do not gain script access. Extensions that require direct declarations, replace the prompt or provider requests, replace pihand tools, or disable compaction are not guaranteed compatible. Extension code runs with Pi's local authority.

#### Scenario: Eligible nested tools keep their exposure and Pi hooks
- **WHEN** Codemode calls an active direct, codemode or deferred tool
- **THEN** it uses Pi’s normal hooks and structured results without changing that tool's declaration status
