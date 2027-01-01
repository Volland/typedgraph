---
tgs: "0.8"
prefixes:
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#"
  rdfs: "http://www.w3.org/2000/01/rdf-schema#"
  sh: "http://www.w3.org/ns/shacl#"
  owl: "http://www.w3.org/2002/07/owl#"
schemas:
  "tgs:SchemaDeclaration":
    abstract: true
    description: Something a schema note declares. Write a note as a tgs:SchemaType, tgs:SchemaEdgeType, tgs:SchemaProperty, tgs:SchemaElement, tgs:SchemaSection or tgs:SchemaEdgeRule; each has a name and may say what it means.
    uri: "tgs:SchemaDeclaration"
    properties:
      name: {kind: text, required: true, description: "The declared name: a type, edge type, property, element tag or heading, or for an edge rule the edge type it allows."}
      description: {kind: text, description: "What the declaration means, for people and agents."}
      iri: {kind: text, description: "Its full identifier: the declared uri expanded, or the base IRI plus the name."}
      note: {kind: text, description: "The path of the schema note that declares it."}
  "tgs:SchemaType":
    is: "tgs:SchemaDeclaration"
    description: A node type, declared under schemas, or a name the ontology uses without declaring it (a built-in type such as Section, or an unknown one).
    uri: "rdfs:Class"
    properties:
      declared: {kind: boolean, default: true, description: "false for a name that edge types, rules or elements use but no schema note declares."}
      builtin: {kind: boolean, default: false, description: "true for the types tg gives the nodes it makes: Section, CodeFile and CodeSymbol."}
      abstract: {kind: boolean, default: false, description: "Only for inheritance and queries; no note is written with it."}
      openEdges: {kind: boolean, default: true, description: "true when neither the type nor a supertype declares an edges list, so its notes may write any edge type."}
      aliases: {kind: text, many: true, description: "Other names notes may use for it in type."}
      template: {kind: text, description: "The template link as written."}
      ids: {kind: text, many: true, description: "The identifiers a new note gets: uuid, uuid7, timestamp or luhmann."}
      visualization: {kind: text, description: "The visualization block as JSON."}
    visualization: {color: "#6366f1", shape: round-rectangle}
  "tgs:SchemaEdgeType":
    is: "tgs:SchemaDeclaration"
    description: An edge type, declared under edgeTypes, or the inverse name of one. Every name an edge line may carry is one.
    uri: "rdf:Property"
    properties:
      declared: {kind: boolean, default: true, description: "false for a name that edge rules use but no schema note declares."}
      inverse: {kind: boolean, default: false, description: "true for the inverse name of a declared edge type (inverseEdge); it points at that edge type with tgs:inverse_of."}
      symmetric: {kind: boolean, default: false, description: "true when the edge type is its own inverse."}
      visualization: {kind: text, description: "The visualization block as JSON."}
    visualization: {color: "#0ea5e9", shape: diamond}
  "tgs:SchemaProperty":
    is: "tgs:SchemaDeclaration"
    description: A property of a node type or an edge type, or an attribute of an element.
    uri: "sh:PropertyShape"
    properties:
      kind: {values: [text, number, boolean, date, datetime, link, list], default: text, description: "The kind of value."}
      many: {kind: boolean, default: false, description: "The value is a list."}
      required: {kind: boolean, default: false, description: "Every node, edge or element of the owner must have it."}
      values: {kind: text, many: true, description: "The allowed values, when the property is an enumeration."}
      default: {kind: text, description: "The default value: a string as written, any other value as JSON."}
    visualization: {color: "#14b8a6", shape: ellipse}
  "tgs:SchemaElement":
    is: "tgs:SchemaDeclaration"
    description: A block-level XML element a document of a type may hold; its name is the tag.
    uri: "tgs:SchemaElement"
    properties:
      required: {kind: boolean, default: false, description: "At least one is required in each document or parent element."}
      many: {kind: boolean, default: true, description: "More than one is allowed."}
      node: {values: [always, with-id, auto], default: auto, description: "Which occurrences become graph nodes: every one, only those with an id, or those with an id or a declared type."}
    visualization: {color: "#a855f7", shape: tag}
  "tgs:SchemaSection":
    is: "tgs:SchemaDeclaration"
    description: A heading a document of a type has; its name is the heading text.
    uri: "tgs:SchemaSection"
    properties:
      required: {kind: boolean, default: false, description: "Every document of the type has it."}
    visualization: {color: "#f59e0b", shape: rectangle}
  "tgs:SchemaEdgeRule":
    is: "tgs:SchemaDeclaration"
    description: "One entry of a type's edges list: the edge type its notes may write, the types it may end at, and how many are allowed or required."
    uri: "tgs:SchemaEdgeRule"
    properties:
      many: {kind: boolean, default: true, description: "More than one such edge is allowed."}
      required: {kind: boolean, default: false, description: "Every note of the type must have one."}
    edges:
      "tgs:rule_edge_type": {target: "tgs:SchemaEdgeType", required: true, many: false}
      "tgs:rule_target": "tgs:SchemaType"
    visualization: {color: "#64748b", shape: hexagon}
  "tgs:SchemaFile":
    description: A schema note, the file in the schema folder that declares types and edge types. Not a declaration itself; what it declares points at it with tgs:declared_by.
    uri: "owl:Ontology"
    properties:
      name: {kind: text, required: true, description: "The file name without its extension."}
      file: {kind: text, required: true, description: "The path of the schema note."}
    visualization: {color: "#78716c", shape: rectangle}
edgeTypes:
  "tgs:subtype_of":
    description: The type is a kind of the other (is, TGS 0.7) and inherits its properties, edges, elements and sections.
    from: "tgs:SchemaType"
    to: "tgs:SchemaType"
    uri: "rdfs:subClassOf"
    properties:
      order: {kind: number, description: "Its position in the is list, from 1."}
  "tgs:has_property":
    description: A property the type or edge type declares itself; inherited ones are reached through tgs:subtype_of.
    uri: "tgs:has_property"
    from: ["tgs:SchemaType", "tgs:SchemaEdgeType"]
    to: "tgs:SchemaProperty"
    properties:
      order: {kind: number, description: "Its position in the declaration, from 1."}
  "tgs:has_attribute":
    description: An attribute the element declares.
    uri: "tgs:has_attribute"
    from: "tgs:SchemaElement"
    to: "tgs:SchemaProperty"
    properties:
      order: {kind: number, description: "Its position in the declaration, from 1."}
  "tgs:has_element":
    description: An element a document of the type, or the parent element, may hold.
    uri: "tgs:has_element"
    from: ["tgs:SchemaType", "tgs:SchemaElement"]
    to: "tgs:SchemaElement"
    properties:
      order: {kind: number, description: "Its position in the declaration, from 1."}
  "tgs:has_section":
    description: A heading a document of the type has.
    uri: "tgs:has_section"
    from: "tgs:SchemaType"
    to: "tgs:SchemaSection"
    properties:
      order: {kind: number, description: "Its position in the declaration, from 1."}
  "tgs:element_type":
    description: A label an element node gets besides Element.
    uri: "tgs:element_type"
    from: "tgs:SchemaElement"
    to: "tgs:SchemaType"
  "tgs:allows_edge":
    description: "An entry of the type's own edges list; openEdges says whether it or a supertype has one."
    uri: "tgs:allows_edge"
    from: "tgs:SchemaType"
    to: "tgs:SchemaEdgeRule"
    properties:
      order: {kind: number, description: "Its position in the edges list, from 1."}
  "tgs:rule_edge_type":
    description: The edge type an edge rule allows.
    uri: "tgs:rule_edge_type"
    from: "tgs:SchemaEdgeRule"
    to: "tgs:SchemaEdgeType"
  "tgs:rule_target":
    description: A type the allowed edge may end at; a rule without one allows any target.
    uri: "tgs:rule_target"
    from: "tgs:SchemaEdgeRule"
    to: "tgs:SchemaType"
  "tgs:edge_from":
    description: A type an edge of this type may start at; an edge type without one may start anywhere.
    from: "tgs:SchemaEdgeType"
    to: "tgs:SchemaType"
    uri: "rdfs:domain"
  "tgs:edge_to":
    description: A type an edge of this type may end at; an edge type without one may end anywhere.
    from: "tgs:SchemaEdgeType"
    to: "tgs:SchemaType"
    uri: "rdfs:range"
  "tgs:inverse_of":
    description: The inverse name points at the edge type it reverses; a symmetric edge type points at itself.
    from: "tgs:SchemaEdgeType"
    to: "tgs:SchemaEdgeType"
    uri: "owl:inverseOf"
  "tgs:declared_by":
    description: The schema note that declares the type or edge type; an inverse name points at the note of the edge type it reverses. Built-in and undeclared types have none.
    from: ["tgs:SchemaType", "tgs:SchemaEdgeType"]
    to: "tgs:SchemaFile"
    uri: "rdfs:isDefinedBy"
  "tgs:instance_of":
    description: "A node of the data graph has this type, as a label it carries. Only in a graph that joins the data with its ontology."
    to: "tgs:SchemaType"
    uri: "rdf:type"
    properties:
      inferred: {kind: boolean, default: false, description: "true when the label comes from a supertype of a written type, not from the note's own type."}
---
The schema ontology: the ontology itself as a graph. Every type, edge type, property, element, section and edge rule a schema note declares is a node, and how they relate (subtyping, endpoints, inverses, what a type holds) are typed edges.

`tg ontology cypher` queries this graph built from the project's schema folder, and `tg cypher --ontology` joins it to the docs and code with a `tgs:instance_of` edge from each typed node to its type. A query can then ask the ontology questions, such as which types require an `owner` property, and join them with the data, such as which decisions nothing motivates although the ontology allows it.

Each type and edge type points with `tgs:declared_by` at the `tgs:SchemaFile` that declares it, so a query can group the ontology by file.

Every name starts with `tgs:`, which TGS reserves for its own vocabulary, so a domain ontology keeps names such as `subtype_of` and `has_property` for itself. Cypher writes them in backticks. Edge lines cannot carry them, so the examples use edge notes. A type holds only what it declares itself; what it inherits is reached through `tgs:subtype_of`, as in `` (t)-[:`tgs:subtype_of`*0..]->()-[:`tgs:has_property`]->(p) ``.
