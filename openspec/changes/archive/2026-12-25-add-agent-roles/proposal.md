# Proposal

## Why

Every agent sees the whole graph today, so a reviewer inherits the author's assumptions and a specialist reads far more than it needs. A role names what one kind of agent should see. Before any agent runs behind one, people need to see what a role selects, how big it is and whether hiding content helps at all.

## What Changes

- **Roles in the project config:** a `roles` object in `.tg/config.json`. Each role has a purpose, optional Cypher queries that select what it sees, folders and types it never sees, how the rest appears, and a token budget.
- **`tg role list` and `tg role show <name>`:** what a role sees and hides, by type, with an estimated size against its budget.
- **`tg role show <name> --content`:** the visible text itself, scenario steps included, with links to hidden sections redacted, for agents without MCP and for the experiment below. `--subject <change>` adds the draft under review, never redacted.
- **`tg role resolve <marker>`:** turns the opaque id a limited agent cites back into the section, for an agent or person who sees everything.
- **Checks:** `tg ontology check` reports a role whose query fails, names an unknown type or edge type, or selects nothing.
- **An experiment:** 27 reviews that compare full content, content with decisions hidden behind markers, and selected content. Its result decides which kinds of role `add-role-mcp` ships, if any.

No breaking change: a project without `roles` sees no difference.

A role is a **Focus lens** as `CONTEXT.md` defines it, not a security boundary. An agent with file tools can still open the docs. Keeping secrets (a **Disclosure lens**) is out of scope.

## Capabilities

### New Capabilities
- `tg-roles`: declaring roles, deciding what each role sees, showing and checking a role, and resolving hidden markers.

### Modified Capabilities

None. `tg ontology check` gains findings through a requirement of `tg-roles`; [[openspec:tg-cli#Ontology check]] keeps its behavior.

## Impact

- **Code:**
  - `packages/core/src/config.ts`: the `roles` key, and the generated `spec/tg-config.schema.json`.
  - `packages/core/src/openspec/index.ts`: the full text of a requirement and the steps of a scenario, which the spec index does not keep today.
  - `packages/core/src/roles/` (new): visibility over a graph, markers and link redaction. It is pure, so the plugin can use it.
  - `packages/cli/src/commands/role.mts` (new), `packages/cli/src/commands/ontology.mts`, `packages/cli/src/config.mts` (`CONFIG_KEYS`).
- **lat.md sections touched:** [[cli#Agent integration]], [[cli#Code ontology]], [[architecture#Shared project config]], a new `## Roles` section in `lat.md/cli.md`, [[roadmap#Roadmap#Roles for agents]] and a new test spec file `lat.md/tests/tg-roles.md`.
- **Binding decisions:**
  - [[architecture#Source of truth]]: a role is a selection computed on demand; nothing is stored.
  - [[query-engine#Supported subset]]: role queries run on the built-in engine, which has no `UNION`.
- **Requirements added:** [[openspec:tg-roles#Role declaration]], [[openspec:tg-roles#Broken role is unusable]], [[openspec:tg-roles#Role selection]], [[openspec:tg-roles#Role exclusion]], [[openspec:tg-roles#Code stays visible]], [[openspec:tg-roles#Hidden content appearance]], [[openspec:tg-roles#Ids of visible nodes]], [[openspec:tg-roles#Hidden links in visible text]], [[openspec:tg-roles#Role listing]], [[openspec:tg-roles#Role preview]], [[openspec:tg-roles#Role content]], [[openspec:tg-roles#Review subject]], [[openspec:tg-roles#Marker resolution]] and [[openspec:tg-roles#Roles checked against the ontology]].
