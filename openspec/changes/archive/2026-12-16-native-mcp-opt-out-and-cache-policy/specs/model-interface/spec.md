## ADDED Requirements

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
