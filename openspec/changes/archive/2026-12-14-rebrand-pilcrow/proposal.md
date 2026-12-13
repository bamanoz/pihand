# Rebrand pihand as Pilcrow

## Why

Use the approved Pilcrow README and paragraph-mark artwork throughout the product. Give the CLI the short name pc and keep a Pi association in the project description. The unscoped npm name pilcrow is already occupied; the first Pilcrow release uses the authenticated publisher's scope.

## What Changes

- **Breaking command and package names:** publish Pilcrow 0.4.0 as public @bamanoz/pilcrow with exactly one executable, pc. Keep pihand@0.3.0 and its ph command intact for existing installs. No alias executable or npm deprecation in this change. A migration guide replaces the first token of old resume commands and documents side-by-side installation and optional removal by the operator.
- Keep the approved README layout, standalone amber paragraph mark and archived artwork. Show the matching mark and Pilcrow version on normal TUI startup, text-only Pilcrow and version on the native fallback, and no new banner in quiet or headless modes. Use pc in help, errors, prompts, MCP examples and generated resume commands.
- Rename active product-facing configuration names to PILCROW_CONTEXT_FILE and PILCROW_DIAGNOSTICS. Keep legacy variable compatibility as specified; preserve the diagnostic event schema and existing private on-disk recovery identifiers. No profile, auth, MCP or history migration.
- Rename the existing GitHub repository to bamanoz/pilcrow, not a new repository. Keep history and old tags, update origin, push the verified release commit and new tag, verify the renamed repository and CLI package. The local checkout directory is not moved during the live session.

## Capabilities

### Modified Capabilities

- cli-delivery: scoped package, pc executable, Pilcrow TUI and migration, commit-bound scoped release.
- model-interface: Pilcrow model identity, context helper spelling and pc MCP syntax.
- context-management: new eligible Bash environment name with bounded legacy compatibility.
- observability: Pilcrow opt-in flag and stable local diagnostic wire fields.

## Impact

Package manifest and Bun lock, launcher/brand, release driver, runtime-facing names, exact test bindings, user docs and the existing GitHub repository. No Bun/Node topology, dependency promotion, Pi behavior, JSONL format, sandbox claim, live provider, or unrelated draft changes. Verify macOS and Linux arm64; Windows and x64 remain unqualified for this release. The existing npm package and v0.3.0 tag must not be rewritten.
