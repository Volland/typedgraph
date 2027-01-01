---
type: Decision
openspec: [tgs-spec]
---
# RDF Interop

How Typed Graph schemas reach the RDF world: the open Typed Graph Schema specification, the identifiers and annotations that [[shacl]] and [[owl]] share, and the `tg ontology export` and `tg ontology import` commands that run both.

The schema format itself is described in [[graph-model#Schema notes]].

## Typed Graph Schema

TGS 0.7 is the current schema-note YAML format, published as an open specification so other tools can read and write the same ontologies without this project's code.

Sources live in `spec/tgs/`: `SPEC.md`, a JSON Schema `tgs.schema.json` for the frontmatter keys, `namespace.json` (the `tgs:` annotation terms) and `examples/` conformance cases, each a `vault/` with an `expected.json` of declarations and diagnostics. `site/build-spec.mjs` renders them to `site/spec/tgs/v0.8/` and `site/ns/tgs/`, which GitHub Pages serves at `https://typedgraph.org/spec/tgs/v0.8/`, with `spec/tgs/` redirecting to the latest published version. While the current version is a draft (`DRAFT` in the build script; 0.8 now), its page carries a draft notice and the redirect stays on the newest archived version, 0.7. TGS 0.1 to 0.7 are archived unchanged in `spec/tgs/archive/` and still rendered to `site/spec/tgs/v0.1/` to `v0.7/`, 0.1 to 0.5 each with a notice that its published addresses under `volland.github.io/obsigraph` moved to typedgraph.org; TGS 0.3 defines a note as a Markdown or AsciiDoc file ([[asciidoc]]) and adds no schema key; TGS 0.4 adds `description`, `elements` and `sections` and a Document validator conformance level ([[elements]]), with example `07-document-elements`; TGS 0.5 fixes how elements are declared, nested, counted and shown, with example `08-element-scope`; TGS 0.6 moves the version addresses, the JSON Schema `$id` and the `tgs:` namespace to typedgraph.org and adds no key; TGS 0.7 adds `is` and `abstract` ([[graph-model#Type inheritance]]), with example `09-type-inheritance`, and `inverseEdge`, inverse and symmetric edge types with canonical edges and the `inverse-conflict` and `inverse-mismatch` diagnostics ([[graph-model#Inverse edges]]), with example `10-inverse-edges`; the TGS 0.8 draft adds type `aliases`, one namespace for type names and aliases and the `type-alias` diagnostic ([[graph-model#Schema notes#Type aliases]]), with example `11-type-aliases`, the `unknown-type` diagnostic, with example `11-unknown-type`, and the OWL mapping ([[owl#Export]]) with its import and round trip ([[owl#Import]]), OWL exporter and importer conformance levels and the term `tgs:edgeType`, with example `12-owl`; a note without a `tgs` version key is read as 0.1. Published versions never change; minor versions only add optional keys, and a reader reports keys it does not know. Tests run every example through the reader and the JSON Schema, see [[tests/tgs-spec]].

## Shared identifiers and annotations

Both exports name a type, property or edge type by its declared `uri`, else the base IRI plus its name (TGS section 7), so the SHACL and OWL exports of one vault describe the same terms.

A CURIE may use the built-in prefixes `rdf`, `rdfs`, `xsd`, `sh`, `owl` (since TGS 0.8), `schema`, `foaf` and `tgs` without declaring them, and both exports declare in their Turtle header only the prefixes their terms use, so the header stays short and an unused prefix of the vault is not exported.

What neither language can say is kept as annotations in the `tgs:` namespace, `https://typedgraph.org/ns/tgs#`, listed in `spec/tgs/namespace.json`: `tgs:note`, `tgs:template`, `tgs:visualization`, `tgs:abstract`, `tgs:alias` and more. SHACL engines ignore them, and the OWL export declares each one `owl:AnnotationProperty`, so reasoners do too. Both exporters write Turtle with one writer, `packages/core/src/rdf/turtle.ts`, which orders statements so that unchanged schemas give byte-identical output.

## Commands

`tg ontology export <out.ttl>` and `tg ontology import <file.ttl>` in `packages/cli/src/commands/schema.mts` and the plugin commands "Export schemas as SHACL", "Export schemas as OWL", "Import SHACL shapes" and "Import OWL ontology" run the above.

Since `schema` is an alias of `ontology` ([[cli#Code ontology#Ontology command#Schema is ontology]]), `tg schema export` and `tg schema import` run them too.

The CLI takes `--vault`, `--schema-folder` and `--base`; export takes `--format shacl|owl` (default `shacl`) and the optional `--ontology-iri`, which defaults to the base IRI without a trailing `#` or `:`, and `--ontology-version-iri`, which only OWL uses, and prints the OWL loss report (`losses` with `--json`); import takes `--format shacl|owl` (default `shacl`) and adds `--layout auto|per-type|single`, `--into` (default `Shapes`, or `Ontology` for OWL) and `--force`, prints the SHACL drop report or the OWL loss report (`dropped` or `losses` with `--json`) and exits 1 only when a note was left unchanged. Import refuses a file that has nothing in the chosen format with exit 2 ([[packages/core/src/rdf/formats.ts#schemaFormats]]) and names the other format when the file has that one, since each import skips what the other reads. It writes only notes directly in the schema folder, so `--into` takes a note name, with or without `.md`, and a path there or in a type's name is an error. An IRI option that is not an absolute IRI is an error, since the exported file could not be read again. With no schema notes export stops with exit 2 and writes nothing, as [[cli#Code ontology#Schema folder required]] says, with no option to carry on, since there is nothing to export; import creates the folder. The plugin reads the base IRI from the Schema base IRI setting, the OWL ontology IRI and version IRI from the settings of those names, and shows the report in a dialog. The SHACL and OWL modules are separate entry points (`@typedgraph/core/src/shacl.ts` and `@typedgraph/core/src/owl.ts`), so hosts that never use them do not load the Turtle parser, `n3`.
