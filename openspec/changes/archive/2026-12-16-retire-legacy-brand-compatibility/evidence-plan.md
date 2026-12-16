# Focused evidence plan

Planning only. At apply, restore the listed markers immediately above the corresponding headings in this change's delta specs and enroll every listed selector in `.focused-spec/evidence.yaml` under `retire-legacy-brand-compatibility`. Preserve order for conjunctive evidence. Verify current and working copies; after archive, explicitly enroll the revised current occurrences and remove the retired scope. The existing PH-20 dirty-source scenario is also a negative-path verification control for the two renamed release metrics. In the parallel transcript change retain its additional missing-tool-result scenario and explicitly reconcile its own PH-25 selectors.

### cli-delivery


- `PH-19.package-version` — Both version flags report the package version without Bun
  - `node-test::test/cli.test.ts::PH-19 Bun entry reports the package version without starting workers`

- `PH-20.dirty-denial` — A dirty checkout cannot become a release
  - `node-test::test/release-local.test.ts::PH-20 dirty source cannot produce a local release or tag`

- `PH-30.legacy-session` — An existing native session continues from the same profile
  - `node-test::test/resume.test.ts::PH-30 pc continues a native Pi session without profile migration`

### context-management


- `PH-25.bash-rewrite` — Bash rewrites the whole working conversation by editing one file
  - `node-test::test/context-transcript.test.ts::PH-25 adopts a complete Bash transcript rewrite and stock Pi resumes it`

- `PH-25.codemode-parity` — Codemode uses the same writable transcript
  - `node-test::test/context-transcript.test.ts::PH-25 gives both Codemode languages the same writable transcript and stock handoff`
  - `node-test::test/context-transcript.test.ts::PH-25 shares the cell path with nested Bash and removes it before the next request`

- `PH-25.replay-compaction` — Accepted revisions survive resume and feed compaction
  - `node-test::test/context-transcript.test.ts::PH-25 replays transcript revisions into native overflow compaction`
  - `node-test::test/context-transcript.test.ts::PH-25 feeds the edited branch to native threshold compaction`

- `PH-25.stock-resume` — Stock Pi continues the accepted branch from the same native files
  - `node-test::test/context-transcript.test.ts::PH-25 adopts a complete Bash transcript rewrite and stock Pi resumes it`

- `PH-25.denial` — Bad or unauthorized file edits are not adopted
  - `node-test::test/context-transcript.test.ts::PH-25 RPC abort removes an abandoned edit and replacement sessions remain editable`
  - `node-test::test/context-transcript.test.ts::PH-25 does not adopt a rewrite from a nonzero Bash invocation or a failed Eval cell`
  - `node-test::test/context-transcript.test.ts::PH-25 rejects two independently edited files from a parallel native tool batch`
  - `node-test::test/context.test.ts::PH-08 rejects invalid edits and rolls back a failed parent without touching sibling history`

- `PH-25.rollback` — A provider history rejection restores the last accepted context
  - `node-test::test/context-transcript.test.ts::PH-25 restores the last accepted transcript after provider rejection`
  - `node-test::test/context-transcript.test.ts::PH-25 does not classify an unrelated HTTP 400 as rejected history`
  - `node-test::test/context-transcript.test.ts::PH-25 keeps the working revision across native transient retry`

- `PH-25.edit-feedback` — The model is told when a transcript conflict or rollback occurs
  - `node-test::test/context-transcript.test.ts::PH-25 rejects two independently edited files from a parallel native tool batch`
  - `node-test::test/context-transcript.test.ts::PH-25 restores the last accepted transcript after provider rejection`
  - `node-test::test/context-transcript.test.ts::PH-25 does not classify an unrelated HTTP 400 as rejected history`
  - `node-test::test/context-transcript.test.ts::PH-25 keeps the working revision across native transient retry`

- `PH-25.terminal-notice` — An accepted rewrite is marked in the interactive chat
  - `node-test::test/resume.test.ts::PH-25 shows a terminal notice only for an accepted rewrite`

- `PH-25.crash-cleanup` — Startup cleans up confirmed abandoned private drafts
  - `node-test::test/transcript-cleanup.test.ts::PH-25 reaps a killed edit without touching a live session or native history`
  - `node-test::test/transcript-cleanup.test.ts::PH-25 reaps only verified publication staging files`

- `PH-25.diagnostics` — Transcript outcomes are observable without contents
  - `node-test::test/context-transcript.test.ts::PH-25 reports correlated content-free transcript outcomes`

- `PH-25.context-env-compat` — The renamed Bash context variable preserves invocation-local compatibility
  - `node-test::test/context-transcript.test.ts::PH-25 scopes the canonical Bash context path to eligible invocations`
  - `node-test::test/context-transcript.test.ts::PH-25 shares the cell path with nested Bash and removes it before the next request`

### observability


- `PH-11.eval-diagnostics` — Opt-in Eval observations are correlated and omit cell content
  - `node-test::test/eval.test.ts::PH-18 bounds persisted activity and preserves shell failure, timeout and strict language tokens`

- `PH-11.codemode-loadout` — Codemode visibility and denied calls are locally observable
  - `node-test::test/codemode-settings.test.ts::PH-11 describes effective Codemode visibility and correlates denied direct calls`

- `PH-11.diagnostics-rename` — The diagnostic opt-in controls local structured output
  - `node-test::test/cli.test.ts::PH-11 enables branded diagnostics only with the canonical opt-in`
