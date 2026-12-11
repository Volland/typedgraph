---
type: Decision
openspec: [owl-export]
---
# OWL

Export of schema notes as one OWL 2 ontology, for reasoners and ontology editors. It is export only: OWL says what the types and relations mean, while [[shacl]] says what a valid note looks like and round-trips.

The shared identifiers, annotations and commands are in [[rdf]]; the OWL 2 rules the export must respect are in [[owl-constraints]].

## Export

`exportOwl` writes a schema set as one OWL 2 DL ontology in Turtle with a loss report, implemented by [[packages/core/src/owl/export.ts#exportOwl]] and specified in TGS section 14. It names the same terms as the [[shacl]] export.

The ontology itself is named by the base IRI without a trailing `#` or `:` ([[packages/core/src/owl/export.ts#ontologyIriOf]]), so `urn:tgs:` gives `urn:tgs`, unless the caller names another. A version IRI, when given, becomes `owl:versionIRI`. The header declares only the prefixes the ontology's terms use, through [[packages/core/src/rdf/turtle.ts#termWriter]]; IRIs named only in loss messages do not count.

Types become `owl:Class`es and frontmatter properties become one global datatype or object property each, with a union domain. Edge types become object properties with domain and range, and edge properties become annotation properties tied to their edge with `tgs:edgeType`. A supertype (`is`) becomes `rdfs:subClassOf`, with restrictions written for a type's own declarations only; `abstract` becomes `tgs:abstract`, and each alias a `tgs:alias` literal, as in SHACL. A named inverse becomes an object property with `owl:inverseOf`, at the IRI the SHACL export gives it, and a self-inverse edge type becomes `owl:SymmetricProperty`. The `tgs:` annotations of [[rdf#Shared identifiers and annotations]] are declared `owl:AnnotationProperty` and kept. `exportOwl` returns `{turtle, losses}`: every construct OWL cannot express is a loss with a stable code (`owl-abstract`, `owl-closed-edges`, `owl-default`, `owl-edge-description`, `owl-edge-property-constraint`, `owl-foreign-term`, `owl-link-values`, `owl-property-conflict`, `owl-range-conflict`), which the CLI prints and the plugin shows in a dialog. The OWL module is its own entry point, `@typedgraph/core/src/owl.ts`. Tests are in [[tests/owl-export]].

## Restrictions, not global axioms

`required`, single values, `values` and the targets of a type's edges become `rdfs:subClassOf` restrictions on the declaring class, not `owl:FunctionalProperty` or a global `rdfs:range`.

A TGS constraint belongs to one type, and a property that is single-valued on `Person` may be a list on `Project`, so a global axiom would claim more than the schema does. A required edge with targets becomes `owl:someValuesFrom`, with any target `owl:minCardinality 1`.

- motivated_by:: [[owl-constraints#Open-world semantics]] {weight: primary}

## Edge properties as annotation properties

Edge properties are declared `owl:AnnotationProperty`, with `rdfs:range` their datatype and `tgs:edgeType` naming each edge type that declares them.

OWL has no properties on a property assertion. The reification shape the SHACL export uses would need `rdf:Statement`, `rdf:subject` and `rdf:object`, which are reserved in OWL 2 DL. Annotation properties are how OWL 2 annotates an assertion through `owl:Axiom`. `required` and `values` on an edge property are reported as losses.

- motivated_by:: [[owl-constraints#OWL 2 DL]] {weight: primary}

<option id="owl-reification" outcome="rejected">

Datatype properties with domain `rdf:Statement`, as in the SHACL edge shapes. This leaves OWL 2 DL.

</option>

<option id="owl-reifiers" outcome="rejected">

RDF 1.2 reifiers. They have no OWL semantics yet.

</option>

## Allow-list as an annotation

A type that declares `edges` keeps `tgs:edgesClosed true` on its class, as in SHACL, and the export reports `owl-closed-edges`.

Writing `owl:maxCardinality 0` for every other edge type would make the whole ontology inconsistent on one stray edge, and edges that no schema declares would still be allowed.

- motivated_by:: [[owl-constraints#Open-world semantics]] {weight: primary}

## One role per term

When an IRI is used in two roles, such as `since` as a frontmatter property and as an edge property, the export keeps one role in the order class, object property, datatype property, annotation property.

It writes no axioms for the dropped role and reports `owl-property-conflict`. Punning an object property and a datatype property is not allowed in OWL 2 DL.

- motivated_by:: [[owl-constraints#OWL 2 DL]] {weight: primary}

## No disjointness

Classes are never declared disjoint, because a note can carry several types and disjoint classes would make such a note inconsistent.

- motivated_by:: [[owl-constraints#Open-world semantics]]

## Foreign terms described, not defined

A type or property whose `uri` is outside the base IRI, such as `schema:Person`, is exported with its axioms but without `rdfs:isDefinedBy`, and reported as `owl-foreign-term`.

The vault means that term, so its axioms belong in the ontology, but the ontology does not define another vocabulary's term, and users should notice that they make statements about one.

- motivated_by:: [[owl#Restrictions, not global axioms]]
