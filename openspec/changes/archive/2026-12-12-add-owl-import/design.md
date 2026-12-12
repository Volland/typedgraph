## Context

`exportOwl` in `packages/core/src/owl/export.ts` writes a schema set as one OWL 2 DL ontology (TGS section 14). `importShacl` and `planImport` in `packages/core/src/shacl/` read SHACL shapes back into declarations and place them into schema notes. This change adds the OWL counterpart of `importShacl` and reuses `planImport`. See proposal.md for motivation and the specs for the required behavior.

## Goals / Non-Goals

**Goals:**
- Every ontology the export writes reads back into the schema it came from, except what the export reports as lost, and exporting the result gives the same bytes.
- Ontologies written in other tools import too, with the global axioms they use read where TGS has a counterpart.
- Every construct the import does not map is named in a loss report.

**Non-Goals:**
- RDF/XML, OWL/XML, Manchester or functional syntax. Turtle only, so `n3` stays the only parser.
- Following `owl:imports`, or reading individuals as notes.
- Running a reasoner: nothing is inferred, only stated axioms are read.

## Constraints

- **Open-world semantics** of OWL: an axiom licenses inferences, a TGS constraint is checked. The import maps an axiom only where both say the same thing about valid notes.
- **One edge allow-list per type** (TGS section 5.3): a type that declares `edges` allows no others.

## Decisions

**1. An exported ontology is recognized by `tgs:note`.** The exporter writes `tgs:note` on every declared type and edge type and on nothing else, so a class without it is a target or endpoint (`Team` in `to: Team`) and an object property without it is an edge named in `edges` only. In an ontology without any `tgs:note`, every class is a type, and an object property is an edge type when it has a domain, range, comment, edge property or is symmetric. Alternative: `owl:versionInfo "TGS …"`. Rejected because users replace the version info and it says nothing about individual terms.

**2. The export marks what the import cannot otherwise tell apart.** A link property and an edge are both `owl:ObjectProperty`; `tgs:kind "link"` tells them apart, like `tgs:kind "list"` does for text. An edge entry that constrains nothing had no axiom at all and vanished; `owl:allValuesFrom owl:Thing` holds for every class, so it adds no meaning and stays in OWL 2 DL, but names the entry and gives its description an axiom. A property with different datatypes on different types lost its kinds; an `owl:allValuesFrom` datatype restriction on each type keeps them and is what OWL says anyway. Alternative: a `tgs:edges` annotation listing entry names. Rejected because an annotation carries no meaning for reasoners where a restriction does.

**3. Edge restrictions on an open class become an allow-list.** TGS cannot constrain some edges of a type and leave the others open. The SHACL import already turns any edge property shape into `edges`. The OWL import does the same, adds every edge type whose domain names the type so that those stay allowed, and reports `owl-open-edges`. Alternative: drop the restrictions. Rejected because required and single edges are the most useful part of a hand-written class.

**4. Property descriptions go to every owner.** OWL merges a property declared by several types into one term with one comment per distinct description. The import gives a single comment to every type that declares the property and keeps the first of several, reported. The export cannot attach a description to one type without an axiom to annotate, and most properties have none.

**5. Names from plain labels.** The export writes the TGS name as a plain `rdfs:label`, so one plain label is the name. Hand-written ontologies label terms for people, usually with a language tag (`"has part"@en`), so a tagged label is ignored and the local name is used.
