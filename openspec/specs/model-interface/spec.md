# model-interface Specification

## Purpose
Expose the Freehand-style prompt and callable tools through Pi while keeping the provider-visible tool loadout minimal.

## Requirements

### Requirement: PH-04 · Minimal prompt
The provider prompt MUST contain only the pihand instructions and allowed Pi context and metadata.

#### Scenario: Minimal prompt contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given a new prompt, the model receives at most 200 words of pihand-authored prose explaining autonomy, the active execution tools (`bash` and `codemode` in the default profile), nested tool discovery, context editing, the meter and completion by replying without a tool call. When Codemode is inactive the prompt does not tell the model to call it or `context_memory`. Pi's stock instructions and undiscovered workspace text are absent. Pi-discovered `AGENTS.md` or `CLAUDE.md` files are included by default in native discovery order; `--no-context-files` opts out. Automatic prompt-template injection remains disabled. Discovered context files and Pi-generated tool, MCP, and skill metadata do not count toward the pihand prose limit.

<!-- focused-spec:id=PH-04.context-files -->
#### Scenario: Project context uses Pi discovery and opt-out
- **WHEN** Pi discovers both profile and project instructions
- **THEN** the provider receives them in native order by default and neither when context files are disabled

### Requirement: PH-05 · Two declared tools
pihand MUST honor native Pi tool selection and Codemode presentation, with a minimal default provider loadout and native policy for nested calls.

#### Scenario: Two declared tools contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

In a fresh profile without tool overrides or other direct tools, ordinary requests declare `bash` and `codemode`. Profile and trusted-project `defaultTools` use Pi's plain and modifier rules, based on the pihand fallback; Pi CLI `--tools` and `--exclude-tools` keep native precedence and semantics. Codemode's `on` mode keeps active direct tools declared. `only` removes declared script-callable tools from provider requests but leaves them active for nested calls; active model-only tools do not become callable from code. Hidden direct calls cannot execute. Without active Codemode the mode does not change declarations; native MCP auto-activation follows `mcp.json` and cannot override a hard exclusion. Changes to mode take effect on native reload.

In either Codemode language, `await api()` lists callable tools, `await api(name)` describes a callable tool and input schema, and `await tool.name(args)` invokes it. Callable tools include active Bash, `context_memory`, and permitted Pi extension/MCP tools. `sh()` uses the same Bash. `hidden`, excluded and `model-only` tools are not made script-callable; Codemode cannot call itself. Bridged calls retain Pi validation, hooks and access checks. Bash, JavaScript and Python run with local process authority. The bridge is not a sandbox and does not constrain direct filesystem or network access.

<!-- focused-spec:id=PH-05.python-tool-policy -->
#### Scenario: Python nested calls preserve Pi tool policy
- **WHEN** a Codemode cell calls permitted and hook-denied tools through the Python bridge
- **THEN** the permitted call runs and the denied call reports the policy failure without running

<!-- focused-spec:id=PH-05.native-default-tools -->
#### Scenario: Native selection resolves against pihand defaults
- **WHEN** fresh sessions start with unset, plain, or modifier-only defaults in the profile and trusted project, with and without CLI selection
- **THEN** ordinary provider requests show the effective Pi selection starting from the pihand fallback, and untrusted project values do not affect it

<!-- focused-spec:id=PH-05.codemode-presentation -->
#### Scenario: Only mode changes provider visibility without removing nested Bash
- **WHEN** the same isolated profile is run in `on` and `only`, and reloaded with the alternate setting
- **THEN** provider declarations follow the chosen mode, a hidden direct Bash call does not execute, and Codemode can still run the same Bash via `sh()`

<!-- focused-spec:id=PH-05.codemode-activation -->
#### Scenario: MCP auto-activation honors native configuration and exclusion
- **WHEN** a configured codemode-exposed MCP server connects with native auto-activation on, off, or with a CLI hard exclusion for Codemode
- **THEN** the first case can run the pihand replacement and bridge an MCP tool; the other two do not advertise Codemode or a callable `context_memory` path

### Requirement: PH-23 · Bash access to session MCP

pihand MUST preserve its model-visible defaults and offer a shell interface to permitted tools on the live Pi MCP session whenever Bash can invoke them, without a separate opt-in. The shell interface MUST NOT change MCP tool visibility, connect a second client, or bypass native dispatcher validation, policy and hooks.

#### Scenario: MCP help identifies session-only commands
- **WHEN** a caller requests `ph mcp --help` outside an active Bash invocation
- **THEN** help lists existing MCP management and authentication commands plus `tools` and `call`, using the `ph` command name and explaining the active Bash requirement

<!-- focused-spec:id=PH-23.bash-mcp-dispatch -->
#### Scenario: Bash lists and calls a live MCP tool without another declaration
- **WHEN** a session has an eligible Bash tool and a connected permitted MCP server
- **THEN** the model receives a short hint with server names and discovery syntax but no tool schemas or new declarations, and the Bash commands list permitted tools, describe an individual input schema, and call the tool on the live Pi connection with structured output, regardless of whether Codemode is active

<!-- focused-spec:id=PH-23.bash-mcp-denial -->
#### Scenario: Unavailable Bash MCP routes do not execute a tool
- **WHEN** an invocation is outside the active Bash call, stale, targets a disabled, hidden or excluded MCP tool, or is denied by a Pi hook
- **THEN** the shell command exits nonzero and the target server does not receive a tool call

<!-- focused-spec:id=PH-23.bash-mcp-diagnostics -->
#### Scenario: Bash MCP outcomes are visible in opt-in local diagnostics
- **WHEN** a permitted call succeeds and another call is denied
- **THEN** opted-in stderr contains correlated span, count, latency and outcome log without command, server name or payload, and diagnostics-off execution emits no such signals
