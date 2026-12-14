## Reference and scope

The approved visual direction is option 1 in the CC terminal study `design/pilcrow-terminal-gold/directions.mjs`. It is a visual reference, not product code or a settings preset. Retain the current approved glyph mask, the subdued left stem and native startup hints. Only Pilcrow-owned presentation changes; preserve the active theme, input editor, chat renderer, footer, keybindings, and other settings. No images, global theme override, artificial startup delay, or settings writes.

## Startup header

Use the existing built-in-header adapter. In truecolor render the five-stop gold ramp and rotate no glyphs: animate foreground color across only occupied cells for about 720 ms. Use monotonic time and at most one frame request per 50 ms; invalidate the header before a non-forced Pi render request. Start only when the built-in mark is actually drawn, and settle into the approved static polish with no idle timer. Clear scheduling on TUI stop, init failure, capability loss or removal of the native header. Never restart on expand, reload, or session replacement. Use the existing flat amber on indexed color, the native wordmark fallback, and no new output or work for quiet or noninteractive sessions.

## Working indicator and tools

Use Pi's native working lifecycle and `WorkingIndicatorOptions` with fixed-width five-cell frames in truecolor and a single static frame in indexed color. Supply the Pilcrow indicator only as a default when Pi creates the working row; do not install an extension callback that wins by last-write or per-turn resets. Preserve the native message, pending/working distinctions, interrupt behavior, retry and compaction. Resolve colors from the active appearance without changing Pi's theme.

Style only the base TUI presentation of model `bash` and `codemode`, working through Pi's renderer composition and Codemode's existing display component. Keep native Bash detail/expansion, Codemode language/title, syntax-highlighted source, nested statuses and output, omission limits, restore from session, and all execution semantics. Gold is decorative; use text/symbols and theme success/error colors for outcome, not gold alone. Do not recolor unrelated MCP/native tools or change the user's manual Bash input. Noninteractive response output is unchanged.

## User extension precedence

`ctx.ui.setHeader` replaces the whole header. The mount-time built-in frame can be visible before extensions bind; once replaced, do not resurrect that header or keep its timer alive. `ctx.ui.setWorkingIndicator` must win, including a static frame or hidden indicator; the Pilcrow fallback must not override a user choice after startup/reload. Pi's `pi.registerToolRenderer` can override or delegate to the base Bash/Codemode renderer. Use that native precedence, not a global interceptor. Test after reload and session replacement without changing resource trust or requiring special plugin ordering.

## Local observability

Reuse opt-in stderr diagnostics. Record one `startup.brand` selection from first header build through animation completion or fallback/abort, not a signal per frame. Observe `pihand_operations_total` by outcome and `pihand_operation_duration_ms`; emit the corresponding span and `operation_finished` log. Use closed surface/branch values `sweep`, `indexed`, `wordmark`, `replaced`, `shutdown`, and `runtime_failure` where applicable. Use the existing run/operation identity, sharing the run ID with the interactive profile when available. Indicator and tool display have no separate background service: exercise their real signals through the TUI and reuse existing `provider.turn`, `bash.run`, and `eval.run` opt-in metrics/spans/logs for actual outcomes. Verify success and an applicable fallback or failure, and default silence. Do not log terminal content, theme names, extension identities, paths, command or tool payloads. Retention stays with the operator; no exporter.

## Evidence and apply boundary

Use `test/resume.test.ts` and the loopback provider fixtures. Keep existing PH-02 selector identities, assert dark and light ramps, after-settle stability, unchanged characters, native hints/expand, quiet, wordmark, indexed, early exit and native renderer modes. Test the live working row and its removal; use one Bash and one Codemode call with actual nested success/failure plus an unrelated control. Launch a real user extension and observe its replacement header, custom indicator, and renderer on initial startup and after reload; check settings bytes remain unchanged. Bind each delta occurrence in the change scope via `.focused-spec/evidence.yaml` after apply approval. See `evidence-plan.md`.

Prerequisite: the checkout's ignored `node_modules` resolved Pi 1.9.0 at planning time while manifest, lockfile, and installed `pc` select 1.10.0. Use the locked 1.10.0 source dependencies for implementation evidence; the standalone preview and installed baseline do not qualify the edited source. No build, dependency reconciliation, or product edits in planning.
