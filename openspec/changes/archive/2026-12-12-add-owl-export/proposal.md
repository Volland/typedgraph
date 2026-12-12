## Why

Schemas can already be exchanged with RDF tools as SHACL. SHACL says what a valid note looks like, but reasoners, ontology editors (Protégé, WebVOWL) and knowledge-graph tooling expect an OWL ontology that says what the types and relations mean, so they can load it, link it to other vocabularies and draw inferences from it. Today a user has to write that ontology by hand next to the schema notes, and the two drift apart.

## What Changes

- New `exportOwl(set, opts)` in core, a pure, host-free mapping from a schema set to one OWL 2 DL ontology in Turtle plus a loss report. It is a separate entry point (`@typedgraph/core/src/owl.ts`), like SHACL.
- `tg schema export <out.ttl> --format owl [--base iri] [--ontology-iri iri] [--ontology-version-iri iri]` in the CLI, naming the ontology after the base IRI without its trailing `#` or `:` unless `--ontology-iri` is given, writing an optional `owl:versionIRI`, and printing the loss report (in `--json` as `losses`).
- An "Export schemas as OWL" command in the Obsidian plugin, showing the loss report in a dialog.
- Supertypes (`is`) map to `rdfs:subClassOf`, abstract types to `tgs:abstract`, named inverse edges to `owl:inverseOf` and symmetric edge types to `owl:SymmetricProperty`.
- The TGS 0.8 draft gains a normative OWL mapping section, an OWL exporter conformance level, the annotation term `tgs:edgeType`, and expected `ontology.ttl` files for conformance examples 05, 09, 10 and 12. It adds no key and changes no rule. 0.7 stays the latest published version.
- The Turtle writer that the SHACL export used internally moves to `packages/core/src/rdf/turtle.ts` so both exporters share it. SHACL output is unchanged.
- Export only: this change adds no OWL import. Open-world axioms do not map back to validation rules without guessing, so the import, with its own loss report and the export changes it needs for a round trip, is the follow-up change add-owl-import.

## Capabilities

### New Capabilities

- `owl-export`: exporting schema notes as an OWL 2 ontology, with a loss report.

### Modified Capabilities

- `tgs-spec`: the TGS 0.8 draft adds the OWL mapping, an OWL exporter conformance level and the built-in prefix `owl`.
- `schema-notes`: `owl` joins the built-in prefixes, so `uri: owl:Thing` needs no `prefixes:` entry.
- `shacl-interop`: the SHACL export declares only the prefixes its terms use, as the OWL export does.

## Impact

- Code: `packages/core/src/owl/`, `packages/core/src/owl.ts`, `packages/core/src/rdf/turtle.ts`, `packages/core/src/shacl/export.ts`, `packages/core/src/schema/schema.ts` (`TGS_VERSION`, `BUILTIN_PREFIXES`), `packages/cli/src/commands/schema.mts`, `packages/plugin/src/schema-commands.ts`.
- Spec: `spec/tgs/SPEC.md`, `tgs.schema.json`, `namespace.json`, `examples/05-shacl/ontology.ttl`, `examples/09-type-inheritance/ontology.ttl`, `examples/10-inverse-edges/ontology.ttl`, `examples/12-owl/`.
- Docs: [[lat.md/owl#Export]] and its decisions, [[lat.md/rdf#Shared identifiers and annotations]], [[lat.md/rdf#Typed Graph Schema]], [[lat.md/rdf#Commands]], [[lat.md/cli]], the test specs [[lat.md/tests/owl-export]] and [[lat.md/tests/tgs-spec]], `packages/cli/README.md`, `site/docs.html`, `CHANGELOG.md`.
- Requirements: adds [[openspec:owl-export#Export schemas as OWL]], [[openspec:owl-export#Class mapping]], [[openspec:owl-export#Property mapping]], [[openspec:owl-export#Edge type mapping]], [[openspec:owl-export#Edges of a type as restrictions]], [[openspec:owl-export#Edge properties as annotation properties]], [[openspec:owl-export#Inheritance and inverse edges]], [[openspec:owl-export#OWL 2 DL output]], [[openspec:owl-export#Loss report]] and [[openspec:tgs-spec#TGS 0.8 draft]]; modifies [[openspec:schema-notes#Identifiers]] and [[openspec:shacl-interop#Export schemas as SHACL]].
- The VS Code extension has no schema commands and gets none in this change.
