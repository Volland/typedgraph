# Schema ontology

The ontology itself as a graph. Every type, edge type, property, element, section and edge rule a schema note declares becomes a node, and subtyping, edge endpoints, inverses and what a type holds become typed edges:

| Node type | For |
|---|---|
| `SchemaType` | a node type, or a type name used but not declared (`declared: false`, `builtin: true` for `Section`, `CodeFile`, `CodeSymbol`) |
| `SchemaEdgeType` | an edge type, or an inverse name (`inverse: true`) pointing at it with `inverse_of` |
| `SchemaProperty` | a property of a type or edge type, or an attribute of an element |
| `SchemaElement`, `SchemaSection` | what a type's documents hold |
| `SchemaEdgeRule` | one entry of a type's `edges` list, with `rule_edge_type` and `rule_target` |
| `SchemaFile` | a schema note (file) that declares types or edge types |

All but `SchemaFile` are a `SchemaDeclaration` (abstract) with `name`, `description`, `iri` and `note`. Edges: `subtype_of`, `has_property`, `has_attribute`, `has_element`, `has_section`, `element_type`, `allows_edge`, `rule_edge_type`, `rule_target`, `edge_from`, `edge_to`, `inverse_of`, `declared_by` (`rdfs:isDefinedBy`) from a type or edge type to its `SchemaFile`, and `instance_of` from a data node to its type.

## Query it with tg

tg builds this graph from your schema folder; you never write it by hand.

```bash
tg ontology cypher "MATCH (t:SchemaType)-[:has_property]->(p:SchemaProperty {required: true}) RETURN t.name, p.name"
tg cypher --ontology "MATCH (d:Decision)-[:instance_of]->(t:SchemaType)-[:allows_edge]->(:SchemaEdgeRule)-[:rule_edge_type]->(e:SchemaEdgeType) WHERE NOT (d)-[]->() RETURN d.title, e.name"
```

A type node holds only what it declares; what it inherits is reached through `subtype_of`: `(t)-[:subtype_of*0..]->()-[:has_property]->(p)`.

## Examples

`Examples/` holds a slice of the code ontology (`Decision`, `Constraint`, `motivated_by`, a property, an element, an edge rule and the schema note that declares them) written as notes, so the shape of the graph can be read in a vault.
