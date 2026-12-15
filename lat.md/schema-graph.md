---
type: Decision
openspec: [schema-graph]
---
# Schema Graph

The ontology itself as a graph: every type, edge type, property, element, section and edge rule of the schema notes is a node, queried alone or joined with the data it types.

The questions people ask of an ontology ("which types require an owner?", "what may a Decision link to?", "which notes lack an edge their type requires?") are graph questions. Before this, `tg ontology` could only print the ontology or give it as JSON. Now the same Cypher that queries the docs queries the schema.

## Schema ontology

The schema graph is typed by its own ontology, `ontologies/schema/Types/schema-types.md`, a gallery ontology like the others ([[publishing#Ontology gallery]]).

Its types are `SchemaType`, `SchemaEdgeType`, `SchemaProperty`, `SchemaElement`, `SchemaSection` and `SchemaEdgeRule`. Each is a kind of the abstract `SchemaDeclaration`, which has `name`, `description`, `iri` and `note` (the schema note's path). `SchemaFile` stands for a schema note itself, with `name` and `file`, and is not a declaration. Its edge types are `subtype_of`, `has_property`, `has_attribute`, `has_element`, `has_section`, `element_type`, `allows_edge`, `rule_edge_type`, `rule_target`, `edge_from`, `edge_to`, `inverse_of`, `declared_by` and `instance_of`. Where an RDF term means the same, the type or edge type carries it as `uri`: `rdfs:Class`, `rdf:Property`, `sh:PropertyShape`, `owl:Ontology`, `rdfs:subClassOf`, `rdfs:domain`, `rdfs:range`, `owl:inverseOf`, `rdfs:isDefinedBy` and `rdf:type`. A SHACL export of the schema graph therefore reads as RDF Schema.

Every name starts with `Schema`, following the gallery's rule of specific names. That way the schema ontology composes with every other ontology, and never collides with the built-in `Section` label that a plain `Section` type would. An edge rule (one entry of a type's `edges` list) is a node rather than an edge, because it relates three things: the type, the edge type and any number of target types. It also carries `many` and `required`. The `Examples/` folder writes a slice of the code ontology as notes, so the shape can be read in a vault.

- motivated_by:: [[graph-model#Schema notes]] {weight: primary, note: "what a schema note declares is what the graph holds"}

## Nodes and ids

[[packages/core/src/schema/schema-graph.ts#schemaGraph]] builds the graph from a `SchemaSet`, as a `Graph` with the schema ontology's type hierarchy, so it validates like any vault.

Ids are opaque and readable: `type:Decision`, `edge:motivated_by`, `file:Types/code-types.md`, and below the first two `/property:status`, `/rule:motivated_by`, `/element:option`, `/attribute:outcome` and `/section:Context`. A type node holds only what `SchemaSet.declared` gives it. What it inherits is reached through `subtype_of`, as in `(t)-[:subtype_of*0..]->()-[:has_property]->(p)`, so the graph has one node per declaration and no copies. A type name that a declaration uses but no note declares still gets a node, with `declared: false`. The built-in `Section`, `CodeFile` and `CodeSymbol` are always present with `builtin: true`, so every node of a joined graph has a type to point at. An inverse name gets a `SchemaEdgeType` node of its own, with `inverse: true`, its ends swapped and `inverse_of` to the declared edge type. A symmetric edge type points `inverse_of` at itself. Every declared type and edge type, and every inverse name, has `declared_by` to the `SchemaFile` of the note that declares it; built-in and undeclared names have none. The edge is not called `defined_by`, because the OKF ontology already declares that name for Metric to Term and gallery ontologies must compose. Property values and defaults are text: strings as written, anything else as JSON. A test builds the schema graph of every gallery ontology, and of the schema ontology itself, and validates each against the schema ontology.

- motivated_by:: [[graph-model#Inverse edges]] {weight: secondary, note: "every name an edge line may carry is a SchemaEdgeType"}

## A view, not nodes in the data graph

The schema graph joins a data graph as a read-only view ([[packages/core/src/schema/schema-graph.ts#joinSchemaGraph]]), only when a query asks for it; neither graph is changed.

<option id="view" outcome="chosen">

A `GraphView` overlays both graphs and adds an `instance_of` edge from each data node to the `SchemaType` of every label it carries. The edge is `inferred: true` when the label comes from a supertype rather than from the written type. Labels already include supertypes, so this needs no extra rule. Every host that has a `Graph` and a `SchemaSet` gets the same join through [[packages/core/src/schema/schema-graph.ts#queryView]], and the engine's canonical view of inverse edges works on it unchanged.

</option>

<option id="always" outcome="rejected">

Always add schema nodes to the section and vault graphs. Every existing query that counts all nodes or matches `(n)` would change its answer. Validation, the Ladybug mirror and the graph views would all meet nodes that no note wrote.

</option>

<option id="notes" outcome="rejected">

Write the schema graph out as notes (`tg gen`), and let the ordinary graph read them. The notes would go stale the moment a schema note changed. They would also be a second source of truth for the ontology.

</option>

Off by default, the data graph and its queries are exactly what they were. A data node keeps its id if the two graphs ever share one.

- motivated_by:: [[architecture#Source of truth]] {weight: primary, note: "the schema graph is derived from the schema notes on every query"}
- motivated_by:: [[architecture#Inferred supertype labels]] {weight: secondary, note: "instance_of follows the labels, inferred for supertypes"}

## Hosts

Every surface that runs Cypher, and VS Code's graph panel, can reach the schema graph.

- CLI: `tg ontology cypher <query>` queries the schema graph alone, and `tg cypher --ontology` joins it to the section graph. Both print the same table or `--json` as `tg cypher` ([[cli#Code ontology]]).
- MCP: `tg_cypher` takes `ontology: "only"` or `"join"`. The sidecar's `cypher_query` and REST `/query` take `ontology: "off" | "join" | "only"`, on the builtin backend only, because the Ladybug mirror holds the vault graph alone ([[sidecar#Interfaces]]).
- Obsidian: a `graph-query` block takes `ontology: off | join | only` ([[query-engine#Query block]]), and the graph view has an Ontology selector beside its query. `VaultIndex.queryGraph` caches the schema graph until the next vault change. A schema node's details pane is read-only, since no note backs it.
- VS Code: the graph panel's "Ontology" scope, also opened by "Typed Graph: Open Ontology Graph", draws the schema graph with the whole-project cap, and exports like the other scopes ([[vscode#Whole project graph]]).

Schema nodes are styled by the schema ontology's `visualization` when its note is in the schema folder, and by default colors otherwise.
