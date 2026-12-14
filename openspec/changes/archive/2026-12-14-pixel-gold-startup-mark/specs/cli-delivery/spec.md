## MODIFIED Requirements

### Requirement: PH-02 · Pi TUI with pihand startup mark
The terminal UI MUST retain native Pi interaction while showing Pilcrow branding with its bundled themes.

#### Scenario: Pi TUI with pihand startup mark contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given the installed command in a PTY and a configured provider, the Pi TUI shows the provider's final response and accepts its normal exit binding. With either bundled Pilcrow theme active, its built-in startup header uses the approved five-row paragraph mark with aligned stems and the Pilcrow name and package version, or the plain Pilcrow wordmark where Pi falls back to text. Preserve every occupied and blank cell and the subdued left stem. On first rendering of the built-in mark in an ordinary truecolor launch, run one diagonal color-only sweep for about 720 ms and settle on a static gold reflection. Use a dark-theme gold ramp or a light-theme amber ramp according to the active theme. The sweep MUST NOT delay input, loop, restart on a native header refresh, or continue drawing after header replacement or TUI shutdown. With indexed color keep the existing flat amber (`#E6A23C` for dark appearance and `#8A5200` for light appearance, converted by the theme as before). A hidden or text-only mark does not animate. Other themes retain the native Pi header and working indicator. Pi's startup help, expand binding, quiet setting, session display, and footer remain native. The printed exit hint uses `pc` with the native session selector and any profile and directory arguments.

<!-- focused-spec:id=PH-02.pilcrow-mark -->
#### Scenario: An ordinary interactive startup displays the Pilcrow mark
- **WHEN** the installed pc starts in a PTY on a terminal that supports Pi’s block mark, without quiet startup and with either bundled Pilcrow theme active
- **THEN** it displays the unchanged five-row glyph grid and the Pilcrow version, without the former mark, retains the native header hints, and in truecolor draws a one-shot reflection before settling into the appropriate light or dark gold finish

<!-- focused-spec:id=PH-02.indexed-amber -->
#### Scenario: An indexed-color terminal keeps the flat amber mark
- **WHEN** pc starts with the block mark enabled and Pi selects indexed color under either bundled Pilcrow theme
- **THEN** the five existing rows keep the original theme-specific flat amber in indexed ANSI colors, with the same label and no animated redraw

<!-- focused-spec:id=PH-02.working-indicator -->
#### Scenario: The working indicator uses a compact gold sweep
- **WHEN** a provider is responding in an interactive session with either bundled Pilcrow theme active and without a custom working indicator
- **THEN** the native working row shows a fixed-width gold cell sweep in truecolor (a static mark in indexed color) and the existing status text; the animation ends when that row ends and does not replace Pi's retry or compaction indicator

<!-- focused-spec:id=PH-02.tool-presentation -->
#### Scenario: Pilcrow tools use distinct terminal and editor layouts
- **WHEN** either bundled Pilcrow theme is active and the default interactive renderers show Pilcrow model Bash and Codemode calls
- **THEN** Bash shows the theme-matched terminal surface and cwd prompt, and Codemode shows the read-only editor pane; each has a readable final outcome, and native expansion preserves Bash output and Codemode source and output. Nested activity remains in metadata; other tools retain their native layout and expansion. Transcript execution data and model-facing results are unchanged

<!-- focused-spec:id=PH-02.user-presentation -->
#### Scenario: User extensions take precedence over Pilcrow presentation defaults
- **WHEN** a bundled Pilcrow theme is active and at startup or after reload a user extension installs a header, working indicator or Bash and Codemode renderer
- **THEN** its selected presentation replaces the corresponding Pilcrow default; Pilcrow does not resume a replaced header's animation, reapply its indicator, or impose the specialized Bash or Codemode layout over the extension's selection. Before extensions bind Pi may display the built-in header. User theme, keybindings and display settings are not changed

<!-- focused-spec:id=PH-02.resume-hint -->
#### Scenario: The quit hint reopens the same session through ph
- **WHEN** the operator exits a PTY session with explicit profile and session directory
- **THEN** the printed pc command retains both locations and its selector reopens that session

<!-- focused-spec:id=PH-02.quiet-startup -->
#### Scenario: Quiet startup hides the mark
- **WHEN** quiet startup is enabled with a bundled Pilcrow theme
- **THEN** the Pilcrow startup mark is absent

<!-- focused-spec:id=PH-02.wordmark -->
#### Scenario: The text fallback shows the pihand wordmark
- **WHEN** Pi uses the Apple Terminal text fallback with an explicitly selected bundled Pilcrow theme
- **THEN** the header shows the Pilcrow wordmark and version instead of the block mark

<!-- focused-spec:id=PH-02.llama-sdk-exception -->
#### Scenario: An unavailable built-in llama.cpp integration does not block startup
- **WHEN** the installed SDK-backed pc creates a session on a Pi version whose public SDK does not expose the built-in llama.cpp extension
- **THEN** pc does not implicitly register that extension’s provider or its `/llama` command, continues to honor explicitly configured providers and extensions, and requires no configuration or session migration

#### Scenario: Startup dialog colors can fall back without changing chat themes
- **WHEN** the installed SDK-backed pc opens a session selector or trust dialog before the normal interactive chat on a Pi version without public startup theme registration and color discovery
- **THEN** the dialog can use fallback colors without changing the configured theme, package loading or trust policy of the running chat
