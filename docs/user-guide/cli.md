---
description: "Look up every tg command, with its options and what it does."
icon: square-terminal
---
# Commands {#cli}

*Check, search and query a project's docs from the command line with `tg`.*

`tg` works on a `lat.md/` folder, the same format as [lat.md](../blog-tg-vs-lat-md.html). Sections can carry typed edges as well as plain links: a line `- motivated_by:: [[constraints#GDPR]] {since: 2}` after a section's leading paragraph is a named edge with properties in `tg cypher`, and an ordinary wiki link for lat.md. Install with `npm install -g @typedgraph/cli`. It finds the project by walking up to the nearest `lat.md/` or `.tg/` folder; `--dir` overrides. Exit codes: 0 ok, 1 findings, 2 usage or internal error. `--json` prints machine-readable output on read commands.

| Commands | What they do |
| --- | --- |
| [`tg search`](cli/search.html#tg-search), [`tg locate`](cli/search.html#tg-locate), [`tg section`](cli/search.html#tg-section), [`tg refs`](cli/search.html#tg-refs), [`tg expand`](cli/search.html#tg-expand) | Find sections and requirements, and read them with their links. |
| [`tg check`](cli/check.html#tg-check), [`tg validate`](cli/check.html#tg-validate), [`tg okf check`](cli/check.html#tg-okf-check) | Validate links, schema notes and Open Knowledge Format folders. |
| [`tg cypher`](cli/query.html#tg-cypher), [`tg edges`](cli/query.html#tg-edges), [`tg ontology`](cli/query.html#tg-ontology) | Ask the graph questions, and list its types and edges. |
| [`tg gen`](cli/setup.html#tg-gen), [`tg migrate`](cli/setup.html#tg-migrate) | Print agent instructions, and move a lat.md project to tg. |
| `tg init`, `tg hook`, `tg mcp` | See [Agents and hooks](agents.html#cli-agents). |
| `tg context`, `tg impact`, `tg drift`, `tg review`, `tg trace` | See [Changes and review](changes.html#changes). |
| `tg role` | See [Roles](roles.html#roles). |
| `tg record`, `tg link`, `tg unlink`, `tg dashboard` | See [Agent writes](writes.html#writes). |
| `tg export`, `tg import`, `tg ontology export`, `tg ontology import` | See [Export and import](export.html#export). |

## Global options {#global-options}

Every command takes these, before or after its name.

```tg-help
tg
```

## The ontology folder {#schema-folder}

Every command that reads or writes the ontology (`cypher`, `ontology`, `validate`, `schema`, `migrate`, `init`, `upgrade`) takes `--schema-folder dir`. Without it they read `schemaFolder` from the committed `.tg/config.json` (`{"schemaFolder": "Ontology"}`), else `Types/`. `tg init --schema-folder Ontology` writes the ontology notes there and records the folder in the config, so later commands, the plugin's *Sync settings with .tg/config.json* setting and the VS Code extension (unless `typegraph.schemaFolder` overrides it) follow it.
