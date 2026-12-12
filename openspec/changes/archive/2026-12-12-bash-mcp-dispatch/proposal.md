## Why

pihand follows Freehand's small model-facing toolset while keeping Pi's familiar interface and configuration. Today a shell pipeline cannot invoke a tool on the MCP connection Pi already opened. An independent client can require a second sign-in and does not use Pi's tool dispatch policy.

## What Changes

- Keep Bash and Codemode as the default model tools. Make permitted MCP tools available from the active Bash tool without a launch flag or a new model tool declaration. Existing Pi tool selection, project trust and MCP exposure still govern availability.
- Inside an eligible Bash call, provide `ph mcp tools <server> [<tool>]` and `ph mcp call <server> <tool> '<JSON object>'`. Use the live Pi session's MCP tool dispatch, not independent CLI authentication or a new connection.
- Advertise this shell route only when available; discover schemas on demand. Outside an eligible Bash call the new subcommands fail closed; existing MCP subcommands remain unchanged. List the two commands and their session requirement in `ph mcp --help`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `model-interface`: add PH-23 for optional Bash-to-MCP dispatch without changing PH-04 or PH-05 defaults.

## Impact

Plan only. Affects `bin/pihand.ts`, `src/extension.ts`, `src/omp-protocol.ts`, `src/omp-worker.ts`, a new `src/bash-mcp.ts`, `docs/usage.md`, and local tests/evidence. No Pi fork, new dependency, real MCP access, profile migration, or publication.
