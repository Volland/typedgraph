# shacl-interop Specification

## Purpose
Exchanges vault schemas with the RDF world: exports schema notes as W3C SHACL shapes in Turtle and imports SHACL shapes back into schema notes, lossless for the Typed Graph Schema subset and with a report for everything else.

## Requirements

### Requirement: Export schemas as SHACL
The system SHALL export every type and edge type in the schema folder as one SHACL document in Turtle, from the CLI (`tg ontology export <out.ttl> --format shacl [--vault dir] [--base iri]`, also `tg schema export`) and from a plugin command, the output SHALL be deterministic so unchanged schemas produce byte-identical files, and the document SHALL declare the base prefix and only those other prefixes that its terms use.

#### Scenario: Export from the CLI
- **WHEN** the user runs `tg ontology export shapes.ttl --format shacl` in a vault with `Person` and `Company` schemas
- **THEN** `shapes.ttl` contains one node shape per type and parses as valid Turtle

#### Scenario: Deterministic output
- **WHEN** the export runs twice without schema changes
- **THEN** both files are byte-identical

#### Scenario: Only used prefixes
- **WHEN** a vault declares prefix `ex` that no `uri` uses, and one type has `uri: schema:Person`
- **THEN** the document declares `schema`, `sh` and the other prefixes its terms use, and declares neither `ex` nor unused built-in prefixes such as `foaf` and `owl`

#### Scenario: Empty schema folder
- **WHEN** the vault has no schema notes
- **THEN** the export writes a document with only the base prefix and reports that no types were found

### Requirement: Node type mapping
The system SHALL export each type as a `sh:NodeShape` whose `sh:targetClass` is the type's `uri` or the base IRI plus the type name, and each property as a property shape with `sh:path`, a datatype from its kind (text → `xsd:string`, number → `xsd:decimal`, boolean → `xsd:boolean`, date → `xsd:date`, datetime → `xsd:dateTime`, link → `sh:nodeKind sh:IRI`, list → `xsd:string` with many), `sh:minCount 1` when required, `sh:maxCount 1` unless many, `sh:defaultValue` for a default and `sh:in` for `values`.

#### Scenario: Property shape exported
- **WHEN** `Person` declares `email: {kind: text, required: true}`
- **THEN** the Person shape has a property shape with path `email`, datatype `xsd:string`, `sh:minCount 1` and `sh:maxCount 1`

#### Scenario: Declared URI used
- **WHEN** `Company` declares `uri: schema:Organization`
- **THEN** the Company shape's target class is `https://schema.org/Organization`

### Requirement: Edge mapping
The system SHALL export each per-type edge entry as a property shape on the source type's shape with `sh:path` the edge type's IRI, `sh:class` the target type's class when a target is declared, `sh:minCount 1` when required and `sh:maxCount 1` unless many, and SHALL mark a type with an `edges` declaration with `tgs:edgesClosed true`.

#### Scenario: Edge with target exported
- **WHEN** `Person` declares `worksAt: Company`
- **THEN** the Person shape has a property shape with path `worksAt` and `sh:class` the Company class, and no `sh:maxCount`

### Requirement: Edge type shapes
The system SHALL export each edge type that declares `from`, `to` or properties as a node shape for its RDF reification: property shapes on `rdf:subject` with `sh:class` for `from`, on `rdf:object` with `sh:class` for `to`, on `rdf:predicate` with `sh:hasValue` the edge type's IRI, and one property shape per edge property using the node property mapping.

#### Scenario: Edge properties exported
- **WHEN** `worksAt` declares `from: Person`, `to: Company` and property `since: date`
- **THEN** the document has a shape constraining `rdf:predicate` to `worksAt`, `rdf:subject` to Person, `rdf:object` to Company, and `since` to `xsd:date`

### Requirement: Typed Graph annotations
The system SHALL keep what SHACL cannot express as annotations in the `tgs:` namespace, as defined by the published TGS namespace: on node shapes the source note (`tgs:note`), the template link (`tgs:template`), the body of a `schema:` note that serves as the type's template (`tgs:templateBody`), the visualization block (`tgs:visualization`, a JSON literal with sorted keys), `tgs:edgesClosed` and one `tgs:alias` per type alias in declaration order; on property shapes `tgs:edge`, `tgs:kind` and `tgs:default`; and on edge-type shapes `tgs:note` and `tgs:visualization`. Every such annotation SHALL be a non-SHACL predicate so other SHACL consumers can ignore it.

#### Scenario: Visualization preserved
- **WHEN** `Person` declares `visualization: {color: "#3b82f6"}`
- **THEN** the Person shape carries a `tgs:visualization` literal containing that color

#### Scenario: Aliases preserved
- **WHEN** `Decision` declares `aliases: [ADR, Choice]`
- **THEN** the Decision shape carries `tgs:alias "ADR"` and `tgs:alias "Choice"`, and importing it declares the same aliases

#### Scenario: Template link and body kept apart
- **WHEN** `Person` declares `template: "[[Templates/Person]]"` and `Note` is declared by a `schema:` note with a body
- **THEN** the Person shape carries `tgs:template` with the link and the Note shape carries `tgs:templateBody` with the note body

### Requirement: Import SHACL into schema notes
The system SHALL import a SHACL Turtle file into the schema folder from the CLI (`tg ontology import <file.ttl> [--vault dir] [--schema-folder Types] [--layout auto|per-type|single] [--into name] [--force] [--base iri]`, also `tg schema import`) and from a plugin command. The default layout `auto` SHALL group types by `tgs:note` when present and otherwise create one note per type; `per-type` SHALL create one note per type; `single` SHALL put all types in one note. A type already declared in the vault SHALL be written to the note that declares it. Updating SHALL replace only the schema declarations of the imported types and keep each note's body and other frontmatter.

#### Scenario: One note per type
- **WHEN** the user imports a file with shapes for `Person` and `Company`
- **THEN** `Types/Person.md` and `Types/Company.md` are created, each with `schema:`

#### Scenario: Single note layout
- **WHEN** the user imports the same file with `--layout single --into Org`
- **THEN** `Types/Org.md` is created with `Person` and `Company` under `schemas:`

#### Scenario: Existing body kept
- **WHEN** `Types/Person.md` exists with a body and the import contains `Person`
- **THEN** its schema declaration is replaced and its body is unchanged

#### Scenario: Grouped by source note
- **WHEN** a file exported from a vault where `Person` and `Company` were declared in `Types/Org.md` is imported into an empty vault with the default layout
- **THEN** both types are written under `schemas:` in `Types/Org.md`

### Requirement: Import format must match the file
`tg ontology import` SHALL refuse a Turtle file that holds nothing in the format it was told to read, `shacl` by default, with exit code 2 and no note written. A file holds SHACL when it has a node shape, and OWL when it declares an OWL or RDFS class or property. When the file holds the other format, the message SHALL name the `--format` that reads it. A file that holds both SHALL be read in the chosen format.

#### Scenario: OWL file without the format option
- **WHEN** the user exports with `--format owl` and runs `tg ontology import ontology.ttl`
- **THEN** it says that the file has an OWL ontology and to import it with `--format owl`, exits 2 and writes nothing

#### Scenario: SHACL file read as OWL
- **WHEN** the user imports a SHACL export with `--format owl`
- **THEN** it says to import it with `--format shacl`, exits 2 and writes nothing

### Requirement: IRI options are absolute IRIs
`tg ontology export` and `tg ontology import` SHALL refuse a `--base` that is not an absolute IRI, and `tg ontology export --format owl` also such an `--ontology-iri` or `--ontology-version-iri`, with exit code 2, naming the option and writing nothing.

#### Scenario: Invalid base IRI
- **WHEN** the user runs `tg ontology export shapes.ttl --base "not an iri"`
- **THEN** it says that `--base` must be an absolute IRI, exits 2 and does not write `shapes.ttl`

### Requirement: Reverse mapping
The system SHALL read a node shape with `sh:targetClass` as a type named by `sh:name` or the class IRI's local name, a property shape with `sh:datatype` or `sh:nodeKind sh:IRI` as a property, a property shape with `sh:class` or `sh:node` as an edge, and a shape constraining `rdf:predicate` with `sh:hasValue` as an edge type, writing a `uri` whenever the IRI differs from the base IRI plus the name.

#### Scenario: External shape imported
- **WHEN** a file declares a shape targeting `schema:Person` with a property shape on `schema:email` with `sh:datatype xsd:string`
- **THEN** the imported `Person` type has `uri: schema:Person` and a text property `email` with `uri: schema:email`

### Requirement: Drop report
The system SHALL list every SHACL construct outside the supported subset (such as `sh:or`, `sh:sparql`, qualified value shapes, `sh:pattern`, property paths other than a single IRI, and unknown datatypes, which become text) with the shape it came from, SHALL import everything else, and SHALL exit with code 0 when the import succeeded even if items were dropped.

#### Scenario: Unsupported construct reported
- **WHEN** an imported shape uses `sh:or`
- **THEN** the report names the shape and `sh:or`, and the rest of that shape is imported

### Requirement: Lossless round trip
The system SHALL reproduce, for schemas written in the Typed Graph Schema format, the same types, edge types, properties, edges, identifiers, templates, visualization and aliases after an export followed by an import, and the same Turtle after a second export.

#### Scenario: Export import export
- **WHEN** a vault's schemas are exported, imported into an empty vault and exported again
- **THEN** both Turtle files are byte-identical

### Requirement: Imports never clobber silently
The system SHALL refuse to change a schema note that declares types not present in the import, unless `--force` is given, and SHALL never delete schema notes. The CLI SHALL write only notes directly in the schema folder: `--into` SHALL be a note name, with or without `.md`, and a path in `--into` or a type name that leads elsewhere SHALL be refused with exit code 2 and no note written.

#### Scenario: Mixed note protected
- **WHEN** `Types/Org.md` declares `Person` and `Team` and the import contains only `Person`
- **THEN** the import reports the conflict and leaves `Types/Org.md` unchanged

#### Scenario: Path outside the schema folder
- **WHEN** the user runs `tg ontology import shapes.ttl --layout single --into ../../Org`, or the file names a type `../../Org`
- **THEN** the command exits 2 and writes nothing

#### Scenario: Note name with extension
- **WHEN** the user runs `tg ontology import shapes.ttl --layout single --into Org.md`
- **THEN** the types are written to `Types/Org.md`

### Requirement: Layouts that cannot keep a template are reported
The system SHALL report each template body that the chosen layout cannot keep, because a note declaring several types has no template body, and SHALL name the per-type layout as the way to keep it.

#### Scenario: Single layout drops a template body
- **WHEN** a type with a template body is imported with `--layout single`
- **THEN** the import reports that its template body was not kept and suggests `--layout per-type`

### Requirement: Imported prefixes placed with their users
The system SHALL write each imported non-builtin prefix to the `prefixes:` of the first note whose imported declarations use it, and to the first written note when no declaration uses it.

#### Scenario: Prefix follows its type
- **WHEN** an imported file declares prefix `foaf:` used only by the `Person` shape, with the per-type layout
- **THEN** `Types/Person.md` declares `foaf` under `prefixes:` and `Types/Company.md` does not

### Requirement: Type inheritance in SHACL
A type's node shape SHALL carry only its own declarations. Each supertype SHALL be exported as an `rdfs:subClassOf` statement on the type's class, and an abstract type as `tgs:abstract true`. Import SHALL read both back into `is` and `abstract`.

#### Scenario: Supertypes exported as subclasses
- **WHEN** `Person` is `[LegalEntity]` and `LegalEntity` is abstract
- **THEN** the export contains `:Person rdfs:subClassOf :LegalEntity`
- **AND** `LegalEntity`'s shape has `tgs:abstract true`
- **AND** `Person`'s shape has no property shape for the inherited `name`

#### Scenario: Round trip keeps supertypes
- **WHEN** that export is imported and written back as schema notes
- **THEN** the notes declare the same `is` and `abstract`, produce the same supertypes, and export to the same Turtle

### Requirement: Inverse edges in SHACL
The SHACL export SHALL write an edge type's `inverseEdge` on its edge shape as `tgs:inverseEdge` with a blank node holding `sh:path` (the inverse's IRI: its `uri` expanded, else the base IRI plus its name), `sh:name` (the inverse name) and, when declared, `sh:description` and `tgs:visualization` (JSON). A type's edge rule for an inverse name SHALL use the inverse's IRI as its `sh:path`. The import SHALL read the blank node back, with `uri` derived from `sh:path` as for edge types, and SHALL read a plain string `tgs:inverseEdge` as the name alone, so that the round trip keeps the inverse.

#### Scenario: Inverse round trip
- **WHEN** `worksAt` declares `inverseEdge: hasEmployee` and the schema is exported and imported
- **THEN** the edge shape carries `tgs:inverseEdge [ sh:path :hasEmployee ; sh:name "hasEmployee" ]` and the imported `worksAt` has the same inverse

#### Scenario: Inverse with uri and visualization
- **WHEN** `works_at` declares `inverseEdge: {name: has_employee, uri: "ex:employee", visualization: {line: dashed}, description: ...}` and the schema is exported and imported
- **THEN** the blank node has `sh:path ex:employee`, the description and the visualization, a type rule for `has_employee` has `sh:path ex:employee`, and importing and exporting again gives the same Turtle
