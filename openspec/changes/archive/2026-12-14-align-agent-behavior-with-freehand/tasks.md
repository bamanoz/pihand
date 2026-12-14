# Tasks

## 1. Apply the approved prompt and test the provider request

- [x] 1.1 Change only the two authored strings in `src/profile/extension.ts` as specified in the design. Keep the existing route gates and native fallback; confirm the default interactive case remains within 200 authored words.
- [x] 1.2 Add the two exact loopback CLI cases in `test/context-transcript.test.ts` and the five exact change-scope bindings in `.focused-spec/evidence.yaml` as specified in the design. Run both `PH-04.task-agency` and `PH-04.context-agency` in this change scope after a fresh build. Do not edit the existing prompt/diagnostic cases.

## 2. Verify the approved working change

- [x] 2.1 Acquire the installed Focused Spec `verify` workflow. Unset `PILCROW_BIN`; run `npm run spec:validate`, `npm run spec:verify` and `npm test` from the Pilcrow checkout. Check the existing `PH-25.diagnostics` success, denial, rollback and opt-out observations at local stderr, and the prompt budget, route and launch-mode regressions. Treat skips, failed setup and unrelated baseline failures separately.
- [x] 2.2 Verify sensitivity of each new exact occurrence independently using the reversible prompt mutations in the design. Require the specified assertion failures, restore byte-for-byte, rebuild, and rerun both exact change-scope cases successfully. Record the observed limits (provider request only, not unprompted model compliance).

## Workflow follow-up

- After verified implementation, run `npm exec -- openspec archive align-agent-behavior-with-freehand` through OpenSpec. Reconcile `.focused-spec/evidence.yaml` exactly as in the design. Repeat strict validation and executable verification in the surviving current scope; confirm both exact new cases and preserve the existing three bindings. No npm publication, local launcher replacement, or live-model experiment is included.
