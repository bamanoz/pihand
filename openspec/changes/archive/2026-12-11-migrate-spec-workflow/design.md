# Design

OpenSpec owns requirements and working deltas. Preserve the existing contract text under stable PH requirement IDs; narrow scenario markers enroll only the portions an exact test protects. The Focused Spec 5 Markdown parser and registry adapter use fixed scope `current` and an independent scope per active OpenSpec change. The archive is excluded. On archive, explicitly bind surviving IDs and rerun the current scope; there is no inheritance.

Use the existing TypeScript compiler and Node test suite instead of migrating frameworks. The local runner resolves literal top-level titles without loading test modules and requires a structured outcome from the exact selected compiled case. The tools are pinned development dependencies; no annotation or evidence payload is added to runtime code or package output.

Historical notes remain provenance, not backfilled OpenSpec proposals. Unmarked scenarios and unasserted requirement clauses are not claimed as Focused Spec coverage. Cross-platform or live-provider behavior is outside this verification run.
