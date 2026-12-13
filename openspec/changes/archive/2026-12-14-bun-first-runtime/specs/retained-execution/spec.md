## ADDED Requirements

### Requirement: PH-27 · Retained Bash transport isolation
The Bun host MUST run model Bash in the agent process, including when that process is supervised; no separate model Bash worker is supported. Bash MUST NOT inherit pihand's or a supervising launcher's IPC channel environment; this protection is not a shell sandbox or a guarantee about unrelated descriptors or user-created variable values.

<!-- focused-spec:id=PH-27.ipc-environment -->
#### Scenario: A model Bash child cannot inherit launch IPC variables
- **WHEN** a direct or nested model Bash call starts in the Bun agent, including a supervised child or a fresh shell after timeout/cancellation
- **THEN** both launch IPC keys (NODE_CHANNEL_FD and NODE_CHANNEL_SERIALIZATION_MODE) are absent from initial shell state and from a normally spawned child, while legitimate inherited variables, ordinary retained shell mutations and invocation-scoped MCP/transcript access still work
- **AND** a real Node child on PATH completes successfully and its shell continuation runs once, without disturbing the live launcher IPC connection

<!-- focused-spec:id=PH-27.bash-lifecycle -->
#### Scenario: In-process Bash preserves the existing lifecycle
- **WHEN** direct and nested Bash commands run, time out, are cancelled or are interrupted by an orderly session replacement or CLI shutdown
- **THEN** calls retain state across ordinary success and nonzero exits, drop it on timeout/cancellation/replacement, and interrupt tracked active jobs without replaying calls or resetting an idle Bash because only an Eval kernel timed out
