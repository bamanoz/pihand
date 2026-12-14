## MODIFIED Requirements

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
