## MODIFIED Requirements

### Requirement: Bundled skills
The system SHALL ship eight skills and install all of them with `tg init --write` into the skills folder of every selected agent:
- `tg-docs`: docs maintenance;
- `tg-graph`: graph queries;
- `tg-trace`: OpenSpec traceability;
- `tg-impact`: change impact;
- `tg-audit`: spec audit;
- `tg-migrate`: lat.md to typed graph migration;
- `tg-team`: the team map, covering who owns, knows and decided what;
- `tg-harvest`: proposing intent from past agent sessions.

#### Scenario: Skills installed
- **WHEN** `tg init --write` runs for Claude Code
- **THEN** all eight skills exist under the project's skills directory

### Requirement: Claude Code registration
For Claude Code, `tg init --write` SHALL register `tg hook claude UserPromptSubmit` and `tg hook claude Stop` in `.claude/settings.json`. When `sessions.enabled` is true in `.tg/config.json`, `tg init --write`, `tg upgrade` and `tg sessions enable` SHALL also register `tg hook claude SessionEnd` and `tg hook claude SessionStart`. `tg init --write` SHALL register an MCP server `tg` (`tg mcp`) in `.mcp.json`. Every other setting, hook and server SHALL be preserved, and with `--migrate` the `lat` MCP server SHALL be removed.

#### Scenario: Other servers kept
- **WHEN** `.mcp.json` already defines a server `github` and `tg init --write` runs
- **THEN** `.mcp.json` defines both `github` and `tg`

#### Scenario: Session hook only when enabled
- **WHEN** `tg init --write` runs in a project without `sessions.enabled`
- **THEN** `.claude/settings.json` has no `SessionEnd` entry for `tg`

#### Scenario: Session hook when enabled
- **WHEN** `tg upgrade` runs in a project with `sessions.enabled: true`
- **THEN** `.claude/settings.json` has a `SessionEnd` entry running `tg hook claude SessionEnd` and a `SessionStart` entry running `tg hook claude SessionStart`

### Requirement: MCP server
The system SHALL serve the tools `tg_locate`, `tg_section`, `tg_refs`, `tg_search`, `tg_expand`, `tg_check`, `tg_cypher` and `tg_edges` over stdio MCP with `tg mcp`. Each SHALL share its implementation with the CLI command of the same name and be marked read-only unless it writes files. The server SHALL report the server name `tg` and the installed CLI version. Tools added by other capabilities, such as `tg_trace`, SHALL follow the same `tg_` naming. Tools that read the session cache (`tg_sessions_search`, `tg_sessions_show` and `tg_harvest`) SHALL be listed only when sessions are enabled.

#### Scenario: Cypher over docs and code
- **WHEN** an agent calls `tg_cypher` with a query over `Section` and `CodeSymbol` nodes
- **THEN** it receives the same `_type`-tagged result contract as the sidecar

#### Scenario: Tool names
- **WHEN** an MCP client lists the tools of `tg mcp`
- **THEN** every tool name starts with `tg_` and the list includes `tg_locate`, `tg_section`, `tg_refs`, `tg_search`, `tg_expand`, `tg_check`, `tg_cypher` and `tg_edges`

#### Scenario: Write tools marked
- **WHEN** an MCP client lists the tools of `tg mcp`
- **THEN** `tg_record` and `tg_link` are marked not read-only and not destructive, and every other tool is marked read-only

#### Scenario: Session tools gated
- **WHEN** an MCP client lists the tools of `tg mcp` in a project without sessions enabled
- **THEN** none of `tg_sessions_search`, `tg_sessions_show` and `tg_harvest` is listed

## ADDED Requirements

### Requirement: Codex session hooks
When Codex is a selected agent and `sessions.enabled` is true, `tg init --write`, `tg upgrade` and `tg sessions enable` SHALL register `tg hook codex SessionEnd` and `tg hook codex SessionStart` in the project's `.codex/hooks.json`, preserving every other hook. `tg sessions enable --off` SHALL remove them. The output SHALL say that Codex runs project hooks only in a trusted project.

#### Scenario: Codex hooks registered
- **WHEN** `tg sessions enable --agent codex` runs in a project set up for Codex
- **THEN** `.codex/hooks.json` has `SessionEnd` and `SessionStart` entries running `tg hook codex`, and any existing hook is kept
