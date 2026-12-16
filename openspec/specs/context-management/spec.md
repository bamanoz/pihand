# context-management Specification

## Purpose
Let the model edit its projected conversation while retaining raw session history and Pi’s native compaction safeguards.

## Requirements

### Requirement: PH-06 · Replace
Committed targeted replacements MUST change only the selected projected result.

#### Scenario: Replace contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

A model can edit just one earlier projected tool result in the transcript. The accepted revision changes its content under the original tool-call ID, while the other projected messages and the original branch stay intact.

<!-- focused-spec:id=PH-06.replace-result -->
#### Scenario: Replacement persists only in the selected projected result
- **WHEN** a successful model invocation changes just the content of an earlier result in the writable transcript
- **THEN** the next request and a reopened session show only that change to the editable prefix, under the same tool-call ID and without rewriting raw history

### Requirement: PH-07 · Checkpoint
A model-written summary MUST be able to replace the earlier editable prefix without deleting its original history or requiring a summarization call for the edit itself.

#### Scenario: Checkpoint contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

A model can replace the editable array with its own summary, without a dedicated checkpoint tool or a provider summarization call for the edit itself. Only a successful invocation can submit the candidate; normal validation and acceptance still apply.

<!-- focused-spec:id=PH-07.checkpoint-file -->
#### Scenario: Checkpoint replaces the earlier request prefix
- **WHEN** a successful model invocation replaces the editable transcript messages with a model-authored summary carrying forward the task and constraints
- **THEN** the next ordinary request and reopened branch use the summary in place of the old prefix, preserve the current tail, and retain the original branch as raw history

### Requirement: PH-08 · Reject invalid edits
Invalid or abandoned context edits MUST NOT commit.

#### Scenario: Reject invalid edits contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Malformed or stale edits, invalid or incomplete tool groups, and edits from failed or aborted invocations leave the accepted projection unchanged. Raw history and sibling branches are preserved.

<!-- focused-spec:id=PH-08.invalid-edits -->
#### Scenario: Rejected edits preserve the prior projection
- **WHEN** a model invocation leaves an invalid transcript edit or its JavaScript Codemode cell writes the file and fails
- **THEN** no edit commits, the model receives a bounded rejection or invocation failure, and the raw history, sibling branch and tool pairings stay unchanged

<!-- focused-spec:id=PH-08.python-transaction -->
#### Scenario: A Python edit commits only after parent success
- **WHEN** Python first writes a valid replacement and fails, then writes a valid replacement and succeeds
- **THEN** only the successful edit is visible and persisted

### Requirement: PH-09 · Native safety net

Pilcrow MUST delegate automatic threshold compaction and context overflow recovery to Pi, honoring the effective native settings and defaults without overriding them or adding a separate compaction or recovery policy. Manual compaction MUST remain available under Pi’s normal rules. Native compaction MUST continue to consume the working projection specified by PH-25.

#### Scenario: Native safety net contract
- **WHEN** Pi evaluates the current working projection or receives a provider context overflow
- **THEN** its native settings and compaction policy govern the outcome without a Pilcrow override or separate recovery path

<!-- focused-spec:id=PH-09.native-threshold-policy -->
#### Scenario: Native threshold compaction follows the effective setting
- **WHEN** a session with compactable history crosses the native Pi threshold, with `compaction.enabled` unset or explicitly `false`
- **THEN** Pi can automatically compact the history at its enabled default and does not trigger threshold compaction when the setting is `false`

<!-- focused-spec:id=PH-09.native-overflow-policy -->
#### Scenario: Pi handles an explicit context overflow
- **WHEN** the provider rejects a request with `context_length_exceeded` for a session with compactable history, with `compaction.enabled` unset or explicitly `false`
- **THEN** at its enabled default, Pi can compact and retry the failed turn once; a repeated overflow ends recovery. With `false`, the overflow does not trigger automatic compaction or a recovery retry. A recovery summary can itself take multiple provider requests.

<!-- focused-spec:id=PH-09.manual-compact-while-off -->
#### Scenario: Manual compaction remains available when automatic compaction is off
- **WHEN** the user requests native manual compaction with `compaction.enabled` set to `false` and the history is compactable
- **THEN** Pi can compact the history without enabling either automatic path

### Requirement: PH-25 · Freely editable working transcript

Pilcrow MUST expose the same writable working conversation to model Bash and both Codemode languages. Model edits MUST be able to replace, remove, reorder and insert conversation messages without rewriting the original session, executing historical tools, altering system instructions or declaring another provider tool. Ordinary requests, recovery, branch selection, compaction and reopen MUST consume the same accepted working projection.

<!-- focused-spec:id=PH-25.bash-rewrite -->
#### Scenario: Bash rewrites the whole working conversation by editing one file
- **WHEN** a model in Bash with Codemode excluded edits its invocation transcript JSON to change a user message, remove an old tool batch, reorder existing messages and insert new ones
- **THEN** the next ordinary request automatically uses that replacement in the new order, retains the complete current response and tool batch and Pi-owned prompt and tools, and does not execute edited historical calls or rewrite original entries

<!-- focused-spec:id=PH-25.codemode-parity -->
#### Scenario: Codemode uses the same writable transcript
- **WHEN** a model-issued JavaScript or Python cell calls `await context_path()` or accesses the transcript through a permitted nested `sh()`
- **THEN** direct editing works without Bash, nested `sh()` sees that cell's file through `PILCROW_CONTEXT_FILE`, and the same format, editable scope and automatic adoption apply

<!-- focused-spec:id=PH-25.replay-compaction -->
#### Scenario: Accepted revisions survive resume and feed compaction
- **WHEN** a rewritten branch is reopened and compacted or selected through native branch navigation
- **THEN** accepted changes are present in that branch's working projection and summary input, original and sibling history remain intact, and new raw messages follow the revised prefix

<!-- focused-spec:id=PH-25.stock-resume -->
#### Scenario: Stock Pi continues the accepted branch from the same native files
- **WHEN** a PH-25 session finishes and a compatible unmodified Pi CLI opens that same session file using the same profile without Pilcrow extensions
- **THEN** Pi continues the accepted edited conversation in its saved order, writes a follow-up to the same native JSONL, and needs no migration, private session entry semantics, extra persistent file or altered configuration format

<!-- focused-spec:id=PH-25.denial -->
#### Scenario: Bad or unauthorized file edits are not adopted
- **WHEN** file contents are invalid, oversized, stale or break tool pairing, file access is denied, the editing invocation fails or is cancelled, or multiple edits conflict
- **THEN** no candidate is adopted and the prior projection remains intact; neither a stale file, the user `!` shell nor a separate terminal gains a live edit path

<!-- focused-spec:id=PH-25.rollback -->
#### Scenario: A provider history rejection restores the last accepted context
- **WHEN** a trial revision is rejected as invalid history before its response can dispatch tools
- **THEN** the next attempt uses the last accepted revision plus the same intact tail, retries at most once without replaying tools, and neither the rejected revision nor speculative compaction becomes accepted or reappears after reopen

<!-- focused-spec:id=PH-25.edit-feedback -->
#### Scenario: The model is told when a transcript conflict or rollback occurs
- **WHEN** more than one successful invocation submits a conflicting edit in one tool batch, or the provider rejects trial history and Pilcrow restores the last accepted revision for its native continuation
- **THEN** the next ordinary request carries one concise outcome notice after the complete tool batch: no edit was accepted due to conflict and any retry should use one editing invocation, or the earlier context was restored after provider rejection. Neither notice contains provider error text, paths, identifiers, or transcript contents. Notices are not in the system prompt, persistent history, or editable file, and are not repeated on subsequent ordinary requests. Other outcomes do not emit these notices.

<!-- focused-spec:id=PH-25.terminal-notice -->
#### Scenario: An accepted rewrite is marked in the interactive chat
- **WHEN** a working transcript rewrite is accepted in the interactive terminal
- **THEN** pc shows one content-free acceptance notice without rewriting already displayed messages; neither a failed rewrite nor a headless launch shows this notice, and it does not enter the model context or session file

<!-- focused-spec:id=PH-25.crash-cleanup -->
#### Scenario: Startup cleans up confirmed abandoned private drafts
- **WHEN** pc starts or creates a replacement runtime and finds a marked private editable draft or publication stage in the Pilcrow namespace whose same-boot owner is confirmed dead
- **THEN** pc removes the abandoned file and its temporary directory without touching live, ambiguous, unmarked or symlinked items or the canonical session. New artifacts use the `pilcrow-transcript-` or `.pilcrow-revision-` prefix with the `.pilcrow-owner-v1` marker. Artifacts of older versions in the former namespace are not scanned or removed; opt-in diagnostics report the cleanup outcome and timing without private contents

<!-- focused-spec:id=PH-25.diagnostics -->
#### Scenario: Transcript outcomes are observable without contents
- **WHEN** a revision is accepted, denied or rolled back with diagnostics enabled
- **THEN** local stderr reports correlated edit span, count, duration and outcome log without transcript data or identifiers, and diagnostics-off execution emits none of those signals

<!-- focused-spec:id=PH-25.context-env-compat -->
#### Scenario: The canonical Bash context path is invocation-local
- **WHEN** an eligible direct or nested model Bash invocation receives an editable file
- **THEN** only `PILCROW_CONTEXT_FILE` is supplied by Pilcrow, it points to that invocation's file and is unavailable in ineligible Bash, and ambient spoofed values cannot grant context access
