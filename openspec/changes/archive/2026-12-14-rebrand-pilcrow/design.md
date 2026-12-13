# Pilcrow delivery design

## Names and compatibility

| Surface | New identity | Preserved or handled separately |
| --- | --- | --- |
| Display / docs / TUI | Pilcrow; compact README and the approved amber paragraph mark | Existing README structure and artwork, Pi credit and native header/hints. |
| npm | Public @bamanoz/pilcrow@0.4.0 | pihand@0.3.0 remains installable; no retag, unpublish, deprecation or shim. |
| Command | Sole bin pc at dist/bin/pilcrow.js | An existing, separate ph install is not replaced or removed; old copied resume commands can change the first token. |
| Repository | Rename bamanoz/pihand to bamanoz/pilcrow in place | Preserve remote history, issues and tags; verify the new URL and read back the release refs. No local directory move. |
| Context | Advertise PILCROW_CONTEXT_FILE; emit both names only in the same eligible Bash overlay | Unset/filter both modeled overlay keys from baseline, do not expose them to the user shell or outside the eligible tool lifetime, keep context_path() and JSONL unchanged. |
| Diagnostics | PILCROW_DIAGNOSTICS, even when set to a non-enabling value, takes precedence over PIHAND_DIAGNOSTICS | Keep event/metric names, reason enums, correlation and protected fields stable; no new export or destination. |
| Implementation names | Rename brand-related internal code, errors, prompts, private in-memory/IPC names and fixture selectors | Preserve existing transcript temp ownership markers/prefixes for conservative legacy recovery; legacy wire diagnostics and documented compatibility env names are explicit exceptions. Keep native Pi keys, package/version history, PH IDs and archived evidence. |

Use the existing TUI brand adapter as the only startup branding seam; do not extend reliance on Pi internals or override chat/resource/theme behavior. Translate the approved icon into five terminal rows with an equal baseline and a subdued lower-left stem. Keep dark/light amber values, text fallback and quiet suppression; don't add a banner to print, JSON, RPC or management stdout. Verify actual PTY rows, fallback and native help. PC MCP uses the same Pi dispatcher, per-invocation lease and policy. Do not mix credentials or old shell transport keys between concurrently running ph and pc agents.

## Release and verification

A disposable Bun 1.4.4 pack of the new scoped name emitted bamanoz-pilcrow-0.4.0.tgz. Separate validated package identity, filesystem-safe basename and CLI bin; never place raw scope/slashes in artifact, lock or output-directory names. Require exact name, bin and public metadata in the packed file and verify immutable bytes, receipt and source commit. Add regressions for a scoped name producing safe paths, packed identity mismatch, published-here-only bin, and unchanged dirty/failed-release behavior. No npm publish fallback.

Begin with read-only namespace, ownership and remote checks. Run strict scoped OpenSpec/Focused Spec and the full suite, then archive and migrate only this change’s exact bindings. Keep the existing unimplemented notification draft intact; if it blocks all-scope validation, retain it verbatim in a recoverable branch and exclude only its tracked paths from the clean release commit, without loosening the release runner. Restore it after release or keep it on that branch as approved; never enroll fictitious evidence. Windows PH-29 and x64 are not qualified; retain their pending evidence and existing product code without claiming coverage. macOS and Linux arm64 must exercise the exact tgz. Exercise local and side-by-side installation in isolated prefixes with both installers, the old pihand command from verified 0.3.0 bytes and the new pc on one native session, and no profile changes. No change to this machine’s global installation unless requested separately.

After confirming a clean commit, digest and package ownership, publish the verified archive with Bun using public access and browser OTP as needed. Check canonical metadata, exact archive SHA-256/SRI, then a fresh anonymous npm install by name. Do not republish on an early cached 404. Rename the existing GitHub repository only after preflights and the verified npm install; an npm success followed by a GitHub failure is a partial release, not grounds for rollback or a second npm write. Update origin, fast-forward/push reviewed main and annotated v0.4.0 without force, verify the remote branch and peeled tag, and reconcile local main. Do not touch the previous tag or unrelated history. GitHub Release page, global install and local checkout directory rename are outside this scope.

## Observation

Reuse cli.version for name/version errors; pihand.run, bash.run, context.edit and mcp.bash.dispatch for agent and tool outcomes; and release.local for verified release stages. Their stderr spans, counts/durations and structured outcome logs use existing correlation IDs and closed fields, not profile paths, context contents, secrets, URLs containing credentials or raw provider errors. Check success, version/identity denial and unavailable MCP with diagnostics on and off; make no telemetry protocol migration. TUI branding is observed through PTY output, with quiet/headless negative controls, not through a new telemetry event.
