# Exact evidence plan

The YAML below is the final working-scope binding to enroll after approval, once the new tests exist. Existing exact test titles stay stable even where historical names appear in their text; assertions and fixture commands must target pc and Pilcrow. After archive, migrate exactly these rows into current, retaining other rows and AND members. Existing marker IDs and scenario headings remain stable for OpenSpec continuity. No change to formats or runner.

```yaml
scopes:
  rebrand-pilcrow:
    PH-01.cli-help:
      evidence:
        - "node-test::test/cli.test.ts::PH-01 top-level help uses ph and preserves the Pi profile override"
    PH-01.optional-python:
      evidence:
        - "node-test::test/eval.test.ts::PH-01 missing Python does not disable ph, JS, or Bash"
    PH-02.pilcrow-mark:
      evidence:
        - "node-test::test/resume.test.ts::PH-02 shows the five-row Pilcrow mark and native hints in a PTY"
    PH-02.resume-hint:
      evidence:
        - "node-test::test/resume.test.ts::the interactive quit hint resumes the same session through ph"
    PH-02.quiet-startup:
      evidence:
        - "node-test::test/resume.test.ts::PH-02 quiet startup hides the pihand mark"
    PH-02.wordmark:
      evidence:
        - "node-test::test/resume.test.ts::PH-02 uses the pihand wordmark on Apple Terminal"
    PH-02.llama-sdk-exception:
      evidence:
        - "node-test::test/context-transcript.test.ts::PH-02 SDK startup omits only the implicit llama.cpp integration"
    PH-19.package-version:
      evidence:
        - "node-test::test/cli.test.ts::PH-19 Bun entry reports the package version without starting workers"
    PH-20.dirty-denial:
      evidence:
        - "node-test::test/release-local.test.ts::PH-20 dirty source cannot produce a local release or tag"
    PH-22.public-candidate:
      evidence:
        - "node-test::test/release-local.test.ts::PH-22 public npm candidate is verified without publishing or tagging"
    PH-26.print-output:
      evidence:
        - "node-test::test/startup-output.test.ts::PH-26 keeps print and JSON output clean while extensions write"
    PH-26.rpc-output:
      evidence:
        - "node-test::test/startup-output.test.ts::PH-26 keeps RPC startup and replacement output clean while extensions write"
    PH-26.print-error:
      evidence:
        - "node-test::test/startup-output.test.ts::PH-26 reports a failed print request on stderr and exits nonzero"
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
    PH-30.legacy-session:
      evidence:
        - "node-test::test/resume.test.ts::PH-30 pc continues a pihand 0.3.0 session without profile migration"
    PH-25.bash-rewrite:
      evidence:
        - "node-test::test/context-transcript.test.ts::PH-25 adopts a complete Bash transcript rewrite and stock Pi resumes it"
    PH-25.codemode-parity:
      evidence:
        - "node-test::test/context-transcript.test.ts::PH-25 gives both Codemode languages the same writable transcript and stock handoff"
        - "node-test::test/context-transcript.test.ts::PH-25 shares the cell path with nested Bash and removes it before the next request"
    PH-25.replay-compaction:
      evidence:
        - "node-test::test/context-transcript.test.ts::PH-25 replays transcript revisions into native overflow compaction"
        - "node-test::test/context-transcript.test.ts::PH-25 feeds the edited branch to native threshold compaction"
    PH-25.stock-resume:
      evidence:
        - "node-test::test/context-transcript.test.ts::PH-25 adopts a complete Bash transcript rewrite and stock Pi resumes it"
    PH-25.denial:
      evidence:
        - "node-test::test/context-transcript.test.ts::PH-25 RPC abort removes an abandoned edit and replacement sessions remain editable"
        - "node-test::test/context-transcript.test.ts::PH-25 does not adopt a rewrite from a nonzero Bash invocation or a failed Eval cell"
        - "node-test::test/context-transcript.test.ts::PH-25 rejects two independently edited files from a parallel native tool batch"
        - "node-test::test/context.test.ts::PH-08 rejects invalid edits and rolls back a failed parent without touching sibling history"
    PH-25.rollback:
      evidence:
        - "node-test::test/context-transcript.test.ts::PH-25 restores the last accepted transcript after provider rejection"
        - "node-test::test/context-transcript.test.ts::PH-25 does not classify an unrelated HTTP 400 as rejected history"
        - "node-test::test/context-transcript.test.ts::PH-25 keeps the working revision across native transient retry"
    PH-25.edit-feedback:
      evidence:
        - "node-test::test/context-transcript.test.ts::PH-25 rejects two independently edited files from a parallel native tool batch"
        - "node-test::test/context-transcript.test.ts::PH-25 restores the last accepted transcript after provider rejection"
        - "node-test::test/context-transcript.test.ts::PH-25 does not classify an unrelated HTTP 400 as rejected history"
        - "node-test::test/context-transcript.test.ts::PH-25 keeps the working revision across native transient retry"
    PH-25.terminal-notice:
      evidence:
        - "node-test::test/resume.test.ts::PH-25 shows a terminal notice only for an accepted rewrite"
    PH-25.crash-cleanup:
      evidence:
        - "node-test::test/transcript-cleanup.test.ts::PH-25 reaps a killed edit without touching a live session or native history"
        - "node-test::test/transcript-cleanup.test.ts::PH-25 reaps only verified publication staging files"
    PH-25.diagnostics:
      evidence:
        - "node-test::test/context-transcript.test.ts::PH-25 reports correlated content-free transcript outcomes"
    PH-25.context-env-compat:
      evidence:
        - "node-test::test/context-transcript.test.ts::PH-25 scopes both Bash context variable names to the same eligible invocation"
    PH-04.context-files:
      evidence:
        - "node-test::test/project-context.test.ts::PH-04 forwards Pi-discovered context by default and honors --no-context-files"
    PH-25.prompt-access:
      evidence:
        - "node-test::test/context-transcript.test.ts::PH-25 explains transcript access in the system prompt for the active routes"
    PH-04.interactive-progress:
      evidence:
        - "node-test::test/resume.test.ts::PH-04 sends progress instructions only in the interactive terminal"
    PH-05.python-tool-policy:
      evidence:
        - "node-test::test/eval.test.ts::PH-05 Python bridge checks cell identity, request bounds and Pi tool policy"
    PH-05.native-default-tools:
      evidence:
        - "node-test::test/codemode-settings.test.ts::PH-05 applies Pi tool selection and trusted project precedence"
    PH-05.codemode-presentation:
      evidence:
        - "node-test::test/codemode-settings.test.ts::PH-05 only mode hides direct calls and retains nested Bash across reload"
    PH-05.codemode-activation:
      evidence:
        - "node-test::test/codemode-settings.test.ts::PH-05 MCP auto-activation honors the native switch and hard exclusion"
    PH-25.legacy-removal:
      evidence:
        - "node-test::test/context-transcript.test.ts::PH-25 removes the former context tool from both Codemode languages"
    PH-23.bash-mcp-dispatch:
      evidence:
        - "node-test::test/bash-mcp.test.ts::PH-23 Bash discovers and calls MCP on the live Pi connection"
    PH-23.bash-mcp-denial:
      evidence:
        - "node-test::test/bash-mcp.test.ts::PH-23 Bash MCP denies unavailable calls without dispatch"
    PH-23.bash-mcp-diagnostics:
      evidence:
        - "node-test::test/bash-mcp.test.ts::PH-23 Bash MCP emits correlated content-free diagnostics"
    PH-11.eval-diagnostics:
      evidence:
        - "node-test::test/eval.test.ts::PH-18 bounds persisted activity and preserves shell failure, timeout and strict language tokens"
    PH-11.codemode-loadout:
      evidence:
        - "node-test::test/codemode-settings.test.ts::PH-11 describes effective Codemode visibility and correlates denied direct calls"
    PH-11.diagnostics-rename:
      evidence:
        - "node-test::test/cli.test.ts::PH-11 Pilcrow diagnostics honor canonical and legacy opt-in precedence"
```

New PTY case asserts the actual five rows and preserved native help, not a string generated by the test. The legacy fixture is a sanitized native JSONL emitted by the verified pihand 0.3.0 artifact; exercise a second real old/new side-by-side run before release. Assert original bytes and session ID plus successful follow-up and exit hint using pc. Extend existing release-local fixture assertions for scoped filename, manifest/bin drift and safe output; retain the exact PH-22 selector. The new env cases use real invocations plus a spoofed ambient control; diagnostics assertions use real stderr output and test new-setting precedence without changing event identities.

In disposable copies verify a controlled regression independently for an old bin/help name, old TUI mark or missing quiet gate, missing primary context env or ambient leakage, legacy diagnostic name overriding a canonical setting, and incorrect scoped artifact naming. Expect the bound production-path assertions to fail; restore exact bytes and rerun. Use the existing runner contract. Final native validation and scoped execution must precede archive and repeat on current after migration; run the clean release driver and exact installed platform checks before publishing.
