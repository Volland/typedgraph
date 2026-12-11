## 1. Specification

- [x] 1.1 TGS 0.8 draft: section 14 OWL mapping, OWL exporter conformance level, renumbered sections 15 to 17; `tgs:edgeType` in `namespace.json`
- [x] 1.2 Conformance example `12-owl` and `ontology.ttl` for examples 05, 09, 10 and 12; section 14 maps inheritance (`rdfs:subClassOf`, `tgs:abstract`) and inverse edges (`owl:inverseOf`, `owl:SymmetricProperty`)
- [x] 1.3 `owl` becomes a built-in prefix (section 7)
- [x] 1.4 SHACL and OWL exports declare only the prefixes their terms use (`termWriter` in `rdf/turtle.ts`); the expected `shapes.ttl` and `ontology.ttl` of the examples lose their unused prefixes

## 2. Implementation

- [x] 2.1 Move the Turtle writer to `packages/core/src/rdf/turtle.ts`, shared by both exporters
- [x] 2.2 `exportOwl` in `packages/core/src/owl/export.ts` with the loss report, entry point `packages/core/src/owl.ts`; annotate it `@tg: implements::` every owl-export requirement
- [x] 2.3 `tg schema export --format owl` with an optional `--ontology-iri` (derived from `--base` when left out) and an optional `--ontology-version-iri`, both ignored for SHACL, and the loss report; annotate it with the Export and Loss report requirements
- [x] 2.4 Plugin command "Export schemas as OWL" with a loss report dialog, and the settings "OWL ontology IRI" and "OWL ontology version IRI"

## 3. Tests

- [x] 3.1 Core tests for every owl-export scenario, each annotated `@tg: verifies::` its scenario
- [x] 3.2 CLI test for the OWL export and its loss report
- [x] 3.3 Conformance test compares `ontology.ttl` byte for byte; spec test for the OWL mapping in the 0.8 draft, absent from the 0.7 archive

## 4. Docs

- [x] 4.1 lat.md: split `shacl.md` into `rdf.md` (TGS spec, shared identifiers and annotations, commands), `shacl.md` and `owl.md`; `owl.md` holds the OWL export with the design's decisions as typed sections and lists `owl-export` in its `openspec:` frontmatter; the OWL 2 DL and open-world constraints, `tests/owl-export`, `cli`
- [x] 4.2 CLI README, site docs and CHANGELOG
- [x] 4.3 Run `tg check`, `tg ontology check` and `tg trace owl-export --gaps` and close every gap
