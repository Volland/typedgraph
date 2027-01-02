---
page: blog-graph-view-roles
pageTitle: "Roles in the Graph View"
description: "Name the questions you ask your Obsidian vault as roles and switch between them in the Typed Graph view: three roles for the demo vault, how they work with filters and queries, and what happens when one breaks."
date: "26 December 2026"
summary: "Name the questions you ask your vault, such as who works with whom or what a paper is about, and switch between them in the Graph view. Three roles for the demo vault, how they work with filters and queries, and what happens when one breaks. New in 0.43."
tags: [Obsidian, Guide]
order: 2
related: {page: blog-agent-roles.html, title: "Give your reviewer less to read: roles for agents"}
---
# One graph, several readers: roles in the Graph view

*A vault that grows for a year answers many questions, and its graph shows all of them at once. Typed Graph 0.43 lets you name the questions as roles and switch between them in the Obsidian Graph view. The examples use the demo vault, so you can follow along.*

---

## The graph that shows everything

Open the note about Alice in the [example vault](example.html) and the Graph view draws her with her ten neighbors: colleagues, her employer, the projects she leads, a paper, two topics. That is right, and it is also three different pictures on top of each other. One is about who works with whom. One is about what she reads. One is about what gets built.

You could hide node types by hand, or write a query each time. Both work, and both are gone tomorrow. A role is the version you keep: a name, a purpose and a rule for what belongs in the picture.

## Three roles for one vault

Create `.tg/config.json` in the root of the vault. Obsidian does not show folders that start with a dot, so use a text editor:

```json
{
  "roles": {
    "people": {
      "purpose": "Who works where and who knows whom",
      "select": [
        "MATCH (p:Person) RETURN p",
        "MATCH (c:Company) RETURN c"
      ]
    },
    "reading": {
      "purpose": "Papers and what they are about",
      "select": [
        "MATCH (p:Paper) RETURN p",
        "MATCH (:Paper)-[:about]->(t) RETURN t"
      ]
    },
    "newcomer": {
      "purpose": "Everything but the sandbox, the guide and the schemas",
      "exclude": { "folders": ["Sandbox", "Guide", "Types"] }
    }
  }
}
```

There are two ways to say what a role sees. `select` starts from nothing and adds what its queries return. `exclude` starts from everything, or from the selection, and takes folders and types away. The queries are the same openCypher you write in a `graph-query` block, and each one returns nodes.

Look at the second query of `reading`. It does not ask for every topic, only for topics that a paper is about. A type filter cannot say that, because it is a statement about an edge.

## Choose one

Open the Graph view and click the gear, **Graph controls**. A **Role** section lists each role with its purpose and the number of notes it sees in the whole vault, below **Everything**:

| Role | Notes |
|---|---|
| Everything | |
| people | 7 |
| reading | 4 |
| newcomer | 17 |

Choose `people` while the view follows Alice. The projects, the paper and the topics leave, with their edges. Six nodes stay, and so do the nine edges between them, among them *knows*, *mentors*, *works_at* and *distrusts*. A line above the graph keeps count, with a link back:

```text
Role people: 5 nodes of this view hidden   Show everything
```

Now choose `reading`:

```text
Role reading: 7 nodes of this view hidden; the followed note is outside the role
```

You see her paper and her two topics. Alice is not a paper, but she stays, because a view that follows a note and does not show it would be confusing. The line says she is there as an exception.

That line stays when you close the controls. A filter you have forgotten looks exactly like missing notes, so the view always says that one is on. For the same reason the choice is not saved: close the view, and the next one starts with everything.

## How it works with the rest of the view

- **The role comes first, then your filters.** The **Node types** section offers only the types and values the role leaves, so you can narrow further from there. *Clear filters* does not touch the role.
- **Expanding respects it.** Expand a node and you get only the neighbors the role sees.
- **It follows you.** The role stays on as you move from note to note.
- **It applies to graph queries.** Run a query that draws a graph, and the role filters the result.
- **It does not apply to tables.** A table may hold counts, and a count does not say which notes went into it. Removing some rows would give you wrong numbers without telling you, so the view shows the whole table with a notice.

Edit `.tg/config.json` while the view is open and the picker follows.

## When a role breaks

A role with a mistake in it is listed as *unavailable*, with the reason. So is one whose queries take longer than a second, since they run in the same thread as the rest of Obsidian.

If the role you are using breaks, the view shows only the followed note and tells you why. It does not go back to showing everything. You would take that picture for what the role sees, and it would be wrong.

## The same roles, for agents

Roles were built for coding agents first. The `tg` command line reads the same file, and `tg role agent` puts a Claude Code agent behind a role, so a reviewer works from a few pages and not the whole docs folder. [Give your reviewer less to read](roles-for-agents.md) covers that side.

The file is shared, but the two graphs are not the same:

| | In Obsidian | In `tg` |
|---|---|---|
| A node is | a whole note | a section, a requirement or a scenario |
| It covers | the vault | `lat.md/`, specs, code and any notes you configure |
| `MATCH (r:Requirement)` finds | notes with `type: Requirement` | requirements in your spec files too |

So a role written for an agent can show **0** in the picker. Nothing is broken: a role that selects requirements finds none in a vault that has no such notes. To see what an agent gets, run `tg role show <name>`. The Graph view is for people.

It also means that a role is not a lock. It leaves notes out of a picture. They are still in the vault, in search and in the file list.

## Roles worth having

Name a role after a question you ask more than once.

- **A project lead:** decisions and the constraints behind them, for the weekly look at what is settled.
- **A writer:** sources and claims, without the daily notes around them.
- **Someone new:** everything but the archive, the templates and the sandbox. This one needs only `exclude`, and it is the easiest to start with.
- **You, showing the vault to others:** a role that leaves out the private folder keeps it off the graph on a shared screen, as long as you do not open a note in it. It is a convenience and not protection.

If you use a filter once, set it by hand. If you set the same filter a third time, give it a name.

## Try it

Update the Typed Graph plugin to 0.43 or later, or open the [demo vault](example.html), add the file above and follow Alice. The details are in the docs under [Graph view](docs/graph-view.html#graph-view) and [Roles](docs/roles.html#roles).
