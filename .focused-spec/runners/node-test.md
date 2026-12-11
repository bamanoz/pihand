# Exact Node test evidence

Runner API 1. Select one supported top-level test as `node-test::test/<file>.test.ts::<exact title>`. A supported declaration is a module-level `test('literal title', …)` call using the default import from `node:test`. Generated and nested declarations are not enrollable through this runner. Resolution parses the source, without importing or executing it.

Execution requires a fresh `npm run build`; use `npm run spec:verify` to build first. The runner executes only the exact anchored title in its corresponding emitted `dist/test/*.test.js` file. It requires one reported case from that file, not just a successful process exit. Duplicate, missing and unreadable targets fail; skip and todo are not passes. The host requires JSON-compatible result objects before transport; omit absent optional fields rather than sending `undefined`. Bun, Python and Expect are required by the selected runtime tests as described in the project workflow.
