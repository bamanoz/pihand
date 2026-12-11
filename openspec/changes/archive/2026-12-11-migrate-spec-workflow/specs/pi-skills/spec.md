# Native Pi skill loading

## Purpose
Discover and invoke Pi-format skills through the native loader, subject to the selected profile and project trust.

## ADDED Requirements

### Requirement: PH-16 · Native skill discovery
Skills MUST follow native Pi discovery, precedence and trust.

#### Scenario: Native skill discovery contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given Pi-format skills in native profile, shared user, and project sources, installed `ph` uses Pi's loader and precedence. Pi discovers skills in `<agent-dir>/skills/`, `~/.agents/skills/`, the trusted working directory's `.pi/skills/`, and `.agents/skills/` along the trusted project ancestry up to the Git root (filesystem root outside Git). Native settings, packages, `--skill`, and `--no-skills` apply as in Pi. The provider sees eligible names, descriptions and paths, not skill bodies until requested. Explicit `/skill:name` works for loaded skills, including those with `disable-model-invocation`. Untrusted project skills are not loaded automatically, and `.agents/` is not a settings or extension root.

#### Scenario: Eligible native skills are discoverable without loading their bodies
- **WHEN** Pi recognizes a trusted project skill that is eligible for model discovery
- **THEN** the provider gets its name, description and path, not its body until requested
