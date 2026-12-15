# owl-export Specification

## Purpose

TBD - created by archiving change add-owl-export. Update Purpose after archive.

## Requirements

### Requirement: Export schemas as OWL
The system SHALL export every type and edge type in the schema folder as one OWL 2 ontology in Turtle, from the CLI (`tg ontology export <out.ttl> --format owl [--vault dir] [--schema-folder Types] [--base iri] [--ontology-iri iri] [--ontology-version-iri iri]`) and from the plugin command "Export schemas as OWL", whose settings "OWL ontology IRI" and "OWL ontology version IRI" play the part of the two options. The ontology SHALL use the same identifiers as the SHACL export, its IRI SHALL default to the base IRI without a trailing `#` or `:` and MAY be given with `--ontology-iri`, an optional `--ontology-version-iri` SHALL be written as `owl:versionIRI`, a SHACL export SHALL accept both options and ignore them, output SHALL be deterministic, and the document SHALL declare the base prefix and only those other prefixes that its terms use.

#### Scenario: Export from the CLI as OWL
- **WHEN** the user runs `tg ontology export ontology.ttl --format owl --ontology-iri https://example.org/people` in a vault with `Person` and `Company` schemas
- **THEN** `ontology.ttl` declares `<https://example.org/people>` as an `owl:Ontology` labelled with the schema folder and `:Person` as an `owl:Class`, and the command exits 0

#### Scenario: Ontology IRI from the base IRI
- **WHEN** the user exports as OWL with `--base https://example.org/people#` and no `--ontology-iri`, or with the default base `urn:tgs:`
- **THEN** the ontology is `<https://example.org/people>`, or `<urn:tgs>`, and every class and property in the base IRI has it as `rdfs:isDefinedBy`
- **AND** a base ending in `/` is the ontology IRI unchanged, and a given ontology IRI replaces the derived one

#### Scenario: Ontology version IRI
- **WHEN** the user exports as OWL with `--ontology-version-iri https://example.org/people/1.0`
- **THEN** the ontology has `owl:versionIRI <https://example.org/people/1.0>`, and an export without the option has no `owl:versionIRI`
- **AND** a SHACL export with the option succeeds and does not contain the version IRI

#### Scenario: Ontology IRIs in the plugin
- **WHEN** the user sets the plugin settings "OWL ontology IRI" and "OWL ontology version IRI" and runs "Export schemas as OWL"
- **THEN** the ontology is named by the first and has the second as `owl:versionIRI`; left empty, the ontology IRI is derived from the schema base IRI and no version IRI is written

#### Scenario: Only used prefixes in the ontology
- **WHEN** a vault declares prefix `ex` that no `uri` uses, and one type has `uri: schema:Person`
- **THEN** the ontology declares `owl`, `rdfs`, `schema` and the other prefixes its terms use, and declares neither `ex` nor `sh`, `foaf` or `rdf` when nothing uses them

#### Scenario: Deterministic ontology
- **WHEN** the export runs twice without schema changes
- **THEN** both outputs are byte-identical, and an empty schema set gives an ontology header only with no losses

#### Scenario: Same IRIs as SHACL
- **WHEN** a schema set is exported as SHACL and as OWL
- **THEN** every `sh:targetClass` and `sh:class` of the SHACL export is an `owl:Class`, and every property path is declared in the ontology

### Requirement: Class mapping
The system SHALL export each type, and each type named only as a target or endpoint, as an `owl:Class` with `rdfs:label` and `rdfs:comment` from its description; a class in the base IRI SHALL have `rdfs:isDefinedBy` the ontology. The system SHALL NOT write disjointness axioms.

#### Scenario: Types become classes
- **WHEN** `Person` (described), `Bot` and `Company` (`uri: schema:Organization`) are declared and an edge type targets `Team`
- **THEN** all four are `owl:Class`, `Person` has its label and comment and is defined by the ontology, `schema:Organization` is not, and no `owl:disjointWith` is written

### Requirement: Property mapping
The system SHALL export one property per property IRI: `owl:DatatypeProperty` with the XSD range of its kind, or `owl:ObjectProperty` with `tgs:kind "link"` for kind `link`, with `rdfs:domain` the union of the declaring types. Different datatypes SHALL omit the range and restrict the property on each declaring class with `owl:allValuesFrom` its own datatype. `required`, single values and `values` SHALL become restrictions on the declaring class, not global property axioms.

#### Scenario: Properties are global with local restrictions
- **WHEN** `born` is a date on `Person` and a datetime on `Bot`, and `Person` has a required `email` and `status` with values
- **THEN** `born` is one datatype property with a union domain and no range, restricted to `xsd:date` on `Person` and `xsd:dateTime` on `Bot`, a link property has `tgs:kind "link"`, `Person` has `owl:minCardinality 1` and `owl:maxCardinality 1` on `email` and an `owl:allValuesFrom` data range on `status`, and no `owl:FunctionalProperty` is written

### Requirement: Edge type mapping
The system SHALL export each edge type as an `owl:ObjectProperty` with `rdfs:domain` from `from` and `rdfs:range` from `to`, each a union for several types, with its label, description, schema note and visualization.

#### Scenario: Edge types become object properties
- **WHEN** `worksAt` is declared `from: Person`, `to: [Company, Team]` with a description and a visualization
- **THEN** `:worksAt` is an object property with domain `:Person`, a union range, its comment and `tgs:visualization`

### Requirement: Edges of a type as restrictions
The system SHALL export each entry of a type's `edges` as restrictions on the type's class: `owl:allValuesFrom` its targets, `owl:someValuesFrom` them when required (`owl:minCardinality 1` for any target), `owl:maxCardinality 1` when not many, `owl:allValuesFrom owl:Thing` when none of these applies, and `tgs:edgesClosed true` on a type that declares `edges`. The description of an entry SHALL annotate the axiom of its first restriction.

#### Scenario: Edge entries become restrictions
- **WHEN** `Person` declares `worksAt: Company`, `mentor: {target: Person, many: false}`, `knows: [Person, Bot]`, a required `manager: Person` and a required `likes` with any target
- **THEN** the `Person` class has the matching `allValuesFrom`, `someValuesFrom`, `minCardinality` and `maxCardinality` restrictions and `tgs:edgesClosed true`
- **AND** an entry `e` without targets or constraints becomes `owl:allValuesFrom owl:Thing`

#### Scenario: Edge description on the axiom
- **WHEN** an edge entry with a target has a description and one without a target or constraint has a description
- **THEN** an `owl:Axiom` annotates the `rdfs:subClassOf` axiom of the first restriction of each with its description, the second on its `owl:allValuesFrom owl:Thing` restriction, and no description is reported as lost

### Requirement: Edge properties as annotation properties
The system SHALL export each edge property as an `owl:AnnotationProperty` with `rdfs:range` its XSD datatype, `tgs:kind` for kind `list` or `link`, and `tgs:edgeType` for each edge type that declares it.

#### Scenario: Edge properties are annotation properties
- **WHEN** `worksAt` declares `since: date` and a required `role` with values
- **THEN** `:since` is an annotation property with range `xsd:date`, and `:role` has `tgs:edgeType :worksAt`

### Requirement: Inheritance and inverse edges
The system SHALL export a supertype named in `is` as `rdfs:subClassOf` on the subtype and SHALL write restrictions only for a type's own declarations. It SHALL export `abstract: true` as `tgs:abstract true` and report it. It SHALL export a named inverse edge as an object property with `owl:inverseOf` the edge type, at the IRI the SHACL export uses for the inverse, and an edge type that is its own inverse as `owl:SymmetricProperty`.

#### Scenario: Supertypes become subclasses
- **WHEN** a schema set has an abstract `Agent` with an edge entry and a `Person` with `is: Agent`
- **THEN** `Person` is `rdfs:subClassOf` `Agent`, only `Agent` carries the inherited restriction, `Agent` is `tgs:abstract true`, and `owl-abstract` is reported for `Agent`

#### Scenario: Inverse and symmetric edge types
- **WHEN** an edge type `owns` declares the inverse `owned_by` and an edge type `related_to` is its own inverse
- **THEN** `owned_by` is an object property with `owl:inverseOf` `owns`, and `related_to` is an `owl:SymmetricProperty`

### Requirement: OWL 2 DL output
The system SHALL write an ontology in OWL 2 DL: every IRI declared once, every `tgs:` term used declared `owl:AnnotationProperty`, no reserved vocabulary declared, cardinalities typed `xsd:nonNegativeInteger`. An IRI used in two roles SHALL keep one, in the order class, object property, datatype property, annotation property.

#### Scenario: Declared terms
- **WHEN** each conformance example is exported
- **THEN** every IRI has one declaration, every non-reserved predicate is a declared annotation property, every `owl:onProperty` is an object or datatype property, and every restriction filler and domain is a class

#### Scenario: One role per term
- **WHEN** `since` is both a frontmatter property of `A` and an edge property
- **THEN** `:since` is only a datatype property and `owl-property-conflict` is reported

### Requirement: Loss report
The system SHALL report every construct the ontology does not express, as losses with a code (`owl-abstract`, `owl-closed-edges`, `owl-default`, `owl-edge-property-constraint`, `owl-foreign-term`, `owl-link-values`, `owl-property-conflict`), a subject and a message, sorted by code and subject. The CLI SHALL print the report and include it as `losses` with `--json`; the plugin SHALL show it in a dialog.

#### Scenario: Losses listed
- **WHEN** a schema set has closed edges, a default, a constrained edge property, a foreign class and a property with two kinds (which is not a loss)
- **THEN** exactly those losses are reported, in order

#### Scenario: Losses in the CLI
- **WHEN** the user exports a vault with closed edges and a default as OWL, with and without `--json`
- **THEN** the text output ends with a loss report naming both, the JSON output has them as `losses`, an unknown format exits 2, and a SHACL export with `--ontology-iri` succeeds and ignores it
