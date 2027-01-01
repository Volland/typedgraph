---
description: "Ask the graph questions, and list its types and edges."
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

## tg ontology {#tg-ontology}

```tg-help
tg ontology
```

**Details**

Types come with their properties and allowed edges, and edge types with their endpoints and properties. Agents get the same from the MCP tool `tg_ontology`. To exchange an ontology with RDF tools, see [Export and import](../export.html#export).

### tg ontology check {#tg-ontology-check}

```tg-help
tg ontology check
```

**Details**

It reports typed edges whose name is not declared (with a suggestion), whose source or target type is not allowed, or whose properties are undeclared or out of range.

### tg ontology files {#tg-ontology-files}

```tg-help
tg ontology files
```

### tg ontology types {#tg-ontology-types}

```tg-help
tg ontology types
```

### tg ontology edgeTypes {#tg-ontology-edgetypes}

```tg-help
tg ontology edgeTypes
```
