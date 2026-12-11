## MODIFIED Requirements

### Requirement: Property mapping
The system SHALL export one property per property IRI: `owl:DatatypeProperty` with the XSD range of its kind, or `owl:ObjectProperty` with `tgs:kind "link"` for kind `link`, with `rdfs:domain` the union of the declaring types. Different datatypes SHALL omit the range and restrict the property on each declaring class with `owl:allValuesFrom` its own datatype. `required`, single values and `values` SHALL become restrictions on the declaring class, not global property axioms.

#### Scenario: Properties are global with local restrictions
- **WHEN** `born` is a date on `Person` and a datetime on `Bot`, and `Person` has a required `email` and `status` with values
- **THEN** `born` is one datatype property with a union domain and no range, restricted to `xsd:date` on `Person` and `xsd:dateTime` on `Bot`, a link property has `tgs:kind "link"`, `Person` has `owl:minCardinality 1` and `owl:maxCardinality 1` on `email` and an `owl:allValuesFrom` data range on `status`, and no `owl:FunctionalProperty` is written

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

### Requirement: Loss report
The system SHALL report every construct the ontology does not express, as losses with a code (`owl-abstract`, `owl-closed-edges`, `owl-default`, `owl-edge-property-constraint`, `owl-foreign-term`, `owl-link-values`, `owl-property-conflict`), a subject and a message, sorted by code and subject. The CLI SHALL print the report and include it as `losses` with `--json`; the plugin SHALL show it in a dialog.

#### Scenario: Losses listed
- **WHEN** a schema set has closed edges, a default, a constrained edge property, a foreign class and a property with two kinds (which is not a loss)
- **THEN** exactly those losses are reported, in order

#### Scenario: Losses in the CLI
- **WHEN** the user exports a vault with closed edges and a default as OWL, with and without `--json`
- **THEN** the text output ends with a loss report naming both, the JSON output has them as `losses`, an unknown format exits 2, and a SHACL export with `--ontology-iri` succeeds and ignores it
