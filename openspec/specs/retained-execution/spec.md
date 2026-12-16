# retained-execution Specification

## Purpose
Run retained Bash, JavaScript and Python with independent lifecycles and show Eval activity in the native Pi terminal UI.

## Requirements

### Requirement: PH-17 · Retained Bash
Direct and nested Bash calls MUST share the session’s retained shell.

#### Scenario: Retained Bash contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Direct `bash` and Codemode’s `sh()` and `tool.bash()` calls in a live session share one OMP Shell. `sh()` is awaited in JavaScript and synchronous in Python. Calls are serialized and retain variables, functions, aliases and options. Each command starts in the Pi session working directory; a `cd` affects only the current command. A normal nonzero exit reports its status without discarding the shell. Timeout or cancellation reports the outcome and the next call uses a fresh shell. Closing, switching or reopening a session does not restore process state from JSONL.

<!-- focused-spec:id=PH-17.shared-environment -->
#### Scenario: Bash and JavaScript sh share inherited-environment edits
- **WHEN** direct Bash changes inherited variables before JavaScript calls sh
- **THEN** sh sees the changes and its unset is visible to the next direct call

<!-- focused-spec:id=PH-17.timeout-reset -->
#### Scenario: Bash starts fresh after a timeout
- **WHEN** a deadline interrupts a running Bash command
- **THEN** it reports a timeout and the next Bash command cannot read the previous shell state

### Requirement: PH-18 · Retained Eval
Eval MUST provide retained JavaScript and Python execution and native Pi rendering.

#### Scenario: Retained Eval contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

`codemode({language, code, title?, timeout?})` accepts only `js` and `py`. The OMP runtimes both support top-level await, retained bindings across cells of the same language, and bounded text output. Python displays printed text and the final expression. Errors surface as failures and can retain partial output. JavaScript and Python state are independent. Timeout or cancellation discards the affected kernel; the next cell of that language starts fresh. An idle Bash worker retains its state; if the cell also had an active Bash command cancelled, PH-17 applies. Context survives reopening through Pi, not by serializing the kernels.
  - Pi’s TUI shows each model-issued Codemode call in one row with a language label, optional title, syntax-highlighted source, output and elapsed time. The compact view shows up to 10 visual lines of source and 5 visual lines of output; Pi’s native expand binding reveals more. Under the bundled Pilcrow themes the row follows the code-cell presentation in PH-32 without listing calls separately. Other themes retain the original `codemode · JavaScript` or `codemode · Python` header and nested tool activity view; when compact, it shows the latest 8 recorded calls with omission hints and native expansion.
  - Wherever the activity view is shown, live activity shows actual bridged calls by name and status (running, succeeded, failed or cancelled), with duration when known. Discovery through `api()` is not a call row. A failed nested call remains failed even if the outer cell catches it and succeeds. Timeout or cancellation finalizes outstanding entries. Display metadata retains at most the latest 64 calls and an omission count; it adds no nested payloads. On reopening, restore the stored output and available activity without replaying calls, rendering activity only where the theme permits; older results lacking display metadata still render source and output. Sanitization is display-only: the renderer does not rewrite the model-facing source or result text.

<!-- focused-spec:id=PH-18.js-renderer -->
#### Scenario: JavaScript Eval renders and restores native previews
- **WHEN** a JavaScript Eval runs nested tools and produces source and output exceeding the compact view while using a non-bundled theme
- **THEN** the row tracks their statuses, expands natively, and restores stored details and output after reopen without changing provider output

<!-- focused-spec:id=PH-18.js-cancel -->
#### Scenario: Escape finalizes live JavaScript activity
- **WHEN** the operator presses Escape during a nested JavaScript Eval call in a non-bundled theme
- **THEN** the row and retained details mark the pending call as cancelled

<!-- focused-spec:id=PH-18.python-state -->
#### Scenario: Python retains its own bindings and resets on timeout
- **WHEN** Python runs several cells and a cell times out while the JavaScript and Bash state is idle
- **THEN** Python gets a fresh kernel while prior JavaScript and Bash state remains available

<!-- focused-spec:id=PH-18.python-renderer -->
#### Scenario: Python Eval renders and restores native previews
- **WHEN** a Python Eval runs nested work in a non-bundled theme, renders source beyond the compact preview and the session is reopened
- **THEN** the Python row is highlighted and expandable and restores the recorded output; Escape finalizes newly cancelled activity

<!-- focused-spec:id=PH-18.python-reap -->
#### Scenario: Python timeout discards an unresponsive kernel
- **WHEN** a Python cell ignores interrupt and terminate during a timeout
- **THEN** the old interpreter is reaped and the next cell starts with fresh state

### Requirement: PH-27 · Retained Bash transport isolation
The Bun host MUST run model Bash in the agent process, including when that process is supervised; no separate model Bash worker is supported. Bash MUST NOT inherit Pilcrow's or a supervising launcher's IPC channel environment; this protection is not a shell sandbox or a guarantee about unrelated descriptors or user-created variable values.

<!-- focused-spec:id=PH-27.ipc-environment -->
#### Scenario: A model Bash child cannot inherit launch IPC variables
- **WHEN** a direct or nested model Bash call starts in the Bun agent, including a supervised child or a fresh shell after timeout/cancellation
- **THEN** both launch IPC keys (NODE_CHANNEL_FD and NODE_CHANNEL_SERIALIZATION_MODE) are absent from initial shell state and from a normally spawned child, while legitimate inherited variables, ordinary retained shell mutations and invocation-scoped MCP/transcript access still work
- **AND** a real Node child on PATH completes successfully and its shell continuation runs once, without disturbing the live launcher IPC connection

<!-- focused-spec:id=PH-27.bash-lifecycle -->
#### Scenario: In-process Bash preserves the existing lifecycle
- **WHEN** direct and nested Bash commands run, time out, are cancelled or are interrupted by an orderly session replacement or CLI shutdown
- **THEN** calls retain state across ordinary success and nonzero exits, drop it on timeout/cancellation/replacement, and interrupt tracked active jobs without replaying calls or resetting an idle Bash because only an Eval kernel timed out
