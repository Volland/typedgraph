---
description: "Let agents add sections and links to your docs, and draw dashboards."
icon: pencil-line
---
# Agent writes {#writes}

*Let an agent propose a change as a diff, and decide whether to apply it.*

`tg record` adds a typed section and `tg link` one typed edge line to the lat.md docs; `tg unlink` removes one. All three print a diff and a SHA-256 base per file and write nothing; `--write --base <hash>` writes, and refuses a file that changed since the dry run. Before anything is written the project is checked with the edit in place, like `tg check` and `tg ontology check`, and a finding the original did not have aborts the write. `record` and `link` only add lines; `unlink` removes only the edge it names. Docs writes stay inside the docs folder, never in `Types/` or `Templates/`, through a temporary file renamed into place.

Every option is listed in [Edit](cli/edit.md).

|  |  |
| --- | --- |
| `tg record <Type> --title t --summary s [--body md] [--edge "type:: [[target]] {props}"]... [--file path] [--proposed-by target] [--write] [--base hash]` | A new section at the end of the one file typed `<Type>` (or a new `decisions.md`, `constraints.md`, … with its index line), shaped from the type's template in `Templates/`, with the summary as its leading paragraph and the edges after it. MCP: `tg_record`. |
| `tg link <section> <edge-type> <target> [--props yaml] [--negative] [--write] [--base hash]` | One edge line after the section's last edge line, or after its leading paragraph. Linking an edge that is already there is a no-op. With a declaration such as `src/a.ts#Class#method` as the section, it writes a `@tg:` comment above it. MCP: `tg_link`. |
| `tg unlink <section> <edge-type> <target> [--props yaml] [--all] [--negative] [--write] [--base hash]` | Removes that edge line, or that edge from a declaration's `@tg:` comment, keeping the other edges on the line. `--props` needs only the properties that tell the edge apart, and `'{}'` names the one without any. When different edges match, it lists them and removes nothing unless you add `--all`. |

**Agents propose, people decide.** Through MCP every write refuses `decided_by`. `tg mcp --proposed-by "[[agents#Claude]]"` names the agent's `TeamAgent` section, and every `tg_record` then adds `proposed_by` to it; `tg init` sets this up when the project has the team ontology and one agent section. A person may still write `decided_by` on the command line, and `tg review --approvers` checks that the person named approved the pull request.

## Dashboards

`tg dashboard <file>` draws the answer to a query as an Obsidian Excalidraw drawing: a linked box for each node and a labelled arrow for each relation, with negated ones red and dashed. It needs tg 0.47.0 or later and no editor. Like the other writes, it previews first:

```
$ tg dashboard tg.md/why.excalidraw.md \
    --query "MATCH (a:Decision)-[r:motivated_by]->(b) RETURN a, r, b"
tg.md/why.excalidraw.md: 43 elements to add, 0 to change.
Dry run: nothing written. Apply with --write --base e3b0c442…
```

Add `--write` to apply it. The drawing remembers its query, so a later `tg dashboard tg.md/why.excalidraw.md --write` refreshes it: your box positions and hand-drawn additions stay, new nodes appear below, vanished ones turn dashed, and what you deleted stays deleted. Keep the heading: it holds the query, and without it the drawing can no longer be refreshed.

|  |  |
| --- | --- |
| `tg dashboard <file> [--query cypher] [--title text] [--code mode] [--write] [--base hash] [--json]` | `--query` is needed for a new drawing, and `--title` heads it (default: the file name). `--code` or `TG_CODE` picks the code it can draw, as in [`tg cypher`](cli/query.md#tg-cypher); the drawing does not remember it. A query returning more than 50 nodes is refused (narrow it with `WHERE` or `LIMIT`), as is a file outside the project, a note, or a drawing that is not a dashboard. Exit codes: 0 written, previewed or up to date; 1 not written because the file changed since the dry run; 2 bad input. |

The [Vaultdraw](https://volland.github.io/vaultdraw/) extension for VS Code creates and refreshes the same drawings, and lets you edit them.
