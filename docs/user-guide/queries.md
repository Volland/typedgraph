---
description: "Query blocks, variables and the openCypher subset."
icon: text-search
---
# Queries

*Ask your graph questions inside a note, and show the answer as a graph, a table or a list.*

## Query blocks {#blocks}

A `graph-query` block is an optional header, a blank line, then the query.

````markdown title="Queries/Who knows whom.md"
```graph-query
view: table
columns: who, since
backend: builtin
node.Person: color=#e5484d, shape=hexagon
edge.knows: line=dashed

MATCH (a:Person)-[r:knows]->(b)
RETURN a.title AS who, r.since AS since
```
````

| Option | Values |
| --- | --- |
| `view` | `auto` (graph when the result has nodes, relationships or paths), `table`, `graph` |
| `columns` | Table columns to show, in order |
| `height` | Graph height in pixels (100–4000) |
| `backend` | `builtin` or `ladybug` (needs the sidecar) |
| `code` | `show` (default) or `hide` source-code nodes in graph results |
| `forces` | Initial layout forces, e.g. `center=0.3, repel=12, link=0.6, distance=200, edgeRepel=0.4, labelRepel=0.8, pinOnDrag=true` |
| `display` | e.g. `arrows=true, edgeLabels=true, fade=0.12, nodeSize=0.75, linkSize=0.5, hide=requirement\|feature` |
| `pin` | `self` (default), `none`, or note names; the first goes to the centre |
| `controls` | `show` (default), `open` or `hide` the graph controls button |
| `node.<Type>` / `edge.<type>` | Style overrides for this block |

Results refresh live. Graphs larger than the element limit fall back to a table. The gear button's *Copy as block options* writes the current `forces`, `display` and `pin` lines for you.

## Variables and metadata {#variables}

A block can refer to the note it sits in with `{{…}}` variables. Each one is replaced by a Cypher literal before the query is parsed, so this block always shows its own note's neighbourhood, wherever you paste it:

````markdown title="Projects/Atlas/Plan.md"
```graph-query
MATCH (me {path: {{path}}})-[r]-(x)
WHERE x.status = {{fm.status}}
RETURN me, r, x
```
````

| Variable | Value for `Projects/Atlas/Plan.md` |
| --- | --- |
| `{{path}}` | `"Projects/Atlas/Plan.md"` |
| `{{name}}` | `"Plan.md"` |
| `{{title}}` | `"Plan"`, the file name without extension (frontmatter `title` is `{{fm.title}}`) |
| `{{folder}}` | `"Projects/Atlas"`; `""` at the vault root |
| `{{extension}}` | `"md"` |
| `{{fm.<key>}}` | Any frontmatter value (also `{{frontmatter.<key>}}`; dots walk into maps). Strings are quoted, numbers and booleans plain, lists stay lists. |

Unknown names and values that are not literals become `null`. Nothing is evaluated: write `{{fm.budget}} * 2`, not `{{fm.budget * 2}}`. Variables work on both backends.

Every query can also use metadata that Typed Graph adds on its own, with no schema: `n.path`, `n.title`, `n.stub` and every frontmatter key on nodes; `type(r)`, `r.sign`, `r.id` and every `{property}` on edges. The Graph view also binds the parameter `$activeFile`. The [query cheat sheet](https://typedgraph.org/query-cheatsheet.html) lists all of it on one page, including the `Section`, `Requirement` and code nodes of `tg cypher`.

## openCypher subset {#cypher}

- **Clauses**: `MATCH`, `OPTIONAL MATCH`, `WHERE`, `WITH`, `RETURN [DISTINCT]`, `ORDER BY`, `SKIP`, `LIMIT`.
- **Patterns**: labels, property maps, `->` `<-` `-`, `[:a|b]`, `[:knows*1..3]`, `p = (...)`.
- **Aggregates**: `count(*)`, `count`, `sum`, `avg`, `min`, `max`, `collect` (with `DISTINCT`).
- **Functions**: `id type labels keys properties startNode endNode length nodes relationships toLower toUpper trim ltrim rtrim replace substring split left right size coalesce toString toInteger toFloat toBoolean abs round floor ceil sign head last reverse`.
- **Built-ins**: `n.stub`, `n.title`, `n.path`, `r.id`, `r.sign`, and every frontmatter key or edge property by name. See [Variables and metadata](#variables).

<div class="callout">

Queries are read-only. `CREATE`, `SET`, `DELETE`, `MERGE` and `REMOVE` are rejected. `UNWIND`, `UNION`, `CALL`, `CASE` and `=~` are not in the built-in subset; use `backend: ladybug` for those.

</div>
