## ADDED Requirements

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
