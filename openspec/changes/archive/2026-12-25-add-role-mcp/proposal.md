# Proposal

## Why

`add-agent-roles` lets a project declare what a reviewer or a security specialist should see, but an agent still reaches everything through `tg mcp`. This change puts an agent behind a role: a server that serves only that role, and a Claude Code agent file that uses it.

The experiment in `add-agent-roles` judged hiding and selecting apart (`docs/research/roles-experiment.md`). Selecting passed and hiding did not, so this change serves only roles that have a `select`.

## What Changes

- **`tg mcp --role <name>`:** serves eight read tools, limited to what the role sees. The role is fixed when the server starts, so an agent cannot change it.
- **No writing and no analysis behind a role:** `tg_record`, `tg_link`, `tg_check`, `tg_trace`, `tg_impact`, `tg_drift`, `tg_review`, `tg_edges` and the session tools are not listed.
- **`tg role agent <name>`:** prints a Claude Code agent file for a role, or writes it to `.claude/agents/` with `--write`.
- **A read guard:** `tg hook claude PreToolUse --role <name>` stops that agent from opening the docs with `Read`, `Grep` or `Glob`. The files of an active OpenSpec change stay readable, because they are the draft it reviews.
- **Requirements in `tg section` and `tg locate`:** both accept `openspec:` and other spec ids, with or without a role. Today no command prints a scenario's steps. Behind a role, `tg_search` finds requirements too.

No breaking change: `tg mcp` without `--role` lists the same tools, and queries that match a section today still give it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `tg-agent-integration`: new requirements cover the role server, its results, the agent file and the read guard. [[openspec:tg-agent-integration#MCP server]] is not modified: `add-hybrid-ranking` rewrites it as well, and the change archived second would undo the other.
- `tg-check`: a new requirement for spec ids in `tg locate` and `tg section`. [[openspec:tg-check#Locate and section]] keeps its behavior.

## Impact

- **Code:** `packages/cli/src/commands/mcp.mts`, `mcp-server.mts`, `role.mts` and `hook.mts`; the eight commands the tools wrap (`read.mts`, `search.mts`, `context.mts`, `graph.mts`, `ontology.mts`); `packages/core/src/roles/` for the limited graph.
- **lat.md sections touched:** [[cli#Agent integration]], [[cli#Agent integration#Write tools]], [[cli#Change context]], the `## Roles` section from `add-agent-roles`, and `lat.md/tests/tg-roles.md`.
- **Binding decisions:**
  - [[cli#Agent writes#Agents propose, people decide]]: a role server cannot write at all.
  - [[cli#Change context#Context is data]]: served text stays marked as documentation, not instructions.
- **External constraints (Claude Code docs, read Dec 23, 2026):**
  - Plugin agents ignore `hooks` and `mcpServers`, so the file must live in the project.
  - `omitClaudeMd` needs Claude Code 2.1.271 or later; older versions ignore it without an error.
  - Inline MCP servers and hooks of a project agent run only once the folder is trusted, and a `-p` session does not count as trusted.
- **Depends on:** `add-agent-roles`.
- **Requirements added:** [[openspec:tg-agent-integration#Role server]], [[openspec:tg-agent-integration#Role ontology listing]], [[openspec:tg-agent-integration#Role server start]], [[openspec:tg-agent-integration#Role results]], [[openspec:tg-agent-integration#Role requirement lookup]], [[openspec:tg-agent-integration#Role graph queries]], [[openspec:tg-agent-integration#Role context]], [[openspec:tg-agent-integration#Role search cache]], [[openspec:tg-agent-integration#Role agent file]], [[openspec:tg-agent-integration#Role read guard]], [[openspec:tg-agent-integration#Draft readable behind a role]] and [[openspec:tg-check#Spec ids in locate and section]].
