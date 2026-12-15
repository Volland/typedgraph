# owl-import Specification

## Purpose

TBD - created by archiving change add-owl-import. Update Purpose after archive.

## Requirements

### Requirement: Import OWL into schema notes
The system SHALL import an OWL 2 ontology in Turtle into schema notes, from the CLI (`tg ontology import <file.ttl> --format owl [--vault dir] [--schema-folder Types] [--base iri] [--layout auto|per-type|single] [--into name] [--force]`) and from the plugin command "Import OWL ontology". It SHALL place the declarations as the SHACL import does: grouped by `tgs:note`, one note per type, or all in one note (`Ontology` unless `--into` names another), rewriting only the schema keys of existing notes and never deleting a note. It SHALL declare only the prefixes that an imported identifier uses.

#### Scenario: Import from the CLI as OWL
- **WHEN** the user exports a vault as OWL and runs `tg ontology import ontology.ttl --format owl` in an empty vault
- **THEN** the schema notes are created with the same declarations and bodies, the output ends with "Loss report: everything was imported." and the command exits 0
- **AND** an ontology from another tool imports with `--layout single` into `Types/Ontology.md`, and an unknown format exits 2

#### Scenario: Notes placed like a SHACL import
- **WHEN** an exported ontology with `tgs:note "Types/People.md"` and extra prefix declarations is imported
- **THEN** the declarations go to `Types/People.md`, and only the prefixes their `uri`s use are declared

### Requirement: Class and property mapping
The system SHALL read every class of an ontology as a type, except in an ontology written by an exporter (one where a term has `tgs:note`), where a class without `tgs:note` and without statements other than its declaration, label and `rdfs:isDefinedBy` is only a target. A term SHALL be named by its one plain `rdfs:label`, else its local name, with a `uri` when its IRI is not the base IRI plus that name. `rdfs:subClassOf` a named class SHALL be read as `is`, and the `tgs:` annotations as in SHACL. A datatype property, or an object property with `tgs:kind "link"`, SHALL be a property of every type in its domain and of every type that restricts it, with its kind from its range or a per-type `owl:allValuesFrom` datatype, single when functional or restricted to one value, required when restricted to at least one, and with the values of an `owl:oneOf` data range.

#### Scenario: Classes become types
- **WHEN** a hand-written ontology declares `:Food` labelled `"food"@en`, `:Pizza` labelled `"Pizza"` with a comment and `rdfs:subClassOf :Food`, and `schema:Thing`
- **THEN** the types are `Food`, `Pizza` (described, `is: [Food]`) and `Thing` with `uri: schema:Thing`, and nothing is reported

#### Scenario: Properties from domains and restrictions
- **WHEN** `:name` has a union domain of `:A` and `:B`, `:A` restricts it to `owl:cardinality 1`, `:price` is functional with range `owl:real`, and `:A` restricts `:size` to `xsd:integer` while `:size` has no range
- **THEN** `name` is required and single on `A` and many on `B` with the comment as description on both, `price` is a single number on `B`, `size` is a number on `A` and text on `B`, and the missing range on `B` is reported

### Requirement: Edge mapping
The system SHALL read an object property as an edge type when it has `tgs:note` (exported ontologies) or a domain, range, comment, edge property or `owl:SymmetricProperty` (other ontologies), with `from` and `to` from its domain and range. Of two properties related by `owl:inverseOf`, the one with `tgs:note`, else the object of the statement, SHALL be the edge type and the other its `inverseEdge`; a symmetric property SHALL be its own inverse. An annotation property with `tgs:edgeType` SHALL be a property of that edge type. Restrictions on an object property SHALL be read as an entry of the class's `edges`: targets from `owl:allValuesFrom` (`owl:Thing` for any target), required from `owl:someValuesFrom` or a minimum cardinality of 1, single from a maximum of 1 or `owl:FunctionalProperty`, and the description from an `owl:Axiom` comment on the restriction. A class with edge restrictions but without `tgs:edgesClosed` SHALL also list the edge types whose domain names it, and be reported.

#### Scenario: Edge types from object properties
- **WHEN** `:hasBase` has domain and range, `:isBaseOf` is `owl:inverseOf :hasBase` with a comment, `:near` is symmetric, `:weight` is an annotation property with `tgs:edgeType :hasBase`, and `:parent` and `:child` are stated inverses of each other with unrelated domains
- **THEN** `hasBase` has `from`, `to`, the inverse `isBaseOf` with its description and the edge property `weight: number`, `near` is its own inverse, `child` has the inverse `parent`, and only `parent`'s own declarations are reported

#### Scenario: Edges of a type from restrictions
- **WHEN** an open class `:Pizza` has `owl:someValuesFrom` restrictions on the functional `:hasBase` (whose range is that class) and on `:likes`, an `owl:allValuesFrom` restriction on `:hasTopping`, and `:bakedIn` has domain `:Pizza`
- **THEN** `Pizza` declares `hasBase` (single, required), `likes` (required), `hasTopping` (targets) and `bakedIn` (any target), with `owl-open-edges` for `Pizza` and `owl-some-values` for `Pizza.likes` only

### Requirement: Round trip with the OWL export
For schemas written in TGS, the system SHALL read an exported ontology back into the declarations it came from, except what the export reported as lost and property descriptions that OWL merges, and exporting them again SHALL give byte-identical Turtle.

#### Scenario: Conformance examples round trip
- **WHEN** each conformance example is exported as OWL, imported, placed into notes and exported again
- **THEN** both exports are byte-identical and the import reports no losses

#### Scenario: Declarations come back
- **WHEN** a schema set with an abstract supertype, aliases, sections, list, link, number and per-type datatype properties, values, edge entries with targets, required, single and description, a foreign class, an edge type with an inverse, visualization and edge properties, and a symmetric edge type is exported and imported
- **THEN** the imported types and edge types match the declarations, a target-only class is not a type, and nothing is reported

### Requirement: Import loss report
The system SHALL report every construct it does not map, as losses with a code (`owl-ambiguous-description`, `owl-invalid-annotation`, `owl-inverse-declaration`, `owl-name-conflict`, `owl-open-edges`, `owl-role-conflict`, `owl-some-values`, `owl-unknown-datatype`, `owl-unplaced-property`, `owl-unsupported`), a subject and a message, sorted by code, subject and message, and SHALL import the rest. The CLI SHALL print the report and include it as `losses` with `--json`; the plugin SHALL show it in the import dialog.

#### Scenario: Losses listed
- **WHEN** an ontology has `owl:imports`, `owl:disjointWith`, `owl:equivalentClass`, a qualified cardinality, a complement class, an unknown annotation, a transitive property, a property without domain, an individual and a general class axiom
- **THEN** each is reported with its code and subject in order, and the rest is imported
- **AND** a term declared in two roles, two classes named alike and a class with two comments are reported as `owl-role-conflict`, `owl-name-conflict` and `owl-ambiguous-description`

#### Scenario: Losses in the CLI
- **WHEN** the user imports an ontology with `owl:disjointWith`, with and without `--json`
- **THEN** the text output ends with a loss report naming it, and the JSON output has it under `losses`
