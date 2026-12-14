# Spec Delta

## MODIFIED Requirements

### Requirement: PH-04 · Minimal prompt
The provider prompt MUST contain only the Pilcrow instructions and allowed Pi context and metadata.

#### Scenario: Minimal prompt contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given a new prompt, the model receives at most 200 words of Pilcrow-authored prose explaining autonomy, the active execution tools (`bash` and `codemode` in the default profile), nested tool discovery, context editing, the meter and completion by replying without a tool call. The prompt describes transcript editing in system instructions outside the editable conversation, including automatic adoption and preserving the task, constraints, key decisions, evidence, and next steps in a rewrite. It assigns the agent ownership of its approach and directs it to work accurately and efficiently. When editing is available, it also assigns the agent ownership of context and tells it to trim or summarize spent output after substantial steps before continuing. It explains how to use the request-local meter to monitor context. At completion it asks for the result and, when applicable, the artifact location. Only interactive terminal sessions include short progress guidance in the user’s language; print, JSON, and RPC do not. It advertises only currently eligible access routes and never advertises the former `context_memory` callable. Pi's stock instructions and undiscovered workspace text are absent. Pi-discovered `AGENTS.md` or `CLAUDE.md` files are included by default in native discovery order; `--no-context-files` opts out. Automatic prompt-template injection remains disabled. Discovered context files and Pi-generated tool, MCP, and skill metadata do not count toward the Pilcrow prose limit.

<!-- focused-spec:id=PH-04.context-files -->
#### Scenario: Project context uses Pi discovery and opt-out
- **WHEN** Pi discovers both profile and project instructions
- **THEN** the provider receives them in native order by default and neither when context files are disabled

<!-- focused-spec:id=PH-25.prompt-access -->
#### Scenario: The model sees only the available transcript access routes
- **WHEN** an ordinary request is built with Bash only, Codemode only, both, or neither route available, including after a rewrite and reopen
- **THEN** the system prompt explains how to use the meter and how to conclude in all cases; when at least one edit route is available, it also explains automatic adoption and carrying forward the task, constraints, key decisions, evidence, and next steps, advertises only the applicable access syntax (`PILCROW_CONTEXT_FILE` in eligible Bash, `await context_path()` in Codemode), and omits the editing instructions when neither route is available; neither the instructions nor a live path appears in the editable transcript

<!-- focused-spec:id=PH-04.interactive-progress -->
#### Scenario: Only interactive terminals receive progress guidance
- **WHEN** `pc` builds an ordinary request for a native interactive terminal, including one with no transcript tool available, or for print, JSON, or RPC mode
- **THEN** only the interactive prompt asks for a brief update before the first tool and at meaningful findings, changes of plan, or blockers; updates use the user’s language and accompany a tool call when work remains. Both interactive and headless prompts ask for the result and any applicable artifact location in a final tool-free reply, within the 200-word authored budget.

<!-- focused-spec:id=PH-04.task-agency -->
#### Scenario: The prompt gives the agent ownership of its approach
- **WHEN** an ordinary provider request is made with or without transcript editing tools
- **THEN** its system prompt directs the agent to take responsibility for the task and choose an accurate and efficient approach, without changing the existing workspace-authority boundary

<!-- focused-spec:id=PH-04.context-agency -->
#### Scenario: The prompt calls for proactive context maintenance when editing is available
- **WHEN** an ordinary provider request is made with Bash, Codemode, both, or neither as a transcript editing route
- **THEN** if editing is available, its system prompt gives the agent responsibility for keeping context focused and tells it to trim or summarize spent output after substantial steps before continuing; if editing is unavailable, the prompt omits that editing directive
