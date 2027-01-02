---
description: "List and check the types of a project, and exchange them with RDF tools."
---
# Ontology

*See which types and edges a project has, and check that its docs use them.*

## tg ontology

```tg-help
tg ontology
```

Types come with their properties and allowed edges, and edge types with their endpoints and properties. Agents get the same from the MCP tool `tg_ontology`. To exchange an ontology with RDF tools, see [Export and import](../export.md).

### tg ontology check

```tg-help
tg ontology check
```

It reports typed edges whose name is not declared (with a suggestion), whose source or target type is not allowed, or whose properties are undeclared or out of range. It also reports documents with an unknown or abstract type, required sections and elements that are missing, and broken roles.

### tg ontology files

```tg-help
tg ontology files
```

### tg ontology types

```tg-help
tg ontology types
```

### tg ontology edgeTypes

```tg-help
tg ontology edgeTypes
```

### tg ontology cypher

```tg-help
tg ontology cypher
```

Each type, edge type, property and rule of your ontology is a node, with a name that starts with `tgs:`, so the query needs backticks around it and single quotes in the shell. This lists the required properties of each type, inherited ones included:

```bash
tg ontology cypher 'MATCH (t:`tgs:SchemaType`)-[:`tgs:subtype_of`*0..]->()-[:`tgs:has_property`]->(p {required: true}) RETURN t.name, p.name'
```

To ask about the ontology together with your docs, use [`tg cypher --ontology`](query.md#tg-cypher).

### tg ontology export

```tg-help
tg ontology export
```

The mapping to SHACL and OWL, and what each of them cannot express, is on [Export and import](../export.md).

### tg ontology import

```tg-help
tg ontology import
```

Notes that are already there keep everything but their schema keys. See [Export and import](../export.md) for what is read from files of other tools.
