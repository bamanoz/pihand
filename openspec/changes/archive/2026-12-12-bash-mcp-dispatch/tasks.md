## 1. Baseline and implementation (after approval)

- [x] Verify the pinned Pi extension context supports MCP readiness and dispatch from a Bash parent without widening permissions. Isolate temporary resources in CC and stop if native dispatch is unavailable. Do not begin product edits before scope approval.
- [x] Implement automatic availability, scoped IPC and the CLI helper in `bin/pihand.ts`, `src/bash-mcp.ts`, `src/extension.ts`, `src/omp-protocol.ts`, and `src/omp-worker.ts`. Add compact live discovery guidance, failure handling and local diagnostics; update `docs/usage.md`.

## 2. Observable evidence (after approval)

- [x] Add `test/bash-mcp.test.ts` using these exact top-level selectors. For the un-enrolled help scenario, also add the top-level test `PH-23 MCP help lists the session-only Bash commands` in the same file; assert actual `ph mcp --help` output and existing entries. In the delta spec mark the corresponding scenario headings with the IDs below and enroll them in `.focused-spec/evidence.yaml`, scope `bash-mcp-dispatch`, once the tests exist. No runner or integration changes.

| Scenario | Final selector and observation |
| --- | --- |
| PH-23.bash-mcp-dispatch | `node-test::test/bash-mcp.test.ts::PH-23 Bash discovers and calls MCP on the live Pi connection` — capture prompt and declarations, compare server instance identity against Codemode, assert allowed list/schema and structured response from direct Bash; confirm the same route via sh and that direct Bash still works with Codemode excluded. |
| PH-23.bash-mcp-denial | `node-test::test/bash-mcp.test.ts::PH-23 Bash MCP denies unavailable calls without dispatch` — assert nonzero, no server receipt, and no hint when Bash or eligible servers are unavailable; verify disabled/hidden/excluded and hook-denied paths, stale/no active call, and no follow-on dispatch after timeout or cancellation. |
| PH-23.bash-mcp-diagnostics | `node-test::test/bash-mcp.test.ts::PH-23 Bash MCP emits correlated content-free diagnostics` — assert matched span/count/latency/log on success and denial, no fixture payload/secret markers in stderr, and no events with diagnostics off. |

- [x] Run OpenSpec strict validation, build, run each exact PH-23 scenario in `bash-mcp-dispatch`, then run `npm run spec:validate`, `npm run spec:verify` and `npm test` with exact locked dependencies. Verify against installed CLI bytes in a disposable prefix before any release decision. In a disposable copy verify sensitivity by substituting a separate connection, allowing a denied call, and removing the correlated outcome; each applicable scenario must fail. Restore exact bytes in the probe, repeat the corresponding tests and verify cleanup.
- [x] Archive via OpenSpec after native acceptance, migrate only these three enrollments to `current`, then repeat strict validation and exact evidence in `current`. No publication or real MCP access is part of this proposal.

Verification: Node 26.8.1 and Bun 1.4.4 on macOS arm64; pinned `npm ci --include=optional` in a clean disposable checkout. A temporary interpreter wrapper applied loopback `no_proxy` only inside Python for full-suite verification: the original PH-05 fixture also failed on untouched baseline with the host system proxy enabled. No product or test changes were needed for that pre-existing failure. All four PH-23 tests also passed via the disposable npm-installed CLI; the three exact evidence targets detected the separate-connection, bypassed-denial, and missing-outcome mutations and passed after byte-for-byte restoration. No real provider or MCP server participated.

Final scope: OpenSpec archive updated `model-interface`. The three PH-23 bindings moved to `current`; strict OpenSpec and Focused Spec validation passed, and all 28 current evidence targets passed without skips. The full source suite passed 38/38 with the test-only Python environment noted above. Installed verification covered all four PH-23 tests on macOS arm64; other platforms, live accounts, and publication were not exercised.
