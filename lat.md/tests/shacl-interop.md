---
type: Scenario
lat:
  require-code-mention: true
---
# SHACL Tests

Test specifications for exporting schema notes as SHACL and importing SHACL shapes, covering every scenario in the shacl-interop spec. See [[lat.md/shacl]].

## Export writes valid Turtle

Export produces one node shape per type that parses as Turtle, the same bytes on a second run, and only the base prefix for an empty vault.

## Only used prefixes

The shapes document declares the base prefix and only the prefixes its terms use, so a vault prefix that no `uri` uses and unused built-in prefixes such as `foaf` and `owl` are left out.

## Node type mapping

Types, kinds, cardinality, defaults, enums and declared URIs map to a target class and property shapes with the datatypes of the TGS mapping.

## Edge mapping

Per-type edges become property shapes with classes, `sh:or` for several targets, cardinality, and `tgs:edgesClosed` on the type.

## Edge type shapes

An edge type with endpoints and properties becomes a reification shape constraining predicate, subject, object and the edge's own properties.

## Annotations preserved

Note path, template link, template body and visualization are written as `tgs:` annotations.

## Import layouts

Import creates one note per type by default and a single note with `--layout single`.

## Single layout warns about templates

Importing into a single note reports each template body it cannot keep and names the per-type layout that does.

## Existing note warns about templates

Importing a template body for a type whose note already exists reports that the body was not kept, unless the note's body already matches it.

## Existing body kept

Importing into an existing schema note replaces only its schema keys and leaves other frontmatter and the body unchanged.

## Mixed note protected

A note that declares types missing from the import is left unchanged and reported, unless forced.

## External shapes imported

Foreign SHACL with schema.org IRIs, `sh:node` edges and reification shapes imports as types, edges and edge types with `uri` set.

## Unsupported constructs reported

Constructs outside the TGS subset are listed with their shape, and the rest of each shape is still imported.

## Round trip is lossless

Export, import into an empty vault and export again gives byte-identical Turtle, and re-importing it changes no note.

## Schema commands

`tg ontology export` and `tg ontology import` write and read files, report counts and the drop report, and use exit codes 0 and 2 for success and bad input.

With no schema notes export writes nothing and exits 2, also when `--ignore missing-ontology` is given, which export does not accept.

## Import format must match the file

An OWL export without `--format owl`, a SHACL export with it, and Turtle with neither exit 2, name the right format if there is one, and write no note, while a file with both is read in either format.

## Imports stay in the schema folder

`--into` with a path, and a type named `../../Org` in the file, exit 2 and write nothing, while `--into Org.md` writes `Types/Org.md`; the type with the odd name still imports with `--layout single`.

## IRI options are absolute IRIs

A `--base`, `--ontology-iri` or `--ontology-version-iri` with a space, an angle bracket or no scheme exits 2 and writes nothing, for export and import. A SHACL export still ignores the two ontology options.

## Aliases preserved

A type's aliases are exported as one `tgs:alias` literal each in declaration order, and import writes them back as `aliases`, so the round trip keeps them.
