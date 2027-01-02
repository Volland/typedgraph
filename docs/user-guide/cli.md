---
description: "Look up every tg command, with its options and what it does."
icon: square-terminal
---
# Commands {#cli}

*Check, search and query a project's docs from the command line with `tg`.*

`tg` reads and checks the docs in a project's `lat.md/` folder, in the same format as [lat.md](../../articles/tg-and-lat-md-compared.md). Install it with npm:

```bash
npm install -g @typedgraph/cli
```

Besides plain links, a section can have typed edges. They are list items after its first paragraph:

```markdown title="lat.md/decisions.md"
## Short-lived access tokens

Access tokens expire after 15 minutes.

- motivated_by:: [[constraints#GDPR]] {since: 2}
```

In `tg cypher` this is an edge with a name and properties. For lat.md it stays an ordinary wiki link.

`tg` finds the project by itself, from any folder inside it: it goes up to the nearest folder with a `lat.md/`, a `tg.md/` or a `.tg/` in it. Use `--dir` to name another one.

Commands that read the graph print JSON for scripts with `--json`.

## Available commands

| Commands | What they do |
| --- | --- |
| [`tg search`](cli/search.md#tg-search), [`tg locate`](cli/search.md#tg-locate), [`tg section`](cli/search.md#tg-section), [`tg refs`](cli/search.md#tg-refs), [`tg expand`](cli/search.md#tg-expand), [`tg reindex`](cli/search.md#tg-reindex) | Find sections and requirements, and read them with their links. |
| [`tg check`](cli/check.md#tg-check), [`tg validate`](cli/check.md#tg-validate), [`tg okf`](cli/check.md#tg-okf) | Validate links, schema notes and Open Knowledge Format folders. |
| [`tg cypher`](cli/query.md#tg-cypher), [`tg edges`](cli/query.md#tg-edges) | Ask the graph questions, and list the edges written in code. |
| [`tg ontology`](cli/ontology.md#tg-ontology) | List and check the types, and exchange them as SHACL or OWL. See [Export and import](export.md). |
| [`tg context`](cli/trace.md#tg-context), [`tg impact`](cli/trace.md#tg-impact), [`tg drift`](cli/trace.md#tg-drift), [`tg review`](cli/trace.md#tg-review), [`tg trace`](cli/trace.md#tg-trace) | Connect code with its requirements and decisions. See [Changes and review](changes.md). |
| [`tg record`](cli/edit.md#tg-record), [`tg link`](cli/edit.md#tg-link), [`tg unlink`](cli/edit.md#tg-unlink), [`tg dashboard`](cli/edit.md#tg-dashboard), [`tg sync`](cli/edit.md#tg-sync) | Add sections, edges and dashboards. See [Agent writes](writes.md). |
| [`tg mcp`](cli/agents.md#tg-mcp), [`tg hook`](cli/agents.md#tg-hook), [`tg role`](cli/agents.md#tg-role), [`tg sessions`](cli/agents.md#tg-sessions), [`tg harvest`](cli/agents.md#tg-harvest) | Connect agents and search their past sessions. See [Agents and hooks](agents.md) and [Roles](roles.md). |
| [`tg init`](cli/setup.md#tg-init), [`tg upgrade`](cli/setup.md#tg-upgrade), [`tg migrate`](cli/setup.md#tg-migrate), [`tg export`](cli/setup.md#tg-export), [`tg import`](cli/setup.md#tg-import), [`tg completion`](cli/setup.md#tg-completion), [`tg gen`](cli/setup.md#tg-gen) | Set a project up, and move data in and out. See [Agents and hooks](agents.md) and [Export and import](export.md). |
| [`tg help`](cli/help.md#tg-help) | Show the options of a command, or a help topic. |

## Global options

Every command takes these, before or after its name.

```tg-help
tg
```

## Exit codes

Scripts and CI can tell from the exit code how a command ended. The help of each command says what its codes mean.

```tg-exit-codes
0 success
1 the command has findings, or found nothing
2 wrong usage, or an internal error
```

## The ontology folder {#schema-folder}

The ontology is in `Types/` unless you choose another folder. To set a project up with a folder of your own, run:

```bash
tg init --schema-folder Ontology
```

This writes the ontology notes there and records the folder as `schemaFolder` in the committed [`.tg/config.json`](#config-file). Later commands use it, and so do:

- the Obsidian plugin, with its setting *Sync settings with .tg/config.json*
- the VS Code extension, unless its setting `typegraph.schemaFolder` names another folder

To use another folder just once, give `--schema-folder` to `cypher`, `gen`, `init`, `migrate`, `ontology`, `sync`, `upgrade` or `validate`.

## Config file

```tg-help
tg help config-file
```

```json title=".tg/config.json"
{
  "schemaFolder": "Ontology",
  "notes": ["manuscript", "!manuscript/drafts"],
  "sync": { "inverseEdges": { "placement": "end" } },
  "roles": {
    "reviewer": { "purpose": "Review designs", "select": ["MATCH (d:Decision) RETURN d"] }
  }
}
```

See [Roles](roles.md) for the `roles` key. In a terminal, `tg help config-file` prints this.

## Finding codes

```tg-help
tg help diagnostics
```

In a terminal, `tg help diagnostics` prints this.
