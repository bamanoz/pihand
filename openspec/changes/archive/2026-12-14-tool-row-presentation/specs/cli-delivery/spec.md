## ADDED Requirements

### Requirement: PH-32 · Tool row presentation in the bundled Pilcrow themes
Interactive pc MUST distinguish ordinary tool calls, model Bash commands and Codemode cells by their presentation without changing execution or results.

<!-- focused-spec:id=PH-32.native-tool-title -->
#### Scenario: Native tool headers use unadorned orange names
- **WHEN** a tool without a specialized Pilcrow presentation uses Pi's built-in or fallback call header under either bundled Pilcrow theme
- **THEN** the name is bold and uses the theme's orange accent without a Pilcrow-added leading bar; native arguments, output and expansion remain intact, other themes retain their colors, and custom renderer layout remains authoritative

<!-- focused-spec:id=PH-32.bash-terminal-row -->
#### Scenario: Model Bash shows a theme-matched terminal excerpt
- **WHEN** the default interactive model Bash renderer is used under either bundled Pilcrow theme
- **THEN** a single bold `user@short-host:cwd$` prompt introduces the neutral command, using the display user, OS short hostname and full invocation working directory. The trailing `$` is fixed for all accounts and platforms and does not indicate privilege. The path is `~` at home, `~` followed by the native separator and relative path below home, and absolute elsewhere. At narrow widths the prompt wraps without eliding path components. The row uses the terminal's configured font on a flat pure black background under `pilcrow-dark` or pure white under `pilcrow-light`, covering the command and result but not the surrounding chat. The background and bold prompt stay fixed across pending, success and failure: pure white text for the prompt on black and pure black for the prompt on white. Only the completion outcome label receives an outcome-dependent accent. Native output, useful exit or error details, timing and expansion remain available, with no separate Bash header

<!-- focused-spec:id=PH-32.bash-completion-footer -->
#### Scenario: Bash concludes with a single footer after its output
- **WHEN** a bundled-theme model Bash call finishes under the default renderer
- **THEN** one final footer after output and truncation details, with one blank row after the last visible output or detail and no divider, shows the configured timeout if present and valid, the measured duration if available, and one actual outcome: Succeeded, Failed, Timed out or Cancelled. It does not duplicate the timeout on the command line or the timer or outcome elsewhere in the UI; native stdout, stderr and actionable error details are retained. No final status is shown on a running call

<!-- focused-spec:id=PH-32.bash-stream-cursor -->
#### Scenario: Bash marks incoming command text while its arguments stream
- **WHEN** the default interactive Bash renderer in either bundled Pilcrow theme receives a visible partial command from Pi
- **THEN** a one-cell block in the same foreground color as the prompt follows the received text and disappears when arguments finish, execution begins, or the row is no longer live. No fabricated characters, input delays, editor cursor changes or persistent cursor are introduced

<!-- focused-spec:id=PH-32.codemode-cell -->
#### Scenario: Codemode presents a read-only editor pane
- **WHEN** the default interactive Codemode renderer is used under either bundled Pilcrow theme
- **THEN** the syntax-highlighted source uses a muted logical-line gutter (continuations align with the source column and have no line number) and a source status line with the bold orange tool name, language tag and optional title, plus source line count if it fits. Source, result and timing use the same panel background and outer padding; the source status line retains its contrasting background and existing typography. Actual output or cell error appears immediately below the source status line without line numbers, a generated label, a divider or a separate surface; elapsed time and native expansion are preserved. Tool calls are ordinary code, with no generated activity list or per-call UI in compact, expanded, live or reopened views. Syntax colors are independent of outcome, with no red/green accents in the source. The pane adds no editing mode or keybindings.

<!-- focused-spec:id=PH-32.codemode-stream-cursor -->
#### Scenario: Codemode marks streamed source through a soft wrap
- **WHEN** visible partial Codemode source arrives under a bundled Pilcrow theme
- **THEN** a single neutral block caret follows the received text, including onto an unnumbered continuation when it wraps, and disappears when arguments finish, execution begins or the row is no longer live. No fabricated input, extra delay, editable cursor or persisted caret is introduced

<!-- focused-spec:id=PH-32.codemode-completion-footer -->
#### Scenario: Codemode concludes with a single cell outcome after its output
- **WHEN** a bundled-theme Codemode cell finishes under the default renderer
- **THEN** a footer on the same panel background follows any output or error (or the source status line if there is no result text), separated by one blank row with no divider, shows the measured duration if available and one actual cell outcome: Succeeded, Failed, Timed out or Cancelled. The outcome label alone receives the same semantic accent as Bash. There is no final outcome while the cell is running, and a caught nested error does not mark a successful cell as failed

<!-- focused-spec:id=PH-32.presentation-diagnostics -->
#### Scenario: Owned tool presentation is observable without logging user content
- **WHEN** an owned model Bash or Codemode row first resolves its renderer with Pilcrow diagnostics opted in
- **THEN** a bounded and correlated span, count, duration and completion log distinguish bundled, native and applicable fallback presentation without capturing source, arguments, titles, output, paths or theme names; the observation is silent in noninteractive mode or without opt-in
