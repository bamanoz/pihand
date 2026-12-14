# Proposal

## Why

Freehand 0.1.5 explicitly gives the agent ownership of its approach and context and says why managing context helps. Pilcrow 0.4.0 explains the edit mechanism but leaves maintenance as a possibility rather than a responsibility, so completed output can stay in the working context until Pi compacts it.

## What Changes

- Give the agent explicit ownership of how it completes the task, with accuracy and efficiency as goals.
- When the agent can edit the conversation, explicitly give it responsibility for keeping context focused and tell it to trim or summarize spent output after substantial steps before continuing. This trigger is a Pilcrow addition, not a claim about Freehand.
- Keep existing workspace-authority, tool access, meter, interactive progress, final-reply, and 200-word constraints. No automatic editing, new tool, or compaction policy change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `model-interface`: Explicit task and context agency in the provider-visible PH-04 prompt.

## Impact

Only the authored prompt in `src/profile/extension.ts` changes at runtime. Verify the provider request at the real `pc` boundary with the existing isolated loopback fixture; evidence and archive paths are enumerated in the design. No dependencies, native session storage, tool contracts, public release, or prompt-text telemetry change.
