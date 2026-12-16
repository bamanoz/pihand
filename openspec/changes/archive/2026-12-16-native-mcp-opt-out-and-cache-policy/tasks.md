## 1. Approved implementation only

- [x] Accept `--no-mcp` in `bin/pilcrow.ts`; verify restart retains it and wire the native disabled-built-in option through `src/startup/session-runtime.ts` for the initial and replacement sessions.
- [x] Remove the cache warming and automatic compaction overrides in `src/startup/profile-settings.ts`; keep other profile rules intact.
- [x] Update `docs/usage.md` and `docs/runtime-compatibility.md` for native exposure, opt-out, warming costs, and Pi’s compaction controls. Preserve unrelated local edits.

## 2. Evidence and completion

- [x] Add the exact tests in `test/bash-mcp.test.ts`, `test/resume.test.ts`, and `test/context-transcript.test.ts`, place the markers in this change’s capability deltas, and bind the exact IDs and selectors in `.focused-spec/evidence.yaml` as listed in `evidence-plan.md`.
- [x] Verify the selected SDK and executable path, run targeted evidence and sensitivity checks, then `npm run spec:validate`, `npm run spec:verify`, and `npm test`.
- [x] Archive through OpenSpec after acceptance; merge the deltas into the owning current specs, bind their surviving occurrences explicitly in the current scope, and rerun final validation and exact evidence.
