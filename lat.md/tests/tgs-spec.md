---
type: Scenario
lat:
  require-code-mention: true
---
# TGS Specification Tests

Test specifications for the published Typed Graph Schema specification, its JSON Schema and its conformance examples. See [[rdf#Typed Graph Schema]].

## Conformance examples pass

Every example in `spec/tgs/examples` gives the expected declarations and diagnostics through the reader and validator, the expected SHACL and OWL where present, and the expected JSON Schema result per note.

## Spec examples validate

Every YAML example in `SPEC.md` and the schema scaffold validates against the JSON Schema and reads without diagnostics.

## Invalid notes rejected

Malformed declarations such as `edges: 5`, an unknown kind or an unknown key fail the JSON Schema.

## Namespace terms documented

Every `tgs:` term the SHACL export or import uses, or the schema ontology has as a `uri`, is listed in `namespace.json`, and no listed term is unused.

## AsciiDoc example reads as documented

The AsciiDoc chapter in `SPEC.md` section 2.1 produces the node, properties, edges with their `section` and the id alias that the table below it lists.

## Version 0.3 published beside 0.2

The specification, JSON Schema `$id` and site build name 0.3 as the current version, and 0.2 stays in `spec/tgs/archive/v0.2/` with its text unchanged.

## Version 0.6 published at typedgraph.org

Archived 0.6 has its version address, `tgs:` namespace and JSON Schema `$id` under typedgraph.org, and archived 0.5 keeps its former addresses.

## Version 0.7 adds type inheritance

Archived 0.7 `SPEC.md` has section 4.10 Inheritance. Its JSON Schema `$id` is the 0.7 address and accepts `is` and `abstract`, which the archived 0.6 JSON Schema rejects.

## Version 0.8 drafted with type aliases

`SPEC.md` is a draft of 0.8 that documents `aliases` and `type-alias`, and the JSON Schema `$id` is the 0.8 address and accepts `aliases`. The site renders the draft with a notice, the latest redirect stays on 0.7, and 0.7 is archived unchanged.

## Version 0.8 adds unknown-type

`SPEC.md` is the 0.8 draft and lists `unknown-type`; its JSON Schema `$id`, `TGS_VERSION` and the site build say 0.8. The archived 0.7 has no `unknown-type`, and its conformance examples read the same declarations under 0.8.

## Version 0.8 adds names

`SPEC.md` is the 0.8 draft with section 2.2, which defines plain, edge line, quoted and reserved names, and lists `invalid-name` for type names; the archived 0.7 has neither.

## Version 0.8 adds the OWL mapping

`SPEC.md` is the 0.8 draft with section 14, the OWL mapping, an OWL exporter conformance level and the `owl-abstract` loss; `namespace.json` has `tgs:edgeType` and example `12-owl` ships an `ontology.ttl`. The archived 0.7 has neither.

## Version 0.8 adds the OWL import

`SPEC.md` has sections 14.8 Import and 14.9 Round trip, an OWL importer conformance level and the `owl-open-edges` loss; the archived 0.7 has no OWL importer.

## Former namespace imports unchanged

A SHACL export rewritten to the former `tgs:` namespace imports to the same types, edge types, prefixes and dropped constructs as the current one, and keeps no `tgs` vault prefix.
