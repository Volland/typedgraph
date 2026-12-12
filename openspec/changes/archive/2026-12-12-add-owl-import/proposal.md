## Why

Schemas can be exported as an OWL 2 ontology, but an ontology cannot come back. Users who keep their types in Protégé or another ontology editor, or who start from a published vocabulary, have to retype it as schema notes, and an exported ontology that someone edited cannot be read back into the vault. The add-owl-export design ruled import out because open-world axioms do not map to validation rules without guessing. Most of the export does map back exactly, though, and for the rest an import can say what it guessed or skipped, the way the SHACL import reports what it drops.

## What Changes

- New `importOwl(turtle, opts)` in core, in the OWL entry point (`@typedgraph/core/src/owl.ts`). It reverses the export mapping and returns types, edge types and prefixes in the shape the SHACL import returns, plus a loss report with stable codes.
- It also reads the axioms that hand-written ontologies use: global `rdfs:domain` and `rdfs:range`, `owl:FunctionalProperty`, `owl:SymmetricProperty`, `owl:inverseOf` stated in either direction, `owl:cardinality 1` and `owl:someValuesFrom`. Everything else (`owl:equivalentClass`, disjointness, other property characteristics, qualified cardinalities, individuals, `owl:imports`, ...) is reported and skipped. Turtle only.
- `planImport` places the result into schema notes as for SHACL. It now accepts any import with types, edge types and prefixes.
- `tg schema import <file.ttl> --format owl` in the CLI (default stays `shacl`), printing the loss report (`losses` with `--json`); `--into` defaults to `Ontology` for OWL. The plugin gains "Import OWL ontology".
- The export changes so that export and import round-trip: a link property gets `tgs:kind "link"` (as does a link edge property), an edge entry that constrains nothing gets `owl:allValuesFrom owl:Thing`, and a property whose types give it different datatypes gets an `owl:allValuesFrom` datatype restriction on each type. The loss codes `owl-edge-description` and `owl-range-conflict` go away because nothing is lost there any more. Conformance examples 09 and 12 get regenerated `ontology.ttl` files.
- The TGS 0.8 draft gains sections 14.8 Import and 14.9 Round trip, an OWL importer conformance level, and the value `link` for `tgs:kind`.

## Capabilities

### New Capabilities

- `owl-import`: importing an OWL 2 ontology in Turtle into schema notes, with a loss report.

### Modified Capabilities

- `owl-export`: the property, edge and edge property mappings change so the import can read them back, and two loss codes are removed.
- `tgs-spec`: the TGS 0.8 draft adds the OWL import and round trip and an OWL importer conformance level.

## Impact

- Code: `packages/core/src/owl/import.ts`, `packages/core/src/owl/export.ts`, `packages/core/src/owl.ts`, `packages/core/src/shacl/import.ts` (exports `literalValue` and `parseJson`), `packages/core/src/shacl/write.ts`, `packages/cli/src/commands/schema.mts`, `packages/plugin/src/schema-commands.ts`.
- Spec: `spec/tgs/SPEC.md`, `namespace.json`, `examples/09-type-inheritance/ontology.ttl`, `examples/12-owl/ontology.ttl`.
- Docs: [[lat.md/owl#Import]] and its decisions, [[lat.md/owl#Export]], [[lat.md/rdf#Commands]], [[lat.md/rdf#Typed Graph Schema]], the test specs [[lat.md/tests/owl-import]] and [[lat.md/tests/owl-export]], `packages/cli/README.md`, `site/docs.html`, `CHANGELOG.md`.
- Requirements: adds [[openspec:owl-import#Import OWL into schema notes]], [[openspec:owl-import#Class and property mapping]], [[openspec:owl-import#Edge mapping]], [[openspec:owl-import#Round trip with the OWL export]] and [[openspec:owl-import#Import loss report]]; modifies [[openspec:owl-export#Property mapping]], [[openspec:owl-export#Edges of a type as restrictions]], [[openspec:owl-export#Edge properties as annotation properties]], [[openspec:owl-export#Loss report]], [[openspec:tgs-spec#TGS 0.8 draft]] and [[openspec:tgs-spec#Conformance levels]].
