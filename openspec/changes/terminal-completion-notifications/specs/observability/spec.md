## MODIFIED Requirements

### Requirement: PH-11 · Local observation
Opt-in local diagnostics MUST correlate outcomes without logging protected contents.

#### Scenario: Local observation contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

With `PIHAND_DIAGNOSTICS=1`, stderr contains structured local observations for `pihand.run`, `provider.turn`, `context.edit`, `context.compact`, `tool.denial`, `extension.profile_check`, `eval.run`, `bash.run`, and `notification.dispatch`. A successful context edit, invalid-target denial, and Bash or Eval completion each emit a correlated span, outcome count, latency and structured log under the run ID. Each profile resolution reports effective `codemode_mode` (`on` or `only`), `codemode_active` and `bash_direct` using closed fields. A direct call denied by `only` emits `tool.denial` with reason `direct_call`. Worker outcomes use closed reason labels for timeout, cancellation, nonzero exit and runtime failure. `eval.run` signals carry the closed `language` label `js` or `py`. Diagnostics exclude prompts, worker logs, source, commands, arguments, results, paths, credentials and raw provider errors. The operator controls stderr retention. With diagnostics off, pihand emits no diagnostic events; it does not export telemetry. The `notification.dispatch`, `notification.terminal_write`, and `notification.helper_spawn` operations use correlated spans, outcome counts, latencies and structured completion logs. Terminal or helper failures use the closed reasons `terminal_write_failed`, `notification_helper_unavailable`, and `notification_helper_spawn_failed`. Successful writing or spawning means dispatch, not confirmed banner delivery. No notification operation is recorded when dispatch was not attempted.

<!-- focused-spec:id=PH-11.eval-diagnostics -->
#### Scenario: Opt-in Eval observations are correlated and omit cell content
- **WHEN** an Eval succeeds and another times out with diagnostics enabled
- **THEN** the span, outcome count, duration and completion log correlate without exposing the contents, and disabled diagnostics stay silent

<!-- focused-spec:id=PH-11.codemode-loadout -->
#### Scenario: Codemode visibility and denied calls are locally observable
- **WHEN** diagnostics are enabled for a session in `only` mode that executes a nested Bash call and rejects a hidden direct Bash call
- **THEN** stderr contains correlated structured profile mode, successful nested execution and denial observations with outcomes and timings, without command or result contents

<!-- focused-spec:id=PH-11.notification-dispatch -->
#### Scenario: Notification writes and failures are observable without protected data
- **WHEN** opt-in diagnostics cover successful notification dispatch, a controlled terminal write failure, and a helper that cannot start
- **THEN** dispatch and its attempted write or spawn emit correlated local spans, outcome counts, latencies and completion logs without protected data, and diagnostics are silent when disabled
