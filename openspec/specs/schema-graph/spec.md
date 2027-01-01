# schema-graph Specification

## Purpose
Makes the ontology itself queryable as a graph: every declaration of the schema notes becomes a node typed by the schema ontology in `ontologies/schema/`, queried alone or joined with the data it types, from the CLI, MCP, the sidecar, Obsidian and VS Code.

## Requirements

### Requirement: Schema graph from the ontology
Every label and edge type of the schema graph SHALL be a reserved name (`tgs:` and a plain name, [[openspec:schema-notes#Reserved names]]), so that an ontology can use the plain names. The schema graph SHALL have a `tgs:SchemaType` node for every declared type and for every type name a declaration uses without declaring it (`declared: false`; `builtin: true` for `Section`, `CodeFile` and `CodeSymbol`, which are always present), a `tgs:SchemaEdgeType` node for every edge type and every inverse name (`inverse: true`, with `tgs:inverse_of` to the edge type; a symmetric edge type has `tgs:inverse_of` to itself), and `tgs:SchemaProperty`, `tgs:SchemaElement`, `tgs:SchemaSection` and `tgs:SchemaEdgeRule` nodes for the properties, element attributes, elements, sections and edge rules declared. Each node SHALL hold only its own declaration, with what a type inherits reached through `tgs:subtype_of`, except `openEdges`, which SHALL be `false` when the type or any supertype declares an `edges` list, and every such node SHALL carry the label `tgs:SchemaDeclaration`. Each schema note that declares a type or edge type SHALL be a `tgs:SchemaFile` node, not a declaration, and every type, edge type and inverse name it declares SHALL have a `tgs:declared_by` edge (`rdfs:isDefinedBy`) to it.

#### Scenario: Types, edge types and what they hold
- **WHEN** a schema note declares `Person is Party` with properties, an `edges` list, an element with an attribute and a nested element, and a section
- **THEN** the schema graph has `tgs:subtype_of`, `tgs:has_property` (with `order`), `tgs:allows_edge` to `tgs:SchemaEdgeRule` nodes with `tgs:rule_edge_type` and `tgs:rule_target`, `tgs:has_element`, `tgs:element_type`, `tgs:has_attribute` and `tgs:has_section` edges, and a property inherited from `Party` is found through `tgs:subtype_of*0..`

#### Scenario: Inverses and undeclared names
- **WHEN** `works_at` declares the inverse `employs` and `knows` is symmetric, and an edge rule names an undeclared type `Robot`
- **THEN** `employs` is a `tgs:SchemaEdgeType` with `inverse: true`, its ends swapped and `tgs:inverse_of` to `works_at`, `knows` has `tgs:inverse_of` to itself with `symmetric: true`, and `Robot` is a `tgs:SchemaType` with `declared: false`

#### Scenario: Declared by their schema file
- **WHEN** one schema note declares `Party`, `Person`, `Company`, `works_at` with the inverse `employs`, and `knows`, and another declares `Robot`
- **THEN** each note is a `tgs:SchemaFile` with its file name and path, each of those types and edge types has `tgs:declared_by` to its note, and the built-in and undeclared types have none

#### Scenario: Closed by a supertype
- **WHEN** `Person` declares no `edges` list and is a kind of `Party`, which does
- **THEN** `Person` has `openEdges: false`

### Requirement: Schema graph conforms to the schema ontology
The schema graph of any ontology SHALL validate against `ontologies/schema/Types/schema-types.md` without diagnostics, and the schema ontology SHALL describe itself.

#### Scenario: Every gallery ontology
- **WHEN** the schema graph is built from every gallery ontology composed, and from the schema ontology alone, and validated against the schema ontology
- **THEN** there are no diagnostics, and `tgs:SchemaType` is a node of its own graph with `tgs:subtype_of` to the abstract `tgs:SchemaDeclaration`

### Requirement: Joined with the data
A joined view SHALL hold every node and edge of a data graph and of its schema graph, without changing either, plus a `tgs:instance_of` edge from each data node to the `tgs:SchemaType` of every label it carries that the schema graph has a node for, `inferred: true` when the label comes from a supertype rather than the note's written type.

#### Scenario: A type nothing declares
- **WHEN** a note is typed with a name that no schema declaration declares or uses
- **THEN** it has no `tgs:instance_of` edge for that name

#### Scenario: Instances reach their type
- **WHEN** a note typed `Person` (a kind of `Party`) is joined with its schema graph
- **THEN** it has `tgs:instance_of` to `Person` and, inferred, to `Party`, and a query finds the required edge rule of `Person` the note does not satisfy

### Requirement: Edge names of the schema graph are literal
The inverse and symmetric names an ontology declares SHALL NOT rewrite or reverse any edge of its schema graph or any `tgs:instance_of` edge, on any surface.

#### Scenario: A name the schema graph also uses
- **WHEN** an ontology declares `contains` with the inverse `tgs:has_section`, and a query runs on the schema graph, alone or joined
- **THEN** `tgs:has_section` runs from the type to its section as the schema graph wrote it

#### Scenario: Plain names stay free
- **WHEN** an ontology declares edge types of its own named `subtype_of` and `has_section`, and a note writes `has_section:: [[B]]`
- **THEN** the joined graph's `has_section` edges are the note's only, and its `tgs:has_section` edges the schema graph's only

### Requirement: Joined behind a role
`tg cypher --ontology` behind a role SHALL join the ontology to the graph the role limits, never to the whole graph, and SHALL give the schema nodes what `tg ontology` lists to a role, with links redacted and no template links.

#### Scenario: Hidden nodes stay hidden
- **WHEN** a `silent` role that hides every Decision runs a joined query for the instances of `Decision`
- **THEN** there are none, and no property of a hidden section appears in any row

### Requirement: Ontology behind a role
`tg ontology cypher` behind a role SHALL query the whole ontology, as `tg ontology` lists it to that role: every declaration, with links in texts redacted and no template links. The role server's `tg_cypher` SHALL take the `ontology` argument of the full server's, with `only` for the ontology alone and `join` for [[openspec:schema-graph#Joined behind a role]].

#### Scenario: Ontology alone behind a role
- **WHEN** `tg ontology cypher`, or the role server's `tg_cypher` with `ontology: "only"`, runs behind a role that hides every Decision
- **THEN** it returns the names of every type and edge type `tg ontology` lists, `Decision` included, its description has the hidden link redacted, it has no `template`, and no section is in the graph

### Requirement: Querying the ontology from the CLI
`tg ontology cypher <query>` SHALL run a read-only query over the schema graph alone, and `tg cypher --ontology` SHALL run it over the section graph joined with the schema graph, both with the table and `--json` output of `tg cypher`.

#### Scenario: Ontology alone
- **WHEN** `tg ontology cypher` asks for the types `motivated_by` may end at
- **THEN** it returns `Concept`, `Constraint` and `Decision`, and finds no `Section` nodes

#### Scenario: Joined with docs
- **WHEN** `tg cypher --ontology` matches sections to their `tgs:SchemaType` through `tgs:instance_of`
- **THEN** each typed section reaches its declared type, and without the flag no schema node is there

#### Scenario: No schema notes
- **WHEN** `tg ontology cypher` runs in a project whose schema folder has no schema note
- **THEN** it exits 2 with the message `tg cypher` gives, and with `--ignore missing-ontology` it queries the built-in types

### Requirement: Ontology graph for agents
The `tg_cypher` MCP tool SHALL take `ontology: "only"` or `"join"`, and the sidecar's `cypher_query` tool and REST query SHALL take `ontology: "off" | "join" | "only"`, refusing anything but the builtin backend for it.

#### Scenario: CLI tool
- **WHEN** an MCP client calls `tg_cypher` with `ontology: "only"` and then `"join"`
- **THEN** the first counts the built-in types and the second reaches a section's `tgs:SchemaType`

#### Scenario: Sidecar tool
- **WHEN** a client calls `cypher_query` with `ontology: "only"`, with `"join"`, and with `"only"` on the Ladybug backend
- **THEN** the first two answer from the schema graph and the joined graph, and the last is an error naming the builtin backend

### Requirement: Ontology graph in Obsidian
A `graph-query` block SHALL take an `ontology: off | join | only` header option, run on the builtin engine (an explicit `backend: ladybug` with it is a header error), and the graph view SHALL offer the same choice next to its query.

#### Scenario: Block option
- **WHEN** a block header says `ontology: join`, `ontology: maybe`, or `backend: ladybug` with `ontology: only`
- **THEN** the first is read, the second is an invalid value error, and the third is an error naming the builtin backend

#### Scenario: Vault queries
- **WHEN** the vault index runs queries on the example vault with each ontology mode
- **THEN** `only` finds `Engineer` a subtype of `Person`, `join` gives each `Paper` note `tgs:instance_of` to `Paper` and, inferred, to `Work`, and `off` has no schema nodes

### Requirement: Ontology graph in VS Code
The graph panel SHALL offer an "Ontology" scope, also opened by the command "Typed Graph: Open Ontology Graph", that draws the schema graph of the workspace's schema folder, capped like the whole-project scope, and exports as HTML or PDF like the other scopes.

#### Scenario: Ontology scope
- **WHEN** the panel switches to the ontology scope in a workspace with a schema note
- **THEN** it draws the schema nodes and their edges and none of the notes, and an export is named `typegraph-ontology-<date>` with the caption "Ontology"

### Requirement: Opening a schema node
Opening a node of the schema graph SHALL open the schema note that declares it, and SHALL do nothing for a name no note declares; it SHALL never create or look for a file named after a node id.

#### Scenario: Declared and built-in types
- **WHEN** a user opens the `Person` type node, and then the `Section` type node
- **THEN** the first opens `Person`'s schema note and the second does nothing
