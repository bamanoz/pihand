# Tasks

- [x] Obtain explicit apply approval and the operator’s MIT licensing and copyright instruction. Reconfirm publisher identity, registry availability, and applicable 2FA at the separate public release gates.
- [x] Update `package.json`, `package-lock.json`, `README.md`, and `docs/releasing.md` for `pihand@0.1.2`, MIT metadata and registry installation. Add `LICENSE` and verify that npm packs it; review the public payload; keep `ph`, existing runtime pins, `v0.1.1` and the terminal-notification work untouched.
- [x] Update `scripts/release-local.mjs` to validate exact public source and packed metadata without adding publish capability. Add the candidate and metadata refusal tests to `test/release-local.test.ts`. Enroll the exact selector named in the design in `.focused-spec/evidence.yaml` under `public-npm-release` during apply. Reuse `test/cli.test.ts`'s installed smoke as-is.
- [x] Run strict OpenSpec, exact working Focused Spec, sensitivity/restoration, the Node suite and runner checks; write `openspec/changes/public-npm-release/verification.md`. Archive through OpenSpec, update the purpose in `openspec/specs/cli-delivery/spec.md`, move the exact binding to `current` and run strict final-scope validation and evidence. Isolate the parallel terminal delta without changing it.

## Release gates after archive

1. Review and commit the approved source. Generate and inspect the verified tarball from a clean release revision in CC without tagging. Carry its exact SHA-256 through preflight, dry-run and authorized npm publication.
2. Check the anonymous public metadata, payload and empty-prefix npm installation before creating the annotated local `v0.1.2`. Record reached gates and blockers using `ops/cc record`. Do not push or replace system `ph` or OMP.
