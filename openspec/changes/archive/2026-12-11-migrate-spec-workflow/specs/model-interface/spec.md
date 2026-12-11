# Freehand-style model interface

## Purpose
Expose the Freehand-style prompt and callable tools through Pi while keeping the provider-visible tool loadout minimal.

## ADDED Requirements

### Requirement: PH-04 · Minimal prompt
The provider prompt MUST contain only the pihand instructions and allowed Pi context and metadata.

#### Scenario: Minimal prompt contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Given a new prompt, the model receives at most 200 words of pihand-authored prose explaining autonomy, `bash` and `eval`, nested tool discovery, context editing, the meter and completion by replying without a tool call. Pi's stock instructions and undiscovered workspace text are absent. Pi-discovered `AGENTS.md` or `CLAUDE.md` files are included by default in native discovery order; `--no-context-files` opts out. Automatic prompt-template injection remains disabled. Discovered context files and Pi-generated tool, MCP, and skill metadata do not count toward the pihand prose limit.

<!-- focused-spec:id=PH-04.context-files -->
#### Scenario: Project context uses Pi discovery and opt-out
- **WHEN** Pi discovers both profile and project instructions
- **THEN** the provider receives them in native order by default and neither when context files are disabled

### Requirement: PH-05 · Two declared tools
Provider requests MUST declare only Bash and Eval; nested calls MUST follow Pi tool policy.

#### Scenario: Two declared tools contract
- **WHEN** the applicable conditions below arise
- **THEN** the following behavior applies:

Every ordinary model request declares exactly `bash` and `eval`, including after activation, MCP discovery, reload and reopen. The model can run `bash` directly. In either Eval language, `await api()` lists callable tools, `await api(name)` describes a callable tool and its input schema, and `await tool.name(args)` invokes it. Callable tools include Bash, `context_memory`, and permitted Pi extension and MCP tools. Out-of-profile direct calls cannot execute; `hidden` and `model-only` tools remain inaccessible through Eval, which cannot call itself. Bridged calls retain Pi's normal validation, hooks and access checks. Bash, JavaScript and Python run with local process authority; the bridge is not a sandbox and does not constrain direct filesystem or network access.

<!-- focused-spec:id=PH-05.python-tool-policy -->
#### Scenario: Python nested calls preserve Pi tool policy
- **WHEN** an Eval cell calls permitted and hook-denied tools through the Python bridge
- **THEN** the permitted call runs and the denied call reports the policy failure without running
