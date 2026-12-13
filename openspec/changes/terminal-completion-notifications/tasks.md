# Tasks

## 1. Implement after approval

- [ ] Add `src/completion-notification.ts` for transport selection and best-effort dispatch; wire `src/extension.ts` to send only from `agent_settled` for a normal current-run assistant result. Extend `src/diagnostics.ts` for local `notification.dispatch`. Document the terminal and multiplexer matrix, opt-outs and delivery limits in `docs/usage.md`.
- [ ] Add `test/completion-notification.test.ts` using `test/fixture-provider.ts`. Control the local provider, not the settlement decision. Collect raw PTY bytes; use fixture synchronization instead of timing to distinguish intermediate and settled output. Exercise actual selection/formatting with PTY bytes and isolated helper stubs. Use the real routing helper’s platform/TTY/write boundary to cover Linux-only paths on other hosts and inject write failure; do not reimplement routing in fixtures. Do not edit the fixture runner/configuration or require a real provider.

## 2. Enroll and verify

After approval add these exact bindings to `.focused-spec/evidence.yaml` under `terminal-completion-notifications`:

| Scenario ID | Exact reference |
| --- | --- |
| `PH-21.settled-dispatch` | `node-test::test/completion-notification.test.ts::PH-21 notifies once after the interactive run settles` |
| `PH-21.terminal-route` | `node-test::test/completion-notification.test.ts::PH-21 selects OSC 9 OSC 99 or BEL for the terminal` |
| `PH-21.mux-route` | `node-test::test/completion-notification.test.ts::PH-21 routes multiplexer notifications with fallback` |
| `PH-21.desktop-route` | `node-test::test/completion-notification.test.ts::PH-21 delivers best effort Linux desktop fallback for BEL` |
| `PH-21.unfinished-no-dispatch` | `node-test::test/completion-notification.test.ts::PH-21 does not notify on cancellation or terminal error` |
| `PH-21.notification-gates` | `node-test::test/completion-notification.test.ts::PH-21 suppresses opt-out and noninteractive notifications` |
| `PH-11.notification-dispatch` | `node-test::test/completion-notification.test.ts::PH-11 observes notification dispatch without leaking content` |

- [ ] Also bind the carried, unchanged `PH-11.eval-diagnostics` and `PH-11.codemode-loadout` occurrences to their exact existing `current` references in the working scope; preserve all existing `current` bindings untouched before archive.
- [ ] Acquire Focused Spec verification guidance. Check disk space and own/clean disposable fixtures in CC. Run `npm run spec:validate` (use target-scoped strict checks if independently pending changes block the full result), build, run the exact working scope with `npm exec -- focused-spec run --root . --scope terminal-completion-notifications`, then run `npm test`. In reversible isolated changes, dispatch at `turn_end`, let an error/abort pass, select the wrong terminal protocol, omit the tmux wrapper/BEL, skip the Linux fallback, bypass opt-out or mode check independently, and drop failure observation; verify the corresponding exact assertions fail and restore exact source and outputs. Include a continuation/reload check before claiming zero replay. Check real Ghostty and disposable tmux as described in the design and record actual observations separately from PTY/helper stubs.
- [ ] Record evidence and limitations in `verification.md`. Once eligible, archive through OpenSpec, moving this directory under `openspec/changes/archive/` and updating `openspec/specs/cli-delivery/spec.md` and `openspec/specs/observability/spec.md`. Remove the working-scope registry rows and add the seven new exact bindings to `current`; retain the two pre-existing `current` PH-11 bindings without duplication. Validate and execute final-scope evidence (`npm run spec:validate` and `npm run spec:verify`); distinguish unrelated failures. Leave a CC handoff; no installation or release.
