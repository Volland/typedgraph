---
type: Decision
openspec: [owl-export, owl-import]
---
# OWL

Export of schema notes as one OWL 2 ontology for reasoners and ontology editors, and import of an ontology back into schema notes. OWL says what the types and relations mean, while [[shacl]] says what a valid note looks like.

The shared identifiers, annotations and commands are in [[rdf]]; the OWL 2 rules the export must respect are in [[owl-constraints]].

## Export

`exportOwl` writes a schema set as one OWL 2 DL ontology in Turtle with a loss report, implemented by [[packages/core/src/owl/export.ts#exportOwl]] and specified in TGS section 14. It names the same terms as the [[shacl]] export.

The ontology itself is named by the base IRI without a trailing `#` or `:` ([[packages/core/src/owl/export.ts#ontologyIriOf]]), so `urn:tgs:` gives `urn:tgs`, unless the caller names another. A version IRI, when given, becomes `owl:versionIRI`. The header declares only the prefixes the ontology's terms use, through [[packages/core/src/rdf/turtle.ts#termWriter]]; IRIs named only in loss messages do not count.

Types become `owl:Class`es and frontmatter properties become one global datatype or object property each, with a union domain; a link property also gets `tgs:kind "link"`. Edge types become object properties with domain and range, and edge properties become annotation properties tied to their edge with `tgs:edgeType`. A supertype (`is`) becomes `rdfs:subClassOf`, with restrictions written for a type's own declarations only; `abstract` becomes `tgs:abstract`, and each alias a `tgs:alias` literal, as in SHACL. A named inverse becomes an object property with `owl:inverseOf`, at the IRI the SHACL export gives it, and a self-inverse edge type becomes `owl:SymmetricProperty`. The `tgs:` annotations of [[rdf#Shared identifiers and annotations]] are declared `owl:AnnotationProperty` and kept. `exportOwl` returns `{turtle, losses}`: every construct OWL cannot express is a loss with a stable code (`owl-abstract`, `owl-closed-edges`, `owl-default`, `owl-edge-property-constraint`, `owl-foreign-term`, `owl-link-values`, `owl-property-conflict`), which the CLI prints and the plugin shows in a dialog. The OWL module is its own entry point, `@typedgraph/core/src/owl.ts`. Tests are in [[tests/owl-export]].

## Restrictions, not global axioms

`required`, single values, `values` and the targets of a type's edges become `rdfs:subClassOf` restrictions on the declaring class, not `owl:FunctionalProperty` or a global `rdfs:range`.

A TGS constraint belongs to one type, and a property that is single-valued on `Person` may be a list on `Project`, so a global axiom would claim more than the schema does. A required edge with targets becomes `owl:someValuesFrom`, with any target `owl:minCardinality 1`. An entry that constrains nothing becomes `owl:allValuesFrom owl:Thing`, and a property with different datatypes on different types gets no range but an `owl:allValuesFrom` datatype restriction on each type, so that [[owl#Import]] reads both back.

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

## Import

`importOwl` reads an OWL 2 ontology in Turtle into the declarations `planImport` places into schema notes, with a loss report, implemented by [[packages/core/src/owl/import.ts#importOwl]] and specified in TGS section 14.8.

It reverses [[owl#Export]], so an exported ontology reads back into the schema it came from and exports again byte for byte (TGS 14.9), and it reads the global axioms of ontologies from other tools: `rdfs:domain` and `rdfs:range`, `owl:FunctionalProperty`, `owl:SymmetricProperty`, `owl:inverseOf` in either direction, `owl:cardinality 1` and `owl:someValuesFrom`. A term is named by its one plain `rdfs:label`, else its local name, and keeps a `uri` as in the [[shacl#Import]]. Everything else is a loss with a stable code (`owl-ambiguous-description`, `owl-invalid-annotation`, `owl-inverse-declaration`, `owl-name-conflict`, `owl-open-edges`, `owl-role-conflict`, `owl-some-values`, `owl-unknown-datatype`, `owl-unplaced-property`, `owl-unsupported`), and the rest is still imported. Only the prefixes an imported `uri` uses are kept. Turtle is the only syntax. Tests are in [[tests/owl-import]].

## Exported ontologies are recognized by their schema notes

In an ontology where any term has `tgs:note`, only classes with `tgs:note` or statements beyond their declaration, label and `rdfs:isDefinedBy` are types, and only object properties with `tgs:note` are edge types.

The exporter writes `tgs:note` on every declared type and edge type and on nothing else, so the other classes are targets and endpoints such as `Team` in `to: Team`, and the other object properties are edges named only in a type's `edges`. In any other ontology every class is a type, and an object property is an edge type when it has a domain, range, comment, edge property or is symmetric.

<option id="owl-version-info" outcome="rejected">

Recognize an export by `owl:versionInfo "TGS …"`. Users replace the version info, and it says nothing about each term.

</option>

## Markers where OWL cannot tell terms apart

The export writes `tgs:kind "link"` on link properties and link edge properties, and `owl:allValuesFrom owl:Thing` for an edge entry that constrains nothing, so the import can read them back.

A link property and an edge are both object properties, and an unconstrained entry had no axiom at all. The `owl:Thing` restriction holds for every class, so it adds no meaning for a reasoner and stays in OWL 2 DL, and it gives an entry's description an axiom to annotate.

- motivated_by:: [[owl-constraints#OWL 2 DL]]

<option id="owl-edges-annotation" outcome="rejected">

A `tgs:edges` annotation that lists a type's entries. An annotation means nothing to a reasoner, where a restriction does.

</option>

## Edge restrictions close the edges of a type

A class with edge restrictions but no `tgs:edgesClosed` still declares `edges`, listing also every edge type whose domain names it, and the import reports `owl-open-edges`.

TGS cannot constrain some edges of a type and leave the others open (TGS 5.3), and the [[shacl#Import]] turns edge property shapes into `edges` the same way. Dropping the restrictions would lose the required and single edges that make a hand-written class useful.

- motivated_by:: [[owl-constraints#Open-world semantics]]

## Property descriptions go to every owner

OWL merges a property that several types declare into one term, so the import gives its one comment to every type that declares it, and keeps the first of several comments with an `owl-ambiguous-description` loss.

A description written on one type therefore reaches the others on a round trip, which TGS section 14.9 allows. Annotating a per-type axiom would need a restriction that most properties do not have.
