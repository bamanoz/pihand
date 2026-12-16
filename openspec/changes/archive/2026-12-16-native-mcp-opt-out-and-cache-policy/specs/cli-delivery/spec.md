## ADDED Requirements

### Requirement: PH-39 · Native cache warming policy

`pc` MUST honor the selected profile’s native Pi `cacheWarming` setting and defer to Pi’s default when the setting is absent. Pilcrow MUST NOT force a cache warming mode or alter normal prompt caching as part of this policy.

<!-- focused-spec:id=PH-39.native-cache-mode -->
#### Scenario: A working session reports the effective Pi cache warming mode
- **WHEN** `pc` starts with `cacheWarming` set to `off` or `streaming`, or the setting is absent from the selected profile
- **THEN** Pi’s session status reports `off`, `streaming`, or the pinned Pi default (`idle` in 1.10.0), respectively
