## 1. Specification

- [x] 1.1 TGS 0.8 draft: sections 14.8 Import and 14.9 Round trip, an OWL importer conformance level, `tgs:kind "link"`, the `owl:Thing` restriction for an unconstrained edge entry, per-type datatype restrictions, and no `owl-edge-description` or `owl-range-conflict`; `namespace.json` documents `link`
- [x] 1.2 Regenerate `ontology.ttl` of examples 09 and 12

## 2. Implementation

- [x] 2.1 `importOwl` in `packages/core/src/owl/import.ts` with the loss report, exported from `packages/core/src/owl.ts`; annotate it `@tg: implements::` every owl-import requirement
- [x] 2.2 Export changes in `packages/core/src/owl/export.ts`
- [x] 2.3 `planImport` accepts any import with types, edge types and prefixes
- [x] 2.4 `tg schema import --format owl`, with `--into` defaulting to `Ontology` and the loss report
- [x] 2.5 Plugin command "Import OWL ontology" with the import report dialog

## 3. Tests

- [x] 3.1 Core tests for every owl-import scenario, each annotated `@tg: verifies::` its scenario; every conformance example round-trips byte for byte
- [x] 3.2 Updated owl-export tests for the changed mapping
- [x] 3.3 CLI test for the OWL import and its loss report
- [x] 3.4 Spec test for the OWL import section and conformance level

## 4. Docs

- [x] 4.1 lat.md: `owl.md` gains the Import section and its decisions, the export changes, `owl-import` in its `openspec:` frontmatter; `rdf.md` commands; `tests/owl-import`
- [x] 4.2 CLI README, site docs and CHANGELOG
- [x] 4.3 Run `tg check`, `lat check`, `tg ontology check` and `tg trace owl-import --gaps` and close every gap
