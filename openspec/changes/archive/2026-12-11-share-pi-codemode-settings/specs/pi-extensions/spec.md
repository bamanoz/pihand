## MODIFIED Requirements

### Requirement: PH-15 · Extension tool compatibility
Compatible extension tools MUST retain Pi behavior through Codemode.

#### Scenario: Extension tool compatibility contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

An active `direct` tool or a `codemode`/`deferred` tool can be used through Codemode without adding a provider tool declaration, including after reload. Existing Pi exposure values are unchanged. Bridged calls preserve Pi tool hooks and structured results, including the MCP result envelope. `hidden` and `model-only` tools do not gain script access. Extensions that require direct declarations, replace the prompt or provider requests, replace pihand tools, or disable compaction are not guaranteed compatible. Extension code runs with Pi's local authority.

#### Scenario: Eligible nested tools keep their exposure and Pi hooks
- **WHEN** Codemode calls an active direct, codemode or deferred tool
- **THEN** it uses Pi’s normal hooks and structured results without changing that tool's declaration status
