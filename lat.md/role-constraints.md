---
type: Constraint
source: "Claude Code documentation on subagents, hooks and MCP servers, read Dec 23, 2026"
openspec: [tg-agent-integration]
---
# Role Constraints

Rules of Claude Code that shape how an agent is put behind a role. Nobody here chose them. See [[cli#Roles]].

## Plugin agents ignore hooks and servers

Claude Code ignores `hooks` and `mcpServers` in agents that a plugin provides, so an agent behind a role has to be a file in the project.

- constrains:: [[cli#Roles#Agent file for Claude Code]] {strength: must, note: "requirement Role agent file in the tg-agent-integration spec"}

## CLAUDE.md left out only by newer versions

`omitClaudeMd` needs Claude Code 2.1.271 or later. Older versions ignore it without an error and load the project's instructions, which can name hidden decisions.

- constrains:: [[cli#Roles#Agent file for Claude Code]] {strength: must, note: "tg role agent names the version, since tg cannot check it reliably"}

## Untrusted folders skip servers and hooks

Inline MCP servers and hooks of a project agent run only once the folder is trusted, and a `-p` session does not make it so. The agent itself still runs, without its tools and guard.

- constrains:: [[cli#Roles#Agent file for Claude Code]] {strength: must, note: "the agent's text tells it to stop when the tg tools are missing"}
- constrains:: [[cli#Roles#Guard fails closed]] {strength: must}
