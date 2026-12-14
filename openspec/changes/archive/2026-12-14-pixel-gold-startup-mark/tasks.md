## 1. Implement after plan approval

- [x] Verify the actual source launcher resolves locked Pi 1.10.0 before running product checks; preserve existing artifacts and settings.
- [x] Add independent native PTY expectations and change-scope evidence per `evidence-plan.md`.
- [x] Implement the one-shot header sweep and stop/fallback handling; preserve the native startup layout and hints.
- [x] Add the native working indicator default and base Bash/Codemode render styling with extension precedence.
- [x] Add and verify opt-in diagnostics without per-frame output or exposed content.

## 2. Verify and reconcile

- [x] Verify both Pi renderer modes, dark/light, indexed, Apple Terminal fallback, quiet, fast exit, user extension precedence across rebind, native hints/expand, and clean headless output. Observe the actual product in Ghostty.
- [x] Run `npm run spec:validate`, `npm run spec:verify`, and `npm test` against a source build with `PILCROW_BIN` unset. Check reversible regressions and restore exactly. Record unsupported or skipped evidence separately.
- [x] Migrate evidence into the surviving scope when archiving. The release gate reruns strict validation and aggregate evidence against the archived specifications.

Apply verification: Pi agent and TUI 1.10.0, Bun 1.4.4, macOS arm64; regular and fullscreen PTY checks passed. Ghostty 1.3.1 displayed the actual dark sweep, stable dark/light ramps, native working row, and Bash/Codemode presentation. Strict evidence passed 65/65; `npm test -- --test-concurrency=2` passed 85 with one Windows ConPTY skip. Reversible probes ran against a separate source copy and PH-02 passed there after restoration. Apple Terminal fallback was exercised via `TERM_PROGRAM=Apple_Terminal` in a macOS PTY, not the Terminal.app UI. No archive, install, or publication.
