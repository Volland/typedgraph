# tgs-spec Specification

## Purpose
Publishes the schema-note YAML format as an open, versioned specification, Typed Graph Schema (TGS), so other tools can read, validate and write the same ontologies without depending on this project's code.

## Requirements

### Requirement: Published specification
The project SHALL publish the current TGS version, 0.2, as a standalone document covering schema note location, the `schema:`, `schemas:` and `edgeTypes:` forms, properties, edges, identifiers and prefixes, the `id` key for identifiers of new notes, templates and template tokens, advisory validation semantics, the SHACL mapping and conformance levels, at a stable versioned URL on the project website, with the source kept in the repository and every earlier version kept unchanged in the repository archive.

#### Scenario: Spec reachable at a versioned URL
- **WHEN** the website is published
- **THEN** the TGS 0.2 specification is reachable at a URL containing `spec/tgs/v0.2/` and TGS 0.1 at a URL containing `spec/tgs/v0.1/`

#### Scenario: Spec is self-contained
- **WHEN** a reader has only the published specification
- **THEN** it defines every key a schema note may use and the meaning of each, without reference to plugin source code

#### Scenario: Earlier version compatible
- **WHEN** a schema note valid under TGS 0.1 is read by a TGS 0.2 reader
- **THEN** it reads with the same types, properties and edges and no new diagnostics

### Requirement: Machine-readable schema
The project SHALL publish a JSON Schema (draft 2020-12) for the TGS frontmatter keys next to the specification, and every example in the specification and the schema scaffold SHALL validate against it.

#### Scenario: Examples validate
- **WHEN** the test suite runs
- **THEN** every example schema note in the specification validates against the published JSON Schema

#### Scenario: Invalid note rejected
- **WHEN** a frontmatter block uses `edges: 5`
- **THEN** it fails validation against the JSON Schema

### Requirement: Namespace IRI
The project SHALL define the `tgs:` namespace IRI used for annotations in SHACL exports and for the schema ontology's own terms as `https://typedgraph.org/ns/tgs#`, and that IRI SHALL resolve to a page documenting each term listed in `spec/tgs/namespace.json` and naming the former namespace. A SHACL import SHALL read terms in the former namespace `https://volland.github.io/obsigraph/ns/tgs#` as the same terms.

#### Scenario: Namespace documented
- **WHEN** a user opens the `tgs:` namespace IRI in a browser
- **THEN** a page lists `tgs:note`, `tgs:template`, `tgs:templateBody`, `tgs:visualization`, `tgs:edgesClosed`, `tgs:edge`, `tgs:kind` and `tgs:default` with their meaning

#### Scenario: Former namespace imported
- **WHEN** a SHACL export whose `tgs:` terms use the former namespace is imported
- **THEN** the declarations, dropped constructs and prefixes equal those of the same export in the current namespace, and no `tgs` vault prefix is kept

### Requirement: Conformance levels
The specification SHALL define the conformance levels reader (parses every key), validator (reader plus the advisory diagnostics), SHACL exchanger (validator plus the export and import mapping), document validator (validator plus document elements and sections), OWL exporter (reader plus the OWL export mapping) and OWL importer (reader plus the OWL import and round trip), and SHALL include example notes with the expected parse result and diagnostics for each level, with the expected SHACL shapes and OWL ontology where a level writes RDF.

#### Scenario: Conformance examples shipped
- **WHEN** an implementer downloads the specification bundle
- **THEN** it contains example notes paired with the expected parse result and diagnostics, and examples with a `shapes.ttl` and an `ontology.ttl` that an exporter's output must be isomorphic to

### Requirement: Versioning
A schema note MAY declare `tgs: "<major>.<minor>"`; a note without it SHALL be read as version 0.1. A reader SHALL read notes declaring a newer minor version of the same major version and SHALL report keys it does not know; it SHALL report a note declaring a different major version and ignore its schema. Published versions SHALL never change after publication.

#### Scenario: Newer minor version
- **WHEN** a note declares `tgs: "0.3"` and uses an unknown key
- **THEN** a 0.2 reader reads the known keys and reports the unknown one

#### Scenario: Different major version
- **WHEN** a note declares `tgs: "1.0"` and the reader implements 0.x
- **THEN** the reader reports the version and does not use that note's schema

### Requirement: Host independence
The specification SHALL be implementable outside Obsidian: link-valued keys such as `template` SHALL accept a wikilink, a markdown link or a vault-relative path, and the schema folder SHALL be a configurable default.

#### Scenario: Markdown link template
- **WHEN** a type declares `template: "[Person](../Templates/Person.md)"`
- **THEN** a conforming reader resolves it to `Templates/Person.md`

### Requirement: Archived versions and latest redirect
The website build SHALL publish the current version and every archived version under `spec/tgs/v<version>/` with their source files, SHALL publish archived versions byte-for-byte from `spec/tgs/archive/`, and `spec/tgs/` SHALL redirect to the current version.

#### Scenario: Latest redirect
- **WHEN** a user opens `spec/tgs/` on the website
- **THEN** the browser is sent to `spec/tgs/v0.2/`

#### Scenario: Archive unchanged
- **WHEN** the site is built after TGS 0.2 was published
- **THEN** the files under `spec/tgs/v0.1/` equal those in `spec/tgs/archive/v0.1/`

### Requirement: TGS 0.7 published
The specification SHALL have been published as TGS 0.7, with 0.6 archived unchanged, and SHALL keep 0.7 unchanged in the archive. 0.7 adds the keys `is` and `abstract` (section 4.10), labels that include supertypes, and the inheritance diagnostics. It also adds `inverseEdge` to edge type declarations (a name, or a mapping with `name`, `uri`, `visualization` and `description`), the canonical edge view, the `inverse-conflict`, `inverse-mismatch` and `invalid-name` diagnostics, the `invalid-name` report for edge type and inverse names an edge line cannot carry, and the `tgs:inverseEdge` blank node. Its JSON Schema SHALL accept the new keys, the namespace SHALL document `tgs:abstract`, and every 0.6 note SHALL be a valid 0.7 note.

#### Scenario: Published 0.7 with type inheritance
- **WHEN** the spec folder is read
- **THEN** `archive/v0.7/SPEC.md` is version 0.7 with section 4.10 Inheritance
- **AND** its JSON Schema `$id` is `https://typedgraph.org/spec/tgs/v0.7/tgs.schema.json` and accepts `is` and `abstract`
- **AND** `archive/v0.6/` keeps 0.6, whose JSON Schema rejects those keys

#### Scenario: 0.6 note under 0.7
- **WHEN** a 0.7 reader reads a 0.6 schema note whose edge type names an edge line can carry
- **THEN** it reads the same declarations with no new diagnostics

### Requirement: TGS 0.8 draft
The specification SHALL be kept as a draft of TGS 0.8, with 0.7 archived unchanged and still the latest published version; the reader implements the draft. 0.8 adds the `aliases` key of a type declaration (section 4.11), the shared namespace of type names and aliases, the `type-alias` diagnostic, the `unknown-type` diagnostic (section 9), the kinds of names with the `invalid-name` report for a type name that is not a plain name (section 2.2), the reserved names that start with `tgs:` (section 2.2), and includes a conformance example of them. It SHALL also add the normative OWL mapping (section 14) with its import (section 14.8) and round trip (section 14.9), OWL exporter and OWL importer conformance levels, the annotation term `tgs:edgeType` in `namespace.json`, the built-in prefix `owl`, and an expected `ontology.ttl` for the conformance examples an OWL exporter must reproduce. The JSON Schema SHALL accept the new key, and every 0.7 note SHALL be a valid 0.8 note.

#### Scenario: Draft 0.8 with type aliases
- **WHEN** the spec folder is read
- **THEN** `SPEC.md` is a draft of version 0.8, not marked published, with section 4.11 Aliases and the `type-alias` diagnostic
- **AND** its JSON Schema `$id` is `https://typedgraph.org/spec/tgs/v0.8/tgs.schema.json` and accepts `aliases`
- **AND** `archive/v0.7/` keeps 0.7, whose JSON Schema rejects `aliases`, and has no aliases example
- **AND** the site builder renders 0.8 at `spec/tgs/v0.8/` with a draft notice, and `spec/tgs/` redirects to 0.7
- **AND** the site builder publishes 0.7

#### Scenario: Draft 0.8 with unknown-type
- **WHEN** the spec folder is read
- **THEN** `SPEC.md` is the 0.8 draft and lists `unknown-type` among the diagnostics
- **AND** its JSON Schema `$id` is `https://typedgraph.org/spec/tgs/v0.8/tgs.schema.json`
- **AND** `archive/v0.7/` keeps 0.7, without `unknown-type`, and its conformance examples read the same declarations under 0.8

#### Scenario: Draft 0.8 with names
- **WHEN** the spec folder is read
- **THEN** `SPEC.md` is the 0.8 draft with section "2.2 Names", which defines plain, edge line and quoted names and their backtick form in openCypher, and lists `invalid-name` for type names that are not plain names
- **AND** section 2.2 reserves `tgs:` names, which its JSON Schema accepts as edge type and inverse names, unlike `schema:worksFor`
- **AND** its JSON Schema rejects a type name that is empty or starts or ends with whitespace, and example `13-names` reports such names
- **AND** `archive/v0.7/SPEC.md` has no section 2.2

#### Scenario: Draft 0.8 with the OWL import
- **WHEN** the spec folder is read
- **THEN** `SPEC.md` is the 0.8 draft with sections "14.8 Import" and "14.9 Round trip", an "OWL importer" conformance level and the `owl-open-edges` loss
- **AND** `archive/v0.7/SPEC.md` has no OWL import

#### Scenario: Draft 0.8 with the OWL mapping
- **WHEN** the spec folder is read
- **THEN** `SPEC.md` is the 0.8 draft with section "14. OWL mapping", an "OWL exporter" conformance level and the `owl-abstract` loss
- **AND** `namespace.json` defines `tgs:edgeType`, and example `12-owl` has an `ontology.ttl`
- **AND** `archive/v0.7/SPEC.md` has no OWL mapping and `archive/v0.7/examples/` has no `12-owl`

### Requirement: TGS 0.6 published
The specification SHALL be published as TGS 0.6 with 0.5 archived unchanged. 0.6 adds no key and changes no rule; its version address, JSON Schema `$id` and namespace SHALL be under `https://typedgraph.org/`. The site SHALL serve archived versions whose published addresses no longer resolve with a notice naming their new address.

#### Scenario: Published 0.6 at typedgraph.org
- **WHEN** the spec folder is read
- **THEN** `SPEC.md` is version 0.6 with its version address and namespace under typedgraph.org, its JSON Schema `$id` is `https://typedgraph.org/spec/tgs/v0.6/tgs.schema.json`, `archive/v0.5/SPEC.md` keeps its former addresses, and the site builder publishes 0.6

### Requirement: AsciiDoc notes in TGS 0.3
TGS 0.3 SHALL define a note as a Markdown or AsciiDoc file and SHALL document the AsciiDoc forms: the leading `////` property block, `:tg-*:` attributes and their precedence, `@tg` comment edges and their section anchoring, and cross-format link resolution. It SHALL be published at a versioned URL alongside earlier versions, and schema notes SHALL remain Markdown.

#### Scenario: Published 0.3
- **WHEN** the website is published
- **THEN** the TGS 0.3 specification is reachable at a URL containing `spec/tgs/v0.3/` and earlier versions remain reachable unchanged

#### Scenario: AsciiDoc example
- **WHEN** a reader follows the AsciiDoc example in the specification
- **THEN** it shows a chapter with properties and comment edges and the graph those produce
