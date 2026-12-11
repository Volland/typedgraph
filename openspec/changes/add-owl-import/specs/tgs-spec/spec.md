## MODIFIED Requirements

### Requirement: TGS 0.8 draft
The specification SHALL be kept as a draft of TGS 0.8, with 0.7 archived unchanged and still the latest published version; the reader implements the draft. 0.8 adds the `aliases` key of a type declaration (section 4.11), the shared namespace of type names and aliases, the `type-alias` diagnostic, the `unknown-type` diagnostic (section 9), and includes a conformance example of them. It SHALL also add the normative OWL mapping (section 14) with its import (section 14.8) and round trip (section 14.9), OWL exporter and OWL importer conformance levels, the annotation term `tgs:edgeType` in `namespace.json`, the built-in prefix `owl`, and an expected `ontology.ttl` for the conformance examples an OWL exporter must reproduce. The JSON Schema SHALL accept the new key, and every 0.7 note SHALL be a valid 0.8 note.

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

#### Scenario: Draft 0.8 with the OWL import
- **WHEN** the spec folder is read
- **THEN** `SPEC.md` is the 0.8 draft with sections "14.8 Import" and "14.9 Round trip", an "OWL importer" conformance level and the `owl-open-edges` loss
- **AND** `archive/v0.7/SPEC.md` has no OWL import

#### Scenario: Draft 0.8 with the OWL mapping
- **WHEN** the spec folder is read
- **THEN** `SPEC.md` is the 0.8 draft with section "14. OWL mapping", an "OWL exporter" conformance level and the `owl-abstract` loss
- **AND** `namespace.json` defines `tgs:edgeType`, and example `12-owl` has an `ontology.ttl`
- **AND** `archive/v0.7/SPEC.md` has no OWL mapping and `archive/v0.7/examples/` has no `12-owl`

### Requirement: Conformance levels
The specification SHALL define the conformance levels reader (parses every key), validator (reader plus the advisory diagnostics), SHACL exchanger (validator plus the export and import mapping), document validator (validator plus document elements and sections), OWL exporter (reader plus the OWL export mapping) and OWL importer (reader plus the OWL import and round trip), and SHALL include example notes with the expected parse result and diagnostics for each level, with the expected SHACL shapes and OWL ontology where a level writes RDF.

#### Scenario: Conformance examples shipped
- **WHEN** an implementer downloads the specification bundle
- **THEN** it contains example notes paired with the expected parse result and diagnostics, and examples with a `shapes.ttl` and an `ontology.ttl` that an exporter's output must be isomorphic to
