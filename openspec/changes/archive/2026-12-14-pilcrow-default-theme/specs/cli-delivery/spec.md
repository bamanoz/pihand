## ADDED Requirements

### Requirement: PH-31 · Pilcrow terminal theme
Interactive pc MUST offer a Pilcrow light/dark theme while preserving Pi's native theme selection and existing user preferences.

<!-- focused-spec:id=PH-31.automatic-default -->
#### Scenario: An unconfigured interactive profile uses the Pilcrow pair
- **WHEN** pc starts its normal interactive chat with theme loading enabled and without a CLI or effective saved theme selection
- **THEN** it uses the appropriate Pilcrow variant through Pi's automatic light/dark handling, and keeps that default on reload and session replacement without saving a theme setting

<!-- focused-spec:id=PH-31.gold-emphasis -->
#### Scenario: The Pilcrow pair styles the editor border and assistant emphasis
- **WHEN** either Pilcrow variant is active in the interactive chat
- **THEN** the ordinary editor border expresses the native thinking level in the variant's warm range, and strong text in native Markdown, including ordinary assistant replies, is both bold and contrast-appropriate gold; ordinary body text and the terminal background are not painted gold, and editing, message text, and native interaction are unchanged

<!-- focused-spec:id=PH-31.unified-presentation -->
#### Scenario: One theme controls the complete Polished Gold treatment
- **WHEN** pc starts with or switches into or out of a bundled Pilcrow variant
- **THEN** the complete Polished Gold treatment follows that choice: the unchanged startup glyph and its one-shot sweep, native working-row gold frames, the distinct Bash terminal and Codemode editor presentations, input border and Markdown emphasis belong to the pair. Other themes show the native Pi header, including its native mark or wordmark where applicable, and use the native working indicator and existing default Bash and Codemode renderers, including the native-theme activity view. Quiet startup and custom headers remain authoritative under either choice. Only the initial built-in mark can animate; switching does not start another sweep. User presentation overrides remain authoritative and execution and message contents are unchanged.

<!-- focused-spec:id=PH-31.explicit-theme -->
#### Scenario: Explicit preferences and discovery policy retain priority
- **WHEN** the user names a theme or pair for the run, configures a theme globally or in a trusted project, saves a choice with the native theme selector, selects a theme through the native extension UI, or disables theme discovery
- **THEN** Pi's precedence and persistence are unchanged; both Pilcrow themes are selectable when available, other themes do not acquire Pilcrow's Markdown accent, and low-priority defaults do not replace an explicitly selected or colliding user theme or defeat `--no-themes`

<!-- focused-spec:id=PH-31.theme-diagnostics -->
#### Scenario: Theme resolution is locally observable
- **WHEN** initial interactive theme availability is resolved with Pilcrow diagnostics opted in
- **THEN** stderr reports the default, override, disabled, or unavailable branch through a correlated outcome span, count, duration and completion log without theme names, paths, settings, or chat contents; a failed bundled registration cannot prevent the normal native fallback, and without opt-in or in noninteractive mode this operation is silent
