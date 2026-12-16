## 1. Runtime contract

- [x] 1.1 Change canonical context handling in `bin/pilcrow.ts` and `src/bash/retained-shell.ts`. Test a real CLI direct and nested Bash context path, an ineligible user shell, and ambient spoofed canonical values in `test/context-transcript.test.ts`; the former alias is not injected. Preserve unrelated ambient environment values. Update `docs/usage.md` to document the supported contract.
- [x] 1.2 Change diagnostics in `src/diagnostics.ts` and `src/profile/extension.ts`; update `test/cli.test.ts`, `test/bash-mcp.test.ts`, `test/context-transcript.test.ts`, `test/eval.test.ts`, `test/resume.test.ts`, and `test/terminal-theme.test.ts`. Exercise the installed entry with canonical on/off and former-only opt-in, checking stdout and exact correlated `pilcrow.run`, `pilcrow_operations_total`, and `pilcrow_operation_duration_ms` records. Construct retired names in negative checks without retaining a branded alias in runtime code.
- [x] 1.3 Change temp directory prefixes and owner marker together in `src/transcript/ownership.ts`; adapt `test/transcript-cleanup.test.ts` and relevant `test/context-transcript.test.ts` assertions so only confirmed abandoned new-namespace artifacts are removed. A controlled former-namespace artifact, live owner, unmarked item, and link must survive. Document the upgrade limitation in `docs/usage.md`.

## 2. Delivery, sessions, and remaining names

- [x] 2.1 Update `scripts/release-local.mjs` and `test/release-local.test.ts` for exact Pilcrow metric names, and rename their shared smoke-test selector with `test/cli.test.ts`. Verify dirty-source denial produces the new correlated stage metrics without creating a tag or artifact; document structured output labels in `docs/releasing.md`.
- [x] 2.2 Move `test/fixtures/pihand-0.3.0-session.jsonl` to `test/fixtures/native-pi-session.jsonl` without modifying its bytes; simplify `test/resume.test.ts` to use only the deterministic period fixture, proving previous content is retained, original bytes remain a prefix, profile settings are unchanged, and the hint uses `pc`. Remove stale old launch names from test titles and `.focused-spec/runners/node-test.test.mjs`; reconcile exact title references in `.focused-spec/evidence.yaml`. Preserve negative package/entry-name drift checks using generic invalid identities.

## 3. Integration and evidence

- [x] 3.1 Apply the exact selectors in `evidence-plan.md` to the approved deltas and registry. Reconcile `openspec/specs/{cli-delivery,context-management,observability}/spec.md` and the parallel `openspec/changes/transcript-missing-tool-result-diagnostic/specs/context-management/spec.md` without reverting its independent requirements. Preserve every still-applicable enrollment in each scope and run `npm run spec:validate`.
- [x] 3.2 With `PILCROW_BIN` unset, run `npm test`, `npm run spec:runner-test`, `npm run spec:verify`, and targeted exact evidence for the working change. Temporarily restore the former diagnostics opt-in/injection, recovery naming, release names, or break native continuation one boundary at a time; confirm each matching regression fails, restore exactly, and rerun. Record real platform coverage and skips separately.
- [x] 3.3 Search active tracked paths and filenames case-insensitively for the retired name; archive content and the transitional fixture path in this task are intentionally historical. Verify current usage/asset links. Do not rewrite Git history, delete real profile data, uninstall, deploy, publish, or push.

## Workflow follow-up

- After verification, archive through OpenSpec; explicitly reconcile current/working evidence and rerun strict validation and current exact evidence. Preserve the counterpart PH-25 outcomes regardless of archive order.
