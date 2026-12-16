## Why

Pilcrow currently rejects Pi’s native `--no-mcp` flag, forces cache warming off, and forces automatic compaction on. Restore native user controls without replacing Pi’s runtime or changing how the model’s tools are selected.

## What Changes

- Support `pc --no-mcp` with Pi’s native one-launch meaning: disable built-in MCP connections, tools and `/mcp`, including the MCP route through Bash and Codemode.
- Honor Pi’s native `cacheWarming` profile setting, including the pinned Pi default when unset.
- Delegate threshold compaction and overflow recovery entirely to Pi. Honor Pi’s effective `compaction.enabled`, including its default and an explicit opt-out; preserve manual `/compact` and native compaction over the edited working context.
- Preserve the existing MCP default (`codemode`, reachable through permitted nested calls in Codemode and Bash), native explicit exposures and tool selection. No automatic promotion to direct MCP when Bash and Codemode are both unavailable and no new routing setting.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `model-interface`: native MCP opt-out when launching a working session.
- `cli-delivery`: native profile control for cache warming.
- `context-management`: revise PH-09 so Pi owns automatic compaction and overflow-recovery policy.

## Impact

`bin/pilcrow.ts`, `src/startup/session-runtime.ts`, `src/startup/profile-settings.ts`, user and compatibility documentation, and local integration tests. Other rejected flags, the Pi pin, ordinary prompt caching, and the transcript-editing contract are out of scope. This proposal does not authorize implementation.
