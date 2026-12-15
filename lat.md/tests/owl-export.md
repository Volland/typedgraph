---
type: Scenario
lat:
  require-code-mention: true
---
# OWL Export Tests

Test specifications for exporting schema notes as an OWL 2 ontology, covering every scenario in the owl-export spec. See [[owl#Export]].

## Export writes an OWL ontology

Export writes one `owl:Ontology` with its label and TGS version that parses as Turtle, gives the same bytes on a second run, and gives a header only with no losses for an empty vault.

## Ontology IRI from the base IRI

The ontology is named by the base IRI without a trailing `#` or `:` (`urn:tgs:` gives `urn:tgs`), a base ending in `/` is kept, and the `ontologyIri` option replaces the derived IRI, also as the `rdfs:isDefinedBy` of classes in the base IRI.

## Ontology version IRI

A given version IRI is written as the ontology's `owl:versionIRI` and is not declared as a term; without one the ontology has no `owl:versionIRI`.

## Only used prefixes in the ontology

The ontology's header declares the base prefix and only the prefixes its terms use: a vault prefix no `uri` uses and built-in prefixes such as `sh` and `foaf` are left out, and a loss message alone does not count as a use.

## Ontology IRIs in the plugin

The plugin offers "OWL ontology IRI" and "OWL ontology version IRI" settings, empty by default, trimmed when set; the OWL export command passes them on when they are not empty.

## Types become classes

Declared types and types named only as targets are `owl:Class`es with label and comment, foreign classes have no `rdfs:isDefinedBy`, and no disjointness is written.

## Properties are global with local restrictions

A property declared on two types is one property with a union domain, and `required`, single values and `values` are restrictions on the declaring class.

When its kinds differ it has no range but a datatype restriction on each type. A link property has `tgs:kind "link"`.

## Edge types become object properties

An edge type is an object property with domain from `from`, a union range from `to`, its comment and its visualization.

## Edges of a type become restrictions

Targets, required edges with and without targets, single edges and the allow-list of a type become the matching restrictions and `tgs:edgesClosed` on its class, and an entry that constrains nothing becomes `owl:allValuesFrom owl:Thing`.

## Edge descriptions annotate their axiom

The description of an edge entry annotates the `rdfs:subClassOf` axiom of its first restriction through `owl:Axiom`, the `owl:Thing` restriction of an unconstrained entry included, so no description is lost.

## Edge properties become annotation properties

Edge properties are annotation properties with their datatype as range and `tgs:edgeType` naming the edge type.

## Loss report lists what OWL cannot say

Closed edges, defaults, constrained edge properties and foreign terms are reported, sorted by code and subject, each with a message; a property with two kinds is not a loss.

## A term has one role

A name used as a frontmatter property and as an edge property is declared once, as a datatype property, with a conflict loss, and link values are reported.

## Supertypes become subclasses

A type with `is` is `rdfs:subClassOf` its supertype and carries restrictions only for its own declarations; an abstract type gets `tgs:abstract true` and an `owl-abstract` loss, and each alias is a `tgs:alias` literal on the class.

## Inverse and symmetric edge types

A named inverse is its own object property with `owl:inverseOf` the edge type, and an edge type that is its own inverse is an `owl:SymmetricProperty` without `owl:inverseOf`.

## Every term is declared once

For every conformance example, each IRI has one declaration, every predicate outside the reserved vocabularies is a declared annotation property, and restrictions and domains point at declared properties and classes.

## Same IRIs as the SHACL export

For every conformance example, the classes and property paths of the SHACL export are declared in the OWL export.

## Export from the CLI as OWL

`tg ontology export --format owl` writes the ontology, named by `--ontology-iri` or after `--base`, and prints the loss report or returns it as `losses`.

The ontology is labelled with the schema folder. `--ontology-version-iri` sets `owl:versionIRI`. Unknown formats are rejected, and a SHACL export ignores both ontology options.

