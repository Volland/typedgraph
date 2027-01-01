---
description: "Ask the graph questions, and list its types and edges."
---
# Query

*Ask the graph of docs, requirements and code questions.*

## tg cypher {#tg-cypher}

```text
tg cypher [--code off|annotated|all] [--schema-folder Types] <query>
```

Read-only openCypher over the section graph: `Section` nodes (`section`, `title`, `file`, `depth`, `summary`), `contains` and `references` edges, `Requirement` and `Scenario` nodes from spec frameworks, and with `--code` `CodeFile` and `CodeSymbol` nodes; every property is listed in the [query cheat sheet](../../query-cheatsheet.html#tg). Pattern predicates such as `WHERE NOT ()-[:x]->(s)` are not supported; use `OPTIONAL MATCH` with a count.

## tg edges {#tg-edges}

```text
tg edges [--type t] [--to s] [--file f]
```

List annotation edges from code to sections.

## tg ontology {#tg-ontology}

```text
tg ontology [check] [--schema-folder Types] [--json]
```

List the project's ontology: every type in `Types/` with its properties and allowed edges, every edge type with its endpoints and properties. `check` reports typed edges in docs and code whose name is not declared (with a did-you-mean), whose source or target type is not allowed, or whose properties are undeclared or out of range, and exits 1 on findings. Also the MCP tool `tg_ontology`.
