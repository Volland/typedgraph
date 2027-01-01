---
description: "Look up every tg command, with its options and what it does."
icon: square-terminal
---
# Commands {#cli}

*Check, search and query a project's docs from the command line with `tg`.*

`tg` works on a `lat.md/` folder, the same format as [lat.md](../blog-tg-vs-lat-md.html). Sections can carry typed edges as well as plain links: a line `- motivated_by:: [[constraints#GDPR]] {since: 2}` after a section's leading paragraph is a named edge with properties in `tg cypher`, and an ordinary wiki link for lat.md. Install with `npm install -g @typedgraph/cli`. It finds the project by walking up to the nearest `lat.md/` or `.tg/` folder; `--dir` overrides. Exit codes: 0 ok, 1 findings, 2 usage or internal error. `--json` prints machine-readable output on read commands.

| Commands | What they do |
| --- | --- |
| [`tg search`](cli/search.html#tg-search), [`tg locate`](cli/search.html#tg-locate), [`tg section`](cli/search.html#tg-section), [`tg refs`](cli/search.html#tg-refs), [`tg expand`](cli/search.html#tg-expand), [`tg reindex`](cli/search.html#tg-reindex) | Find sections and requirements, and read them with their links. |
| [`tg check`](cli/check.html#tg-check), [`tg validate`](cli/check.html#tg-validate), [`tg okf`](cli/check.html#tg-okf) | Validate links, schema notes and Open Knowledge Format folders. |
| [`tg cypher`](cli/query.html#tg-cypher), [`tg edges`](cli/query.html#tg-edges) | Ask the graph questions, and list the edges written in code. |
| [`tg ontology`](cli/ontology.html#tg-ontology) | List and check the types, and exchange them as SHACL or OWL. See [Export and import](export.html#export). |
| [`tg context`](cli/trace.html#tg-context), [`tg impact`](cli/trace.html#tg-impact), [`tg drift`](cli/trace.html#tg-drift), [`tg review`](cli/trace.html#tg-review), [`tg trace`](cli/trace.html#tg-trace) | Connect code with its requirements and decisions. See [Changes and review](changes.html#changes). |
| [`tg record`](cli/edit.html#tg-record), [`tg link`](cli/edit.html#tg-link), [`tg unlink`](cli/edit.html#tg-unlink), [`tg dashboard`](cli/edit.html#tg-dashboard), [`tg sync`](cli/edit.html#tg-sync) | Add sections, edges and dashboards. See [Agent writes](writes.html#writes). |
| [`tg mcp`](cli/agents.html#tg-mcp), [`tg hook`](cli/agents.html#tg-hook), [`tg role`](cli/agents.html#tg-role), [`tg sessions`](cli/agents.html#tg-sessions), [`tg harvest`](cli/agents.html#tg-harvest) | Connect agents and search their past sessions. See [Agents and hooks](agents.html#cli-agents) and [Roles](roles.html#roles). |
| [`tg init`](cli/setup.html#tg-init), [`tg upgrade`](cli/setup.html#tg-upgrade), [`tg migrate`](cli/setup.html#tg-migrate), [`tg export`](cli/setup.html#tg-export), [`tg import`](cli/setup.html#tg-import), [`tg completion`](cli/setup.html#tg-completion), [`tg gen`](cli/setup.html#tg-gen) | Set a project up, and move data in and out. See [Agents and hooks](agents.html#cli-agents) and [Export and import](export.html#export). |

## Global options {#global-options}

Every command takes these, before or after its name.

```tg-help
tg
```

## tg help {#tg-help}

```tg-help
tg help
```

## The ontology folder {#schema-folder}

Every command that reads or writes the ontology (`cypher`, `ontology`, `validate`, `schema`, `migrate`, `init`, `upgrade`) takes `--schema-folder dir`. Without it they read `schemaFolder` from the committed `.tg/config.json` (`{"schemaFolder": "Ontology"}`), else `Types/`. `tg init --schema-folder Ontology` writes the ontology notes there and records the folder in the config, so later commands, the plugin's *Sync settings with .tg/config.json* setting and the VS Code extension (unless `typegraph.schemaFolder` overrides it) follow it.
