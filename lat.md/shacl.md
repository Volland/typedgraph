---
type: Decision
openspec: [shacl-interop]
---
# SHACL

Exchange of schemas with SHACL tools: export of schema notes as W3C SHACL shapes and import of SHACL shapes back into schema notes, losslessly for schemas written in TGS.

The schema format is described in [[graph-model#Schema notes]]; the shared identifiers, annotations, commands and the Typed Graph Schema specification are in [[rdf]], and the OWL export and import in [[owl]].

## Export

`exportShacl` writes every type and edge type as one deterministic Turtle document, implemented by [[packages/core/src/shacl/export.ts#exportShacl]].

The document declares the base prefix and only the prefixes its terms use ([[packages/core/src/rdf/turtle.ts#termWriter]]), so neither unused built-in prefixes nor a vault prefix that no `uri` uses appear in it.

Types become `sh:NodeShape`s targeting a class, properties become property shapes with datatype, `sh:minCount`, `sh:maxCount`, `sh:defaultValue` and `sh:in`, and per-type edges become property shapes with `sh:class` or `sh:or`. Edge types become reification shapes over `rdf:subject`, `rdf:predicate` and `rdf:object` so edge properties can be constrained with plain SHACL 1.0. Descriptions become `sh:description` on node, property and edge shapes. What SHACL cannot say (`tgs:note`, `tgs:template`, `tgs:visualization`, `tgs:edgesClosed`, `tgs:elements` and `tgs:sections` as JSON in declaration order, an edge type's inverse as a `tgs:inverseEdge` blank node with the inverse's `sh:path` IRI, `sh:name`, `sh:description` and `tgs:visualization` ([[graph-model#Inverse edges]]; a type rule for the inverse name uses that IRI too), one `tgs:alias` per type alias, and a few more) is kept as `tgs:` annotations that SHACL engines ignore; `sh:closed` is not used because it would close frontmatter properties too. Shapes are ordered by name and properties by `sh:order`, so unchanged schemas give byte-identical output. Declarations without `uri` are named by the base IRI, `urn:tgs:` by default.

## Supertypes as subclasses

A node shape lists only a type's own declarations. Each supertype becomes `<type class> rdfs:subClassOf <supertype class>`, and an abstract type gets `tgs:abstract true`.

- motivated_by:: [[graph-model#Type inheritance]] {weight: primary, since: "0.32.0"}

SHACL targets the instances of a subclass with the shapes of its superclasses, and `sh:class` matches instances of subclasses. So a SHACL engine checks inherited properties, and accepts subtypes where a supertype is named, the way TGS does. The import reads `rdfs:subClassOf` on a shape's target class back into `is`, and `tgs:abstract` into `abstract`.

<option id="flatten" outcome="rejected">

Export each type with every property it inherits and no subclass statement. SHACL would validate the same data, but `sh:class LegalEntity` would no longer match a `Person`. The import also could not tell inherited properties from the type's own, so a round trip would lose `is`.

</option>

## Import

`importShacl` reads shapes into TGS declarations and a drop report; `planImport` places them into schema notes, both in [[packages/core/src/shacl/import.ts#importShacl]] and [[packages/core/src/shacl/write.ts#planImport]]. `planImport` places the declarations of an [[owl#Import]] the same way.

A node shape with a target class is a type; a property shape with a datatype or `sh:nodeKind sh:IRI` is a property; one with `sh:class`, `sh:node` or an `sh:or` of classes is an edge; a shape constraining `rdf:predicate` with `sh:hasValue` is an edge type. IRIs that differ from the base IRI plus the name are written as `uri`, as a CURIE when a prefix matches. Terms in the former `tgs:` namespace `https://volland.github.io/obsigraph/ns/tgs#` (TGS 0.1 to 0.5) are read as terms of `https://typedgraph.org/ns/tgs#`, and a former `tgs` prefix is not kept as a vault prefix, so earlier exports import unchanged. Everything outside that subset (`sh:closed`, `sh:pattern`, property paths, unknown datatypes, ...) is listed in the drop report and the rest of the shape is still imported. Notes are written one per type, grouped by `tgs:note`, or all in one; only the `schema`, `schemas`, `edgeTypes` and `prefixes` keys of an existing note are replaced, bodies and other frontmatter stay as written, and a note that also declares types missing from the import is left alone without `--force`. Nothing is ever deleted. Only a newly created note named after its type receives that type's `tgs:templateBody`, so the import warns for every template body it does not write, naming the type and suggesting `--layout per-type`: a note holding several types keeps no per-type body, and an existing note keeps its own body unless it already matches.
