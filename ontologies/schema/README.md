# Schema ontology

The ontology itself as a graph. Every type, edge type, property, element, section and edge rule a schema note declares becomes a node, and subtyping, edge endpoints, inverses and what a type holds become typed edges:

| Node type | For |
|---|---|
| `tgs:SchemaType` | a node type, or a type name used but not declared (`declared: false`, `builtin: true` for `Section`, `CodeFile`, `CodeSymbol`) |
| `tgs:SchemaEdgeType` | an edge type, or an inverse name (`inverse: true`) pointing at it with `tgs:inverse_of` |
| `tgs:SchemaProperty` | a property of a type or edge type, or an attribute of an element |
| `tgs:SchemaElement`, `tgs:SchemaSection` | what a type's documents hold |
| `tgs:SchemaEdgeRule` | one entry of a type's `edges` list, with `tgs:rule_edge_type` and `tgs:rule_target` |
| `tgs:SchemaFile` | a schema note (file) that declares types or edge types |

All but `tgs:SchemaFile` are a `tgs:SchemaDeclaration` (abstract) with `name`, `description`, `iri` and `note`. Edges: `tgs:subtype_of`, `tgs:has_property`, `tgs:has_attribute`, `tgs:has_element`, `tgs:has_section`, `tgs:element_type`, `tgs:allows_edge`, `tgs:rule_edge_type`, `tgs:rule_target`, `tgs:edge_from`, `tgs:edge_to`, `tgs:inverse_of`, `tgs:declared_by` (`rdfs:isDefinedBy`) from a type or edge type to its `tgs:SchemaFile`, and `tgs:instance_of` from a data node to its type.

## Query it with tg

tg builds this graph from your schema folder; you never write it by hand.

```bash
tg ontology cypher 'MATCH (t:`tgs:SchemaType`)-[:`tgs:has_property`]->(p:`tgs:SchemaProperty` {required: true}) RETURN t.name, p.name'
tg cypher --ontology 'MATCH (d:Decision)-[:`tgs:instance_of`]->(t:`tgs:SchemaType`)-[:`tgs:allows_edge`]->(:`tgs:SchemaEdgeRule`)-[:`tgs:rule_edge_type`]->(e:`tgs:SchemaEdgeType`) WHERE NOT (d)-[]->() RETURN d.title, e.name'
```

Every name starts with `tgs:`, so your own ontology can use names such as `subtype_of` and `has_property`. Write them in backticks in Cypher, and a query that has them in single quotes in the shell.

A type node holds only what it declares; what it inherits is reached through `tgs:subtype_of`: `` (t)-[:`tgs:subtype_of`*0..]->()-[:`tgs:has_property`]->(p) ``.

## Examples

`Examples/` holds a slice of the code ontology (`Decision`, `Constraint`, `motivated_by`, a property, an element, an edge rule and the schema note that declares them) written as notes, so the shape of the graph can be read in a vault. Their edges are edge notes in `Examples/edges/`, because an edge line cannot carry a name with a `:`.
