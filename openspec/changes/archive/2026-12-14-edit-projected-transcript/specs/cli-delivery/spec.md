## MODIFIED Requirements

### Requirement: PH-02 · Pi TUI with pihand startup mark
The terminal UI MUST retain native Pi interaction while showing pihand branding.

#### Scenario: Pi TUI with pihand startup mark contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given the installed command in a PTY and a configured provider, the Pi TUI shows the provider's final response and accepts its normal exit binding. Its startup header uses the pihand `ph` mark and package version, or the plain pihand wordmark where Pi falls back to text. Color the mark `#E6A23C` on dark themes and `#8A5200` on light themes. Pi's startup help, expand binding, quiet setting, session display, and footer remain native. The printed exit hint uses `ph` with the native session selector and any profile and directory arguments.

<!-- focused-spec:id=PH-02.resume-hint -->
#### Scenario: The quit hint reopens the same session through ph
- **WHEN** the operator exits a PTY session with explicit profile and session directory
- **THEN** the printed ph command retains both locations and its selector reopens that session

<!-- focused-spec:id=PH-02.quiet-startup -->
#### Scenario: Quiet startup hides the mark
- **WHEN** quiet startup is enabled
- **THEN** the pihand startup mark is absent

<!-- focused-spec:id=PH-02.wordmark -->
#### Scenario: The text fallback shows the pihand wordmark
- **WHEN** Pi uses the Apple Terminal text fallback
- **THEN** the header shows the pihand wordmark and version instead of the block mark

<!-- focused-spec:id=PH-02.llama-sdk-exception -->
#### Scenario: An unavailable built-in llama.cpp integration does not block startup
- **WHEN** the installed SDK-backed ph creates a session on a Pi version whose public SDK does not expose the built-in llama.cpp extension
- **THEN** ph does not implicitly register that extension’s provider or its `/llama` command, continues to honor explicitly configured providers and extensions, and requires no configuration or session migration

#### Scenario: Startup dialog colors can fall back without changing chat themes
- **WHEN** the installed SDK-backed ph opens a session selector or trust dialog before the normal interactive chat on a Pi version without public startup theme registration and color discovery
- **THEN** the dialog can use fallback colors without changing the configured theme, package loading or trust policy of the running chat

## ADDED Requirements

### Requirement: PH-26 · Clean noninteractive output
In a working session, ph MUST keep ordinary extension stream writes out of the answer or protocol stream, including during initial extension loading.

<!-- focused-spec:id=PH-26.print-output -->
#### Scenario: Text and JSON preserve their output when extensions print
- **WHEN** an extension writes via console or the Node stdout stream during load, a text/JSON session, or shutdown
- **THEN** those writes go to stderr, text stdout carries only the answer, and JSON stdout carries the native session header and ordered Pi events without extra lines

<!-- focused-spec:id=PH-26.rpc-output -->
#### Scenario: RPC protects startup and subsequent sessions
- **WHEN** an extension writes through the Node stdout stream before RPC starts or during initial and replacement sessions
- **THEN** stdout carries only valid RPC events and responses, and the extension output goes to stderr

<!-- focused-spec:id=PH-26.print-error -->
#### Scenario: A failed text request does not emit a false answer
- **WHEN** a provider request terminates with an error in print text mode
- **THEN** ph reports the failure on stderr and exits nonzero without answer bytes on stdout
