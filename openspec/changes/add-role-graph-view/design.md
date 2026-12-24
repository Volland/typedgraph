# Design

## Context

See proposal.md for the motivation. The plugin already reads `.tg/config.json` through the vault adapter (`packages/plugin/src/tg-config.ts`), holds the vault as a `Graph`, and filters what it draws with `ViewFilters` before layout. In this graph a node is a whole note, with no `Section` label, so a role written for the CLI's section graph can select nothing here.

- The plugin's engine has a path depth limit but no timeout, and it runs on the interface thread.
- The plugin watches the config only while settings sync is on.
- The example vault has no docs folder, so `tg role show` cannot run on it.

## Goals / Non-Goals

**Goals:**
- The same visibility function as the CLI, so a role means the same rules in both.

**Non-Goals:**
- Showing what an agent sees. The two graphs have different nodes.
- Editing roles in Obsidian.
- Hiding notes from the rest of Obsidian. This filters one view.

## Decisions

**1. The role is a separate step before `ViewFilters`.** `ViewFilters` works on types and values of drawn nodes; a role is a set of ids computed on the whole graph. Applying it first keeps counts and values honest.
- Rejected: translating a role into type and value filters. A query cannot be expressed that way.

**2. The role runs on the whole vault graph, not on the nodes in view.** A path in a query may pass through notes that are not drawn.

**3. Visibility is computed again when the graph version or the config changes,** not on each redraw.

**4. An unusable role does not fall back to everything.** This follows [[openspec:tg-roles#Broken role is unusable]].

**5. The choice is not saved.** A role left on from last week would look like missing notes. This matches the other filters, which last while the view is open.

**6. Role queries get their own engine options, with a limit of one second for each role.** The limit covers only role queries, so a user's own query behaves as before. The picker opens first and evaluates roles one at a time, yielding between them. When notes change, only the chosen role is evaluated again; the numbers of the others wait until the controls are next opened.

**7. A table is shown as it is, with a notice.** Its rows can hold counts and values that no longer name a node, so removing rows would give wrong numbers without saying so.
- Rejected: running the query on a limited graph. That needs `limitGraph` from `add-role-mcp`, and a query a person writes would silently give a different answer.

## Risks / Trade-offs

- [A role that names `Section` selects nothing in a vault] → The picker shows the number of visible notes beside each role, so a count of 0 is seen before choosing it.
- [A slow query blocks the interface for up to a second] → Accepted, for each role when the controls open, and for the chosen role after an edit. A role over the limit is not tried again until the graph or the config changes.
