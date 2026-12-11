# context-management Specification

## Purpose
Let the model edit its projected conversation while retaining raw session history and Pi’s native compaction safeguards.

## Requirements

### Requirement: PH-06 · Replace
Committed replacements MUST change only the selected projected result.

#### Scenario: Replace contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

The model can list prior projected Bash and Codemode results and replace one by its session entry ID through `context_memory` inside `codemode`. Existing historical result IDs remain valid. Only after the parent Codemode succeeds does the replacement appear in the next ordinary request and after reopen under the original tool-call ID. Raw history and other messages are unchanged.

<!-- focused-spec:id=PH-06.replace-result -->
#### Scenario: Replacement persists only in the selected projected result
- **WHEN** a successful Codemode replaces an earlier Bash result by entry ID
- **THEN** the next request and a reopened session show the replacement under the same tool-call ID without rewriting raw history

### Requirement: PH-07 · Checkpoint
Committed checkpoints MUST replace the earlier projected history without deleting it.

#### Scenario: Checkpoint contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

The model can supply a checkpoint through `context_memory` inside `codemode`. After the parent Codemode succeeds, the next ordinary request carries the checkpoint instead of the earlier prefix without a separate summarization request. The checkpoint survives reopening; old entries remain in raw history. The prompt tells the model to retain the current task and constraints because the original user message is not separately sent.

#### Scenario: Checkpoint replaces the earlier request prefix
- **WHEN** a successful Codemode submits a checkpoint
- **THEN** the following requests use the checkpoint, including after reopen, while raw session history stays intact

### Requirement: PH-08 · Reject invalid edits
Invalid or abandoned context edits MUST NOT commit.

#### Scenario: Reject invalid edits contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

An ineligible target, blank replacement or checkpoint, direct call to `context_memory`, or failed or aborted requesting Codemode cannot commit an edit. A rejected operation reports a tool error. Subsequent requests retain the prior projection; raw history and sibling branches are unchanged and tool call/result pairing remains valid.

<!-- focused-spec:id=PH-08.invalid-edits -->
#### Scenario: Rejected edits preserve the prior projection
- **WHEN** an invalid edit is attempted or the requesting JavaScript Codemode fails
- **THEN** no edit commits and the raw history and sibling branch stay unchanged

<!-- focused-spec:id=PH-08.python-transaction -->
#### Scenario: A Python edit commits only after parent success
- **WHEN** Python first stages a replacement and fails, then stages a replacement and succeeds
- **THEN** only the successful edit is visible and persisted

### Requirement: PH-09 · Native safety net
Pi’s native context compaction and overflow recovery MUST remain enabled.

#### Scenario: Native safety net contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given a session near its context threshold, Pi's native threshold compaction still works. Given the provider's explicit `context_length_exceeded` error and a compactable history, Pi can compact and retry the run once; a repeated overflow terminates that recovery. No pihand mechanism disables or replaces these safeguards. Pi's recovery summary may itself take multiple provider requests.

#### Scenario: Pi handles an explicit context overflow
- **WHEN** the provider rejects a request for context length and the history is compactable
- **THEN** Pi can compact and retry once, and a repeated overflow terminates that recovery
