---
type: Scenario
lat:
  require-code-mention: true
---
# OWL Import Tests

Test specifications for importing an OWL 2 ontology into schema notes, covering every scenario in the owl-import spec. See [[owl#Import]].

## Conformance examples round trip

Every conformance example, exported as OWL, imported, placed into notes and exported again, gives byte-identical Turtle, and its import reports no losses.

## Declarations come back

An exported schema set reads back into the same declarations with no losses, and a class that is only a target does not become a type.

The set has inheritance, aliases, sections, every property kind, per-type datatypes, edge entries, a foreign class, an inverse and a symmetric edge type.

## Classes become types

Every class of a hand-written ontology is a type, named by its one plain label or else its local name, with `is` from named superclasses, its comment as description and a `uri` outside the base IRI.

## Properties from domains and restrictions

Datatype properties belong to the types of their union domain and to the types that restrict them, with kinds from ranges and per-type datatypes, single from functional and cardinality 1, and a missing range or unknown datatype reported.

## Edge types from object properties

Object properties with domain and range become edge types; `owl:inverseOf` in either direction gives an inverse with its description, a symmetric property is its own inverse, and annotation properties with `tgs:edgeType` become edge properties.

## Edges of a type from restrictions

Edge restrictions on an open class become its edges, required from `owl:someValuesFrom`, single from functional, and edge types whose domain names the class stay allowed; `owl-open-edges` and `owl-some-values` are reported.

## Losses listed

Every construct outside the mapping is reported with a code, a subject and a message, sorted, and the rest is imported.

The cases are imports, disjointness, equivalent classes, qualified cardinalities, complements, unknown annotations, other property characteristics, unplaced properties, individuals, general class axioms, role and name conflicts and several comments.

## Notes placed like a SHACL import

An exported ontology's declarations go to the notes named by `tgs:note`, and only the prefixes their identifiers use are declared.

## Import from the CLI as OWL

`tg ontology import --format owl` recreates exported schema notes with their bodies, imports a hand-written ontology into `Types/Ontology.md` with `--layout single`, prints the loss report or returns it as `losses`, and rejects an unknown format.
