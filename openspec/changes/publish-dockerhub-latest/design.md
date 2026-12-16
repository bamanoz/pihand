## Context

The verified immutable target already resolves to `sha256:27bc5612e3c4bde0774a5d9baf0dcbb3b58a0377d3d0a17ecab8dca14800dbbf` for both supported Linux architectures. There is no `latest` at planning time. The existing release design explicitly excludes the alias and requires native checks. Native ARM64 acceptance passed; AMD64 passed workload checks under emulation only. Keep the current release facts separate from the policy for subsequent stable releases.

## Decisions

1. Treat `latest` as an explicit promotion, not a rebuild and not a substitute for the immutable version. Confirm public repository identity, existing authorization, write scope and single authorized writer for the mutable alias. Do not remove protections from versioned tags. Read the alias back with authorized credentials immediately before writing. If the alias is absent on first promotion, create it; if it matches the intended index, do not write. If it differs, require a verified mapping to a strictly older approved stable version and explicit authority to advance it; otherwise stop. Never promote a preview, go backwards, or blindly retry an uncertain write. An unexpected concurrent writer blocks promotion.
2. Copy the exact raw OCI index bytes from the verified version reference to the alias using manifest PUT. No child image is rebuilt or re-uploaded. Then compare anonymous GETs by alias, version and index digest; verify the exact two expected child descriptors. On the first promotion, additionally record clean anonymous blob download checks for both platforms. Those checks do not replace native runtime tests. The operator must explicitly approve the first-promotion exception before promotion; later promotions require both native platforms to qualify.
3. Consumer docs use the alias and explain Docker's local caching (`--pull=always` or an explicit pull) and version/digest pins. The local build fallback reads the chosen checkout's package metadata and uses its matching public artifact and checksum-checked recipe. If the release's recipe does not match that artifact, direct users to the published image rather than bypassing verification. Retain per-release tags, digests and qualification evidence in the release receipt instead of updating the user guide on every release.
4. Capture one run ID, elapsed time and sanitized outcomes for preflight, promotion and anonymous verification. Record the previous alias state, approved version, resulting index and child digests, outcomes and separately listed runtime limits. Exercise the selected wrong-digest/unknown-current-tag denial without writing another public tag. Use the existing local operator observation boundary, not a new telemetry service.

## Approved first promotion

The operator approved promoting the existing index to `latest` without a native AMD64 check for this release only. Anonymous manifest and full blob verification and the emulated AMD64 smoke are separate evidence, not native qualification. The protected version tag and the native requirements for subsequent promotions are unchanged.

## 0.7.0 release qualification amendment

Use the [0.7.0 qualification plan](../standalone-binary-delivery/release-0.7.0.md#docker-hub) for the exact stable `0.7.0` alias. This is a separate release-specific exception, not a reuse or extension of the first promotion. Complete the `0.7.0` public version checks first. Alias destination, authorization, exact-index copy, no versioned-tag writes and anonymous readback requirements are unchanged.
