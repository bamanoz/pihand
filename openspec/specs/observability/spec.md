# observability Specification

## Purpose
Provide a request-local context meter and opt-in local structured diagnostics without exporting user content.

## Requirements

### Requirement: PH-10 · In-context meter
Ordinary provider requests MUST carry one current meter, outside persisted history.

#### Scenario: In-context meter contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

After a completed turn and before the next ordinary provider request, deliver exactly one current meter in the model input: completed-turn count, context tokens/window when available, cumulative input/output/cached tokens for the session, cost when known, and elapsed time. Counters survive reopen via Pi's session accounting; elapsed time measures the current run with a monotonic clock. When Pi cannot estimate context just after compaction, or cost is unavailable, mark the value unknown rather than giving a false zero. Do not accumulate meter lines in provider context or write them into the conversation history. The meter is not a TUI-only indicator.

#### Scenario: Each ordinary request carries one fresh meter
- **WHEN** an ordinary provider request follows a completed turn
- **THEN** the request gets one current meter, which is not written to session history

### Requirement: PH-11 · Local observation
Opt-in local diagnostics MUST correlate outcomes without logging protected contents.

#### Scenario: Local observation contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

With `PILCROW_DIAGNOSTICS=1`, stderr contains structured local observations for `pilcrow.run`, `provider.turn`, `context.edit`, `context.compact`, `tool.denial`, `extension.profile_check`, `eval.run`, and `bash.run`. A successful context edit, invalid-target denial, and Bash or Eval completion each emit a correlated span, outcome count, latency and structured log under the run ID. The metric names are `pilcrow_operations_total` and `pilcrow_operation_duration_ms`. Each profile resolution reports effective `codemode_mode` (`on` or `only`), `codemode_active` and `bash_direct` using closed fields. A direct call denied by `only` emits `tool.denial` with reason `direct_call`. Worker outcomes use closed reason labels for timeout, cancellation, nonzero exit and runtime failure. `eval.run` signals carry the closed `language` label `js` or `py`. Diagnostics exclude prompts, worker logs, source, commands, arguments, results, paths, credentials and raw provider errors. The operator controls stderr retention. With diagnostics off, Pilcrow emits no diagnostic events; it does not export telemetry.

<!-- focused-spec:id=PH-11.eval-diagnostics -->
#### Scenario: Opt-in Eval observations are correlated and omit cell content
- **WHEN** an Eval succeeds and another times out with diagnostics enabled
- **THEN** the span, outcome count, duration and completion log correlate without exposing the contents, and disabled diagnostics stay silent

<!-- focused-spec:id=PH-11.codemode-loadout -->
#### Scenario: Codemode visibility and denied calls are locally observable
- **WHEN** diagnostics are enabled for a session in `only` mode that executes a nested Bash call and rejects a hidden direct Bash call
- **THEN** stderr contains correlated structured profile mode, successful nested execution and denial observations with outcomes and timings, without command or result contents

<!-- focused-spec:id=PH-11.diagnostics-rename -->
#### Scenario: The diagnostic opt-in controls local structured output
- **WHEN** a CLI run receives `PILCROW_DIAGNOSTICS=1`, or runs with only the former opt-in variable or with canonical diagnostics disabled
- **THEN** only the canonical opt-in produces diagnostics, and its correlated run and metrics use the Pilcrow identifiers without emitting former identifiers
