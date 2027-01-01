---
description: "Ask the graph questions, and list the edges written in code."
---
# Query

*Ask the graph of docs, requirements and code questions.*

## tg cypher

```tg-help
tg cypher
```

The graph has `Section` nodes (`section`, `title`, `file`, `depth`, `summary`), which below a file's title also carry the file's `type:` labels such as `Decision`; `Element` nodes; `Requirement` and `Scenario` nodes from spec frameworks; the notes that `.tg/config.json` lists; and `CodeFile` and `CodeSymbol` nodes for annotated code (`--code all` for all code, `--code off` for none). Edges are `contains`, `references` and every typed edge. The properties are listed in the [query cheat sheet](../../query-cheatsheet/cheatsheet.md#tg), the supported clauses and functions in [openCypher subset](../queries.md#cypher). Pattern predicates such as `WHERE NOT ()-[:x]->(s)` are not supported; use `OPTIONAL MATCH` with a count.

## tg edges

```tg-help
tg edges
```

Each line gives the code, the line of the comment, the edge type, the target and the properties, if any:

```console
$ tg edges --type implements
src/auth/token.ts#refresh:12  implements  [[lat.md/decisions#decisions#Short-lived access tokens]] {"since":"2.3"}
```

A negative edge has a minus sign before its type. Plain links are listed as `references`.
