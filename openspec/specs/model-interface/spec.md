# model-interface Specification

## Purpose
Expose the Freehand-style prompt and callable tools through Pi while keeping the provider-visible tool loadout minimal.

## Requirements

### Requirement: PH-04 · Minimal prompt
The provider prompt MUST contain only the Pilcrow instructions and allowed Pi context and metadata.

#### Scenario: Minimal prompt contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given a new prompt, the model receives at most 200 words of Pilcrow-authored prose explaining autonomy, the active execution tools (`bash` and `codemode` in the default profile), nested tool discovery, context editing, the meter and completion by replying without a tool call. The prompt describes transcript editing in system instructions outside the editable conversation, including automatic adoption and preserving the task, constraints, key decisions, evidence, and next steps in a rewrite. It assigns the agent ownership of its approach and directs it to work accurately and efficiently. When editing is available, it also assigns the agent ownership of context and tells it to trim or summarize spent output after substantial steps before continuing. It explains how to use the request-local meter to monitor context. At completion it asks for the result and, when applicable, the artifact location. Only interactive terminal sessions include short progress guidance in the user’s language; print, JSON, and RPC do not. It advertises only currently eligible access routes and never advertises the former `context_memory` callable. Pi's stock instructions and undiscovered workspace text are absent. Pi-discovered `AGENTS.md` or `CLAUDE.md` files are included by default in native discovery order; `--no-context-files` opts out. Automatic prompt-template injection remains disabled. Discovered context files and Pi-generated tool, MCP, and skill metadata do not count toward the Pilcrow prose limit.

<!-- focused-spec:id=PH-04.context-files -->
#### Scenario: Project context uses Pi discovery and opt-out
- **WHEN** Pi discovers both profile and project instructions
- **THEN** the provider receives them in native order by default and neither when context files are disabled

<!-- focused-spec:id=PH-25.prompt-access -->
#### Scenario: The model sees only the available transcript access routes
- **WHEN** an ordinary request is built with Bash only, Codemode only, both, or neither route available, including after a rewrite and reopen
- **THEN** the system prompt explains how to use the meter and how to conclude in all cases; when at least one edit route is available, it also explains automatic adoption and carrying forward the task, constraints, key decisions, evidence, and next steps, advertises only the applicable access syntax (`PILCROW_CONTEXT_FILE` in eligible Bash, `await context_path()` in Codemode), and omits the editing instructions when neither route is available; neither the instructions nor a live path appears in the editable transcript

<!-- focused-spec:id=PH-04.interactive-progress -->
#### Scenario: Only interactive terminals receive progress guidance
- **WHEN** `pc` builds an ordinary request for a native interactive terminal, including one with no transcript tool available, or for print, JSON, or RPC mode
- **THEN** only the interactive prompt asks for a brief update before the first tool and at meaningful findings, changes of plan, or blockers; updates use the user’s language and accompany a tool call when work remains. Both interactive and headless prompts ask for the result and any applicable artifact location in a final tool-free reply, within the 200-word authored budget.

<!-- focused-spec:id=PH-04.task-agency -->
#### Scenario: The prompt gives the agent ownership of its approach
- **WHEN** an ordinary provider request is made with or without transcript editing tools
- **THEN** its system prompt directs the agent to take responsibility for the task and choose an accurate and efficient approach, without changing the existing workspace-authority boundary

<!-- focused-spec:id=PH-04.context-agency -->
#### Scenario: The prompt calls for proactive context maintenance when editing is available
- **WHEN** an ordinary provider request is made with Bash, Codemode, both, or neither as a transcript editing route
- **THEN** if editing is available, its system prompt gives the agent responsibility for keeping context focused and tells it to trim or summarize spent output after substantial steps before continuing; if editing is unavailable, the prompt omits that editing directive

### Requirement: PH-05 · Two declared tools
Pilcrow MUST honor native Pi tool selection and Codemode presentation, with a minimal default provider loadout and native policy for nested calls.

#### Scenario: Two declared tools contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

In a fresh profile without tool overrides or other direct tools, ordinary requests declare `bash` and `codemode`. Profile and trusted-project `defaultTools` use Pi's plain and modifier rules, based on the Pilcrow fallback; Pi CLI `--tools` and `--exclude-tools` keep native precedence and semantics. Codemode's `on` mode keeps active direct tools declared. `only` removes declared script-callable tools from provider requests but leaves them active for nested calls; active model-only tools do not become callable from code. Hidden direct calls cannot execute. Without active Codemode the mode does not change declarations; native MCP auto-activation follows `mcp.json` and cannot override a hard exclusion. Changes to mode take effect on native reload.

In either Codemode language, `await api()` lists callable tools, `await api(name)` describes a callable tool and input schema, and `await tool.name(args)` invokes it. Callable tools include active Bash and permitted Pi extension/MCP tools. The Codemode `context_path()` helper is not a tool and does not appear in tool discovery. Pilcrow no longer provides a `context_memory` callable or accepts its former actions. `sh()` uses the same Bash. `hidden`, excluded and `model-only` tools are not made script-callable; Codemode cannot call itself. Bridged calls retain Pi validation, hooks and access checks. Bash, JavaScript and Python run with local process authority. The bridge is not a sandbox and does not constrain direct filesystem or network access.

<!-- focused-spec:id=PH-05.python-tool-policy -->
#### Scenario: Python nested calls preserve Pi tool policy
- **WHEN** a Codemode cell calls permitted and hook-denied tools through the Python bridge
- **THEN** the permitted call runs and the denied call reports the policy failure without running

<!-- focused-spec:id=PH-05.native-default-tools -->
#### Scenario: Native selection resolves against Pilcrow defaults
- **WHEN** fresh sessions start with unset, plain, or modifier-only defaults in the profile and trusted project, with and without CLI selection
- **THEN** ordinary provider requests show the effective Pi selection starting from the Pilcrow fallback, and untrusted project values do not affect it

<!-- focused-spec:id=PH-05.codemode-presentation -->
#### Scenario: Only mode changes provider visibility without removing nested Bash
- **WHEN** the same isolated profile is run in `on` and `only`, and reloaded with the alternate setting
- **THEN** provider declarations follow the chosen mode, a hidden direct Bash call does not execute, and Codemode can still run the same Bash via `sh()`

<!-- focused-spec:id=PH-05.codemode-activation -->
#### Scenario: MCP auto-activation honors native configuration and exclusion
- **WHEN** a configured codemode-exposed MCP server connects with native auto-activation on, off, or with a CLI hard exclusion for Codemode
- **THEN** the first case can run the Pilcrow replacement and bridge an MCP tool; the other two do not advertise Codemode or its `context_path()` helper

<!-- focused-spec:id=PH-25.legacy-removal -->
#### Scenario: The former context tool is absent and cannot change history
- **WHEN** either Codemode language lists, describes or attempts to call the former `context_memory` tool in a standard profile
- **THEN** it is absent from the callable inventory, description and invocation fail as unavailable, and no context edit is committed through it

### Requirement: PH-23 · Bash access to session MCP

Pilcrow MUST preserve its model-visible defaults and offer a shell interface to permitted tools on the live Pi MCP session whenever Bash can invoke them, without a separate opt-in. The shell interface MUST NOT change MCP tool visibility, connect a second client, or bypass native dispatcher validation, policy and hooks.

#### Scenario: MCP help identifies session-only commands
- **WHEN** a caller requests `pc mcp --help` outside an active Bash invocation
- **THEN** help lists existing MCP management and authentication commands plus `tools` and `call`, using the `pc` command name and explaining the active Bash requirement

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

### Requirement: PH-38 · Native MCP opt-out

`pc` MUST honor `--no-mcp` as a one-invocation opt-out of Pi’s built-in MCP integration. It MUST NOT change persisted MCP configuration, disable independent extensions, or reinterpret tool exposure on runs without the flag.

<!-- focused-spec:id=PH-38.no-mcp-server -->
#### Scenario: A flagged run never starts built-in MCP servers
- **WHEN** a working `pc` invocation uses `--no-mcp` with a configured built-in MCP server
- **THEN** that server does not start or connect, and the built-in `/mcp` command and tool declarations are absent throughout the invocation, including after session replacement

<!-- focused-spec:id=PH-38.no-mcp-routes -->
#### Scenario: A flagged run has no built-in MCP route from Bash or Codemode
- **WHEN** a model in a working `pc --no-mcp` invocation tries to discover or invoke a configured built-in MCP tool via Bash or Codemode
- **THEN** neither route exposes or executes the tool, while both host tools remain available when selected
