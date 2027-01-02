---
description: "Show each person or agent only the part of the graph they need."
icon: users
---
# Roles

*Name a part of the graph once, and let an agent, a command or the Graph view work from it.*

A role says which part of the graph one kind of reader works from: a security reviewer sees the constraints, a tester sees the requirements it tests. Agents work behind a role through `tg`, and people choose one as a filter in the Obsidian Graph view. **A role focuses its reader and is not access control**: whoever can open the files can read what it hides.

Since 0.45, `tg init` offers the roles `reviewer`, `security` and `qa` to a project that has none, each with a Claude Code agent. `tg init --roles qa` adds one by name, and `--roles none` leaves them out. A role you declared is never changed.

Declare your own in `.tg/config.json`, which is committed with the project:

```json title=".tg/config.json"
{
  "roles": {
    "security": {
      "purpose": "Check that a change respects every constraint",
      "select": [
        "MATCH (c:Constraint) RETURN c",
        "MATCH (:Constraint)-[:constrains]->(x) RETURN x"
      ],
      "exclude": { "folders": ["lat.md/private"], "types": ["Decision"] },
      "outside": "marker",
      "budget": 4000
    }
  }
}
```

|  |  |
| --- | --- |
| name | Lowercase letters, digits and hyphens, starting with a letter. |
| `purpose` | Required. What this reader is for, in a sentence. An agent gets it as its instruction. |
| `select` | Cypher queries. The role sees everything they return together. Each must return nodes, paths or lists of them, not values such as `c.title`. Selecting a requirement brings its scenarios; selecting a section does not bring its child sections. Without `select` the role sees all that `exclude` leaves. |
| `exclude` | `folders` and `types` the role never sees, whatever `select` returns. It covers subtypes and everything a hidden node contains. |
| `outside` | How hidden content appears. `marker` (default): its type and an opaque id such as `hidden:security/e8505d19`. `title`: its type and title, with excluded content still as a marker. `silent`: nothing, as if it did not exist. |
| `budget` | Estimated tokens, 50 to 20000, default 1500. `tg role list` warns when the role's text is larger, and `tg_context` behind the role never returns more. |

Code is always visible, since a role chooses intent and not code. Two things to watch for:

- A comparison with a missing property is never true, so `d.status <> 'superseded'` also leaves out decisions without a `status`. Write `coalesce(d.status, '') <> 'superseded'`.
- In a docs file, only the sections below the title have the file's type. `exclude.types` therefore leaves the title and its paragraph visible; exclude the folder to hide those too.

## Commands {#roles-commands}

Every option is listed in [Agent integration](cli/agents.md#tg-role).

|  |  |
| --- | --- |
| `tg role list` | Each role with its purpose, what it sees and its size against its budget. |
| `tg role show <name>` | What the role sees, by type, and how much it hides. Check this before an agent uses the role. |
| `tg role show <name> --content [--subject change]` | The text itself, with links to hidden content redacted: a prompt for any model. `--subject` adds an active OpenSpec change, whole and never redacted, as the draft to review. |
| `tg role resolve <marker>` | The section a marker cited in a review stands for. A renamed section no longer resolves. |
| `tg role agent <name> [--write]` | A Claude Code agent behind the role, printed or written to `.claude/agents/tg-<name>.md`. A file you changed by hand is kept. |
| `tg mcp --role <name>` | An MCP server for one role. |

## Agents behind a role {#roles-agents}

- **Any MCP client**: `tg mcp --role security` serves eight read tools (`tg_locate`, `tg_section`, `tg_refs`, `tg_search`, `tg_expand`, `tg_cypher`, `tg_context`, `tg_ontology`), and all of them respect the role. It refuses a role without `select`. The role is read once, at the start, so restart the server after you edit it; docs and code are read at each call. The server does not limit the client's own file tools.
- **Claude Code**: `tg role agent security --write` writes a subagent with that server, `Read`, `Grep` and `Glob`, and without `CLAUDE.md`. A hook blocks the file tools on docs, specs, notes and excluded folders, and leaves source code and the files of the change under review readable. It needs Claude Code 2.1.271 or later, `tg` on the `PATH` and a trusted folder. In an untrusted folder the agent has neither its tools nor the hook, and its instructions tell it to stop.
- **What it learns about hidden content**: with `marker`, search counts the hidden matches by type, `tg_context` lists a hidden decision that binds the code as a marker, and `tg_cypher` counts hidden nodes but gives no title or text. With `silent` all of these act as if the content did not exist.

## Roles in the Graph view {#roles-graph-view}

In Obsidian, open the Graph view and its **Graph controls** (the gear). The **Role** section lists each role with the number of notes it sees in the vault, and **Everything**. A role you choose removes the nodes it does not see and their edges.

- A line above the graph names the role and how many nodes of the view it hides, also with the controls closed, and has a link back to everything.
- The followed note always stays, marked as outside the role when it is.
- The role applies before the **Node types** filters, and expanding a node adds only neighbors the role sees. A query that returns a table is shown whole, with a notice.
- The choice lasts while the view is open and is not saved.
- A role that is broken or takes longer than a second is listed as unavailable with the reason. If the chosen role stops working, the view shows only the followed note and never falls back to everything.

The view filters whole notes, while an agent sees sections, requirements and scenarios. A role that selects requirements can show 0 notes here and still work for an agent; check that with `tg role show`.

## When a role is wrong {#roles-check}

An unknown or invalid key makes the whole role unusable, and no command falls back to showing everything. `tg ontology check` reports a broken role (`role-invalid`), a type or edge type that nothing declares (`role-unknown-name`) and a role that sees nothing (`role-empty`), unless one of its queries selects a type the project has nothing of yet.

Guides: [Give your reviewer less to read](../../articles/roles-for-agents.md) for agents, and [One graph, several readers](../../articles/roles-in-the-graph-view.md) for the Graph view.
