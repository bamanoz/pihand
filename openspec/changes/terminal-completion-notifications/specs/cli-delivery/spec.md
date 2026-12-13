## ADDED Requirements

### Requirement: PH-21 · Terminal completion notification

When an interactive agent run yields with a normal assistant result, pihand MUST dispatch one logical completion notification using the terminal, multiplexer, or desktop route. Notifications are enabled by default and carry only fixed product and completion text. This is a dispatch contract; it does not guarantee a visible banner, audible bell, or focus change.

<!-- focused-spec:id=PH-21.settled-dispatch -->
#### Scenario: Only a settled interactive run emits a completion notification
- **WHEN** an interactive run has an intermediate tool round and then finishes normally
- **THEN** ph dispatches no completion notification during the tool round and exactly one logical completion notification on settlement, without conversation data

<!-- focused-spec:id=PH-21.terminal-route -->
#### Scenario: The terminal's capability selects the notification protocol
- **WHEN** an eligible interactive run completes in an OSC 9 terminal, a basic OSC 99 terminal, or a BEL-only or unidentified terminal
- **THEN** ph emits the corresponding fixed OSC sequence or BEL, without assuming OSC support from color support or leaking inherited terminal markers across an identified direct terminal

<!-- focused-spec:id=PH-21.mux-route -->
#### Scenario: A multiplexer receives an adapted notification
- **WHEN** an eligible run completes within Herdr, cmux, tmux, or Zellij
- **THEN** ph tries the applicable OMP route in precedence order (validated Herdr pane, validated cmux surface, tmux passthrough plus BEL for OSC, Zellij OSC plus BEL or plain BEL), using the known underlying terminal profile or BEL fallback and falling through when a pane helper cannot start

<!-- focused-spec:id=PH-21.desktop-route -->
#### Scenario: Linux desktop fallback is best effort
- **WHEN** an eligible run uses the default BEL route on Linux and a session bus is discoverable
- **THEN** ph rings BEL and, unless `PI_NO_DESKTOP_NOTIFY=1`, attempts the fixed desktop notification using installed `notify-send` or `gdbus`, without blocking settlement or undoing the terminal notification if a helper is unavailable

<!-- focused-spec:id=PH-21.unfinished-no-dispatch -->
#### Scenario: Failed or cancelled runs are not announced as complete
- **WHEN** an interactive run ends in a terminal provider error or is cancelled
- **THEN** ph does not dispatch a completion notification

<!-- focused-spec:id=PH-21.notification-gates -->
#### Scenario: Opted-out and noninteractive modes remain silent
- **WHEN** a run completes normally with `PI_NOTIFICATIONS=off`, `0`, or `false`, without interactive stdin/stdout, or in print, JSON or RPC mode
- **THEN** ph emits no completion notification and does not query or start notification helpers
