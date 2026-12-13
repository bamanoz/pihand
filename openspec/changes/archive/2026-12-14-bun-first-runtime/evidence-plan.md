# Exact evidence approval map

The existing format-registry / format-markdown composition and node-test runner stay unchanged. These are final scope-local rows for .focused-spec/evidence.yaml; use planned: only for new absent tests during the apply transition. No configuration or registry writes during planning. Tests are top-level node:test declarations. Use these same bindings for current after the native archive and explicit evidence migration. For replaced current records, preserve unrelated rows, including the open PH-25 scope and terminal notification draft. Existing PH-01 help and optional-Python tests drive the single Bun launcher. The Node runner is evidence tooling only and may drive a Bun process; it never runs the agent under Node. For PH-19 replace the existing single test row at archive; do not modify that current row during planning.

```yaml
  bun-first-runtime:
    PH-01.cli-help:
      evidence:
        - "node-test::test/cli.test.ts::PH-01 top-level help uses ph and preserves the Pi profile override"
    PH-01.optional-python:
      evidence:
        - "node-test::test/eval.test.ts::PH-01 missing Python does not disable ph, JS, or Bash"
    PH-19.package-version:
      evidence:
        - "node-test::test/cli.test.ts::PH-19 Bun entry reports the package version without starting workers"
    PH-20.dirty-denial:
      evidence:
        - "node-test::test/release-local.test.ts::PH-20 dirty source cannot produce a local release or tag"
    PH-22.public-candidate:
      evidence:
        - "node-test::test/release-local.test.ts::PH-22 public npm candidate is verified without publishing or tagging"
    PH-27.ipc-environment:
      evidence:
        - "node-test::test/bun-runtime.test.ts::PH-27 in-process Bash strips launch IPC environment"
        - "node-test::test/bash-mcp.test.ts::PH-27 Bash MCP and transcript rewrite finish once under Bun"
    PH-27.bash-lifecycle:
      evidence:
        - "node-test::test/bun-runtime.test.ts::PH-27 cancellation resets active but not idle Bash"
    PH-28.bun-cli:
      evidence:
        - "node-test::test/bun-runtime.test.ts::PH-28 the Bun build exposes the installed CLI without Node on PATH"
        - "node-test::test/context-transcript.test.ts::PH-25 gives both Codemode languages the same writable transcript and stock handoff"
        - "node-test::test/startup-output.test.ts::PH-26 keeps print and JSON output clean while extensions write"
        - "node-test::test/startup-output.test.ts::PH-26 keeps RPC startup and replacement output clean while extensions write"
        - "node-test::test/resume.test.ts::the interactive quit hint resumes the same session through ph"
    PH-28.bun-network:
      evidence:
        - "node-test::test/bun-runtime.test.ts::PH-28 Bun honors proxy bypass and idle timeout"
    PH-29.supervisor-selection:
      evidence:
        - "node-test::test/windows-supervisor.test.ts::PH-29 Windows TTY alone starts one restart supervisor"
    PH-29.supervised-restart:
      evidence:
        - "node-test::test/windows-supervisor.test.ts::PH-29 Windows restart reopens one durable session without replay"
```

## Expected observations and mutation controls

- PH-19: isolated install layout, run both flags on the absolute Bun interpreter with no extra Bun executable on PATH and no OMP addon/worker files. Match stdout against immutable package metadata, one newline, exit zero and no SDK/provider activity. Separately exercise unsupported Node invocation only as a denial, not another agent path.
- PH-27 IPC: start actual CLI under authenticated test-owned parent IPC (and ordinary launch), prove the Shell executes in the agent process through app/process observations, with no Bash worker; external env/Node tests under direct and nested calls on cold and reset shells. Keep two unprivileged canaries: legitimate inherited env and deliberately seeded transport-like env without an active channel, e.g. via a disposable process-start fixture or a launcher with an explicit env map, with no product-only test switch. Confirm active-parent message round trip, expected missing keys, exit 0 and exactly one continuation. Disable the fresh-shell cleanup in the disposable product with process-born metadata still present to show sensitivity; independently remove the early attached cleanup and observe controller-specific env at startup rather than confuse it with shell-local defense. Never redirect probes at real accounts or mutate caller env.
- PH-27 MCP/transcript: fixture live MCP single bounded tool action then a working Bash transcript edit after a successful Node command; on reload repeat a distinct invocation, verify exact effect count, native JSONL branch and stock reopen. Check stale/out-of-scope paths and a native denying hook; do not replay suppressed or uncertain MCP. Verify authorized env overlays are not retained or leaked into Pi's user Bash.
- PH-27 lifecycle: track native foreground child marker and termination, check Bash success/nonzero retention, timeout reset, Escape/RPC cancellation from direct and nested calls, post-cancellation clean state, idle Bash preservation through an Eval-only timeout, and orderly reload/new/shutdown. Exercise signal behavior on actual host in addition to the scenario. Suppress reset and make the post-reset state assertion fail. Assert correlated bash.init/bash.run signals, labels and no fixture canaries when opted in, and silence by default.
- PH-28 installed interfaces: the Bun build and exact installed Bun tarball layout; help/version/user-facing management and PTY startup/resume, with Bun target PATH lacking Node. Inspect launcher's manifest and independent filesystem expectations. The working-session case checks text/JSON/RPC with extension output at startup, turn, replacement and dispose; retain existing output assertions and native event shape. It exercises real Bash/JS/Python, denied MCP, transcript edits and stock reopen under Bun. Make Bun console leak into stdout in a disposable copy to prove sensitivity. Do not compare nondeterministic IDs, timings or host-specific diagnostics text.
- PH-28 network: local counting CONNECT proxy and local bypass fixture plus a stalled-body endpoint; assert route counters and bounded no-answer failure on the Bun agent against the preserved Pi contract. Disable Bun transport configuration in the disposable product and prove route/timeout assertions fail. Neither fixture requires account access.
- PH-20/22: keep dirty-input denial, tag/output preservation, public registry/license mismatch denial and receipt tests; fixture tool invocation trace now expects Bun frozen install/build/pack and real entry checks. Require independently installed identical bytes through npm and Bun, verify output stage observability and absence of publication/tag; change the packer or installed smoke result and show the gate fails. Add a real clean-commit rehearsal separately, including anonymous local tarball consumer smoke. Public confirmation is not modeled as an already executed test.

- PH-29 selection: on a real Windows pseudoconsole start the exact CLI with tty input/output and identify outer and child process from outside the agent; verify one agent, one supervisor, no Bash worker and clean ordinary close. On Windows check redirected stdin, redirected stdout, --print, --mode json/rpc, help/version and native management as exclusions. On a real POSIX PTY confirm no supervisor. Use a Windows ConPTY-capable fixture via the pinned public native API if verified, otherwise require an explicit harness design revision; do not make a forced platform flag the acceptance boundary. Split POSIX and Windows matrix reporting; a skipped Windows driver is never evidence. Mutate the route selection to supervise a headless call and require a failure.
- PH-29 restart: execute a real /restart with a fixture on Windows, observe parent/child identities, teardown and exactly one replacement, same session ID/path/cwd/profile, no reissued startup input/calls and a fresh Bash/task runtime; run a legitimate IPC-exercising Bash child after attach. Exercise no replacements on ordinary/failing exits, denied unsafe/no-session restart, and duplicate/invalid handoff. Confirm opt-in correlated supervisor observations and no secrets; exercise a disposable handoff mutation that replays arguments or starts before teardown and verify failure.

For mutations, use separate CC-owned temporary checkout/artifacts only, then restore exact bytes and rerun. Acquire Focused Spec verify guidance at apply. Run strict OpenSpec and strict plus execution for this selected scope/current and PH-25; the unrelated existing all-scope evidence failure remains visible. Run full native test suite against each host and installed selected evidence, not just the tag fixture. After an authorized archive, reconcile scope ownership explicitly and rerun surviving current selections. Report unavailable platform gates as not run, never as pass.
