# Proposal

## Why

A role is declared once in `.tg/config.json`, but a person can only read it as a list in the terminal. The Graph view can offer it as a named filter over notes, such as "what security cares about".

It does not show what an agent sees. An agent's graph holds sections, requirements and scenarios; the vault's graph holds whole notes. `tg role show` remains the way to check an agent's view.

It waited for a request, as [[roadmap#Roadmap#Operating rules]] asks; the maintainer asked for it on Dec 26, 2026.

## What Changes

- **A role picker in the Graph view's controls:** choosing a role shows only what it sees; "Everything" turns it off.
- **Hidden neighbors are counted:** a line says how many nodes of the current view the role hides, so a person can tell a small graph from a limited one. The line stays when the controls are closed.
- **Broken and slow roles are named** in the picker with their reason, and cannot be chosen.

Titles are always hidden with their nodes here: `outside` is for agents, and a person can turn the role off. The view reads roles and never writes them. The VS Code graph and `graph-query` blocks are out of scope.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `graph-view`: new requirements for the role picker and for roles that cannot be used. [[openspec:graph-view#Graph view filters]] keeps its behavior and applies on top of a role.
- `schema-notes`: `.tg/config.json` is watched whether or not settings are synced with it.

## Impact

- **Code:** `packages/plugin/src/view/graph-view.ts` and `graph-filters.ts`, `packages/graph-ui/src/view-filters.ts`, and `packages/plugin/src/tg-config.ts` and `main.ts` to read `roles` and watch the config when settings sync is off. Visibility comes from `packages/core/src/roles/`.
- **lat.md sections touched:** [[visualization#Graph view filters]], [[architecture#Shared project config]] and `lat.md/tests/graph-view.md`.
- **Depends on:** `add-agent-roles`. It does not need `add-role-mcp`.
- **Requirements added:** [[openspec:graph-view#Role picker]], [[openspec:graph-view#Chosen role stays visible]], [[openspec:graph-view#Role with other filters]] and [[openspec:graph-view#Roles that cannot be used]].
