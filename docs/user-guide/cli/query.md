---
description: "Ask the graph questions, and list the edges written in code."
---
# Query

*Ask the graph of docs, requirements and code questions.*

## tg cypher {#tg-cypher}

```tg-help
tg cypher
```

**Details**

The graph has `Section` nodes (`section`, `title`, `file`, `depth`, `summary`), `contains` and `references` edges, `Requirement` and `Scenario` nodes from spec frameworks, and with `--code` `CodeFile` and `CodeSymbol` nodes; every property is listed in the [query cheat sheet](../../query-cheatsheet.html#tg). Pattern predicates such as `WHERE NOT ()-[:x]->(s)` are not supported; use `OPTIONAL MATCH` with a count.

## tg edges {#tg-edges}

```tg-help
tg edges
```
