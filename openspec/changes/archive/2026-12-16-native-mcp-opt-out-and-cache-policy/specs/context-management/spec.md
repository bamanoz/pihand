## MODIFIED Requirements

### Requirement: PH-09 · Native safety net

Pilcrow MUST delegate automatic threshold compaction and context overflow recovery to Pi, honoring the effective native settings and defaults without overriding them or adding a separate compaction or recovery policy. Manual compaction MUST remain available under Pi’s normal rules. Native compaction MUST continue to consume the working projection specified by PH-25.

#### Scenario: Native safety net contract
- **WHEN** Pi evaluates the current working projection or receives a provider context overflow
- **THEN** its native settings and compaction policy govern the outcome without a Pilcrow override or separate recovery path

<!-- focused-spec:id=PH-09.native-threshold-policy -->
#### Scenario: Native threshold compaction follows the effective setting
- **WHEN** a session with compactable history crosses the native Pi threshold, with `compaction.enabled` unset or explicitly `false`
- **THEN** Pi can automatically compact the history at its enabled default and does not trigger threshold compaction when the setting is `false`

<!-- focused-spec:id=PH-09.native-overflow-policy -->
#### Scenario: Pi handles an explicit context overflow
- **WHEN** the provider rejects a request with `context_length_exceeded` for a session with compactable history, with `compaction.enabled` unset or explicitly `false`
- **THEN** at its enabled default, Pi can compact and retry the failed turn once; a repeated overflow ends recovery. With `false`, the overflow does not trigger automatic compaction or a recovery retry. A recovery summary can itself take multiple provider requests.

<!-- focused-spec:id=PH-09.manual-compact-while-off -->
#### Scenario: Manual compaction remains available when automatic compaction is off
- **WHEN** the user requests native manual compaction with `compaction.enabled` set to `false` and the history is compactable
- **THEN** Pi can compact the history without enabling either automatic path
