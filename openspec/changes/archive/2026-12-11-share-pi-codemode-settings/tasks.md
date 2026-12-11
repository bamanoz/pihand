## 1. Share Pi settings and tool registration

- [x] 1.1 In `bin/pihand.ts`, use the effective Pi settings (trusted project over profile and native modifiers) with the pihand fallback; delegate `--tools` and `--exclude-tools` to Pi. Do not accept unrelated overrides, change the selected profiles, or write settings. In `src/resume-hint.ts`, update the help label; keep the native resume hint. Verify the selection matrix in `test/codemode-settings.test.ts` and current CLI help in `test/cli.test.ts` (no source change to that test anticipated).
- [x] 1.2 In `src/extension.ts` and `src/eval.ts`, register the replacement as `codemode`, make registration honor Pi activation, apply `on`/`only` to actual provider declarations, enforce hidden direct denial, and adapt the model prompt to the available tools. In `test/fixture-provider.ts` and `test/codemode-settings.test.ts`, use isolated tool-selection fixtures with a scripted loopback provider and a fixture-defined stdio MCP server. Exercise real `on` and `only` payloads, `sh()` on shared Bash, trust precedence, empty/modified defaults, exclusion, direct denial, MCP auto-on/off, and native reload. Update `README.md` and `docs/usage.md` with the shared config, the pihand defaults, hard exclusion versus native MCP auto-activation, and stock-runtime differences. No OMP or Pi source change.

## 2. Retain the runtime, context and diagnostics

- [x] 2.1 Update the parent and result identifiers in `src/context.ts` and the visible row name in `src/eval-display.ts`; keep the internal worker protocol and fresh-session transaction/resume behavior unchanged. In `test/fixture-provider.ts`, `test/eval.test.ts`, `test/context.test.ts`, `test/project-context.test.ts` and `test/resume.test.ts`, point direct model calls and wire/render assertions at `codemode` without adding any pre-change database, `eval` alias, or old-session migration. Keep `test/bash.test.ts` as a shared-shell control via the fixture helper. Verify retained JS/Python, nested policy, successful and rolled-back context edits, and rendering/resume of sessions created with the new name.
- [x] 2.2 Add the closed profile-loadout fields in `src/diagnostics.ts` and `src/extension.ts` and assert stderr in `test/codemode-settings.test.ts`: one opt-in correlated span/outcome/duration/structured log for the new profile observation and relevant success and denial outcomes, omission of fixture contents, and no events when disabled. Preserve `eval.run` and existing event attributes. Describe the operator-facing output in `docs/usage.md`.

## 3. Verify and reconcile evidence

- [x] 3.1 In `.focused-spec/evidence.yaml`, bind the exact selectors below under `share-pi-codemode-settings`, using non-planned references once tests exist. Keep all existing `current` evidence while the change is open; preserve verified assertions rather than only updating names. Acquire the installed Focused Spec `verify` guidance, run `npm run spec:validate`, `npm run build`, the exact working-scope evidence and `npm test` from the pihand root. Verify working mode sensitivity: temporarily change only the pihand hide/declaration branch to declare Bash in `only`, show PH-05.codemode-presentation fails at the boundary, restore identical source (hash before/after), rebuild, and show the affected evidence passes. Do not use real credentials or a live provider.

## Exact evidence bindings

For `share-pi-codemode-settings`, enroll these final selectors in `.focused-spec/evidence.yaml`; only the four new selectors require new tests. Existing `current` selectors stay unchanged while this change is open.

| Scenario ID | Exact selector |
| --- | --- |
| `PH-04.context-files` | `node-test::test/project-context.test.ts::PH-04 forwards Pi-discovered context by default and honors --no-context-files` |
| `PH-05.codemode-activation` | `node-test::test/codemode-settings.test.ts::PH-05 MCP auto-activation honors the native switch and hard exclusion` |
| `PH-05.codemode-presentation` | `node-test::test/codemode-settings.test.ts::PH-05 only mode hides direct calls and retains nested Bash across reload` |
| `PH-05.native-default-tools` | `node-test::test/codemode-settings.test.ts::PH-05 applies Pi tool selection and trusted project precedence` |
| `PH-05.python-tool-policy` | `node-test::test/eval.test.ts::PH-05 Python bridge checks cell identity, request bounds and Pi tool policy` |
| `PH-06.replace-result` | `node-test::test/context.test.ts::PH-06 replaces only the selected Bash result, including after reopening` |
| `PH-08.invalid-edits` | `node-test::test/context.test.ts::PH-08 rejects invalid edits and rolls back a failed parent without touching sibling history` |
| `PH-08.python-transaction` | `node-test::test/eval.test.ts::PH-08 applies a Python context edit only after the parent cell succeeds` |
| `PH-11.codemode-loadout` | `node-test::test/codemode-settings.test.ts::PH-11 describes effective Codemode visibility and correlates denied direct calls` |
| `PH-11.eval-diagnostics` | `node-test::test/eval.test.ts::PH-18 bounds persisted activity and preserves shell failure, timeout and strict language tokens` |
| `PH-17.shared-environment` | `node-test::test/bash.test.ts::PH-17 retains shell changes to inherited environment across Bash and sh()` |
| `PH-17.timeout-reset` | `node-test::test/bash.test.ts::Bash rejects invalid deadlines without running the command and resets on a real timeout` |
| `PH-18.js-cancel` | `node-test::test/eval.test.ts::PH-18 finalizes live activity when Escape cancels the Eval` |
| `PH-18.js-renderer` | `node-test::test/eval.test.ts::PH-18 renders a single live Eval row with native expansion and restores it on reopen` |
| `PH-18.python-reap` | `node-test::test/eval.test.ts::PH-18 force-reaps a Python cell that ignores SIGINT and SIGTERM` |
| `PH-18.python-renderer` | `node-test::test/eval.test.ts::PH-18 Python PTY highlights source, expands, restores and cancels live activity` |
| `PH-18.python-state` | `node-test::test/eval.test.ts::PH-18 retains Python state, bridges shared tools, and resets only Python on timeout` |

## Workflow follow-up

- When verified, archive with `npm exec -- openspec archive share-pi-codemode-settings` so OpenSpec owns updates to `openspec/specs/{model-interface,pi-extensions,context-management,retained-execution,observability}/spec.md` and the archive move. Move the four new rows into `current` and remove the disappearing scope from `.focused-spec/evidence.yaml`; existing IDs and exact bindings remain unchanged in `current`.
- Re-run `npm run spec:validate` and `npm run spec:verify` against the resulting current scope; report any skipped prerequisites or intentionally unverified old sessions. Do not install globally or publish as part of this change.
