## Why

The approved Polished Gold startup and tools leave Pi's editor border and Markdown emphasis on a separate palette. Bundle the complete Polished Gold presentation as one optional terminal theme and use it as the Pilcrow default when no explicit theme is configured. Do not write a preference on the user's behalf.

## What changes

- Add a native automatic theme pair: `pilcrow-light/pilcrow-dark`, with both variants selectable from Pi's settings. Preserve native detection, preview, switch, and persistence when the user explicitly saves a theme.
- Put the already implemented pixel logo and its gold header sweep, working indicator and base model Bash/Codemode accents under that same theme choice. Switching away restores Pi’s native header (including its usual logo or wordmark) and native/default tool and indicator styling; layout, behavior and user overrides stay intact.
- Give the ordinary input border a restrained bronze-to-gold scale across thinking levels, and native Markdown strong text (including assistant replies) a readable gold foreground while retaining bold weight. Keep the terminal background and ordinary text neutral. Do not change editor, chat or tool behavior, manual Bash mode semantics, or the already approved startup mark and animation.
- Preserve `--use-theme`, saved and trusted-project themes, custom resource/extension selection, and `--no-themes`. Existing explicitly configured `system`, `dark`, and `light` remain explicit; neither a fresh launch nor the preview install rewrites user settings. Leave pre-chat selectors and noninteractive modes outside this theme change.
- Reuse opt-in local diagnostics for theme availability/selection at startup. No live provider, global installation, registry publication, tag, or archive in this change's apply scope; review an isolated local preview first.

## Impact

New PH-31 in `cli-delivery`; reconcile the active `pixel-gold-startup-mark` PH-02 delta and its existing evidence at apply so its gold scenarios apply to the bundled pair, not every Pi theme. Use the existing locked Pi SDK and installed Focused Spec composition. See [design](design.md) and [exact evidence and file scope](evidence-plan.md).
