---
type: Scenario
openspec: [schema-notes]
lat:
  require-code-mention: true
---
# Unknown Type Tests

Test specifications for the `unknown-type` warning (TGS 0.8), described in [[graph-model#Unknown type names]]. They are in `packages/core/test/unknown-type.test.ts`.

## Declarations name undeclared types

An undeclared name in an edge type's `from` or `to`, in a type's edge rule targets, or in an element's `type`, nested elements included, is reported once at the schema note, with where it was named.

## Unknown names are kept

The declaration keeps the unknown name beside the known ones: a `worksAt` rule naming `Company` and `Organisation` accepts a Company, and an `employs` edge type from only the unknown `Compnay` reports `wrong-source-type` for a Company source.

## Notes of undeclared types

A note typed `[Person, Robot]` gets `unknown-type` for `Robot` and is still checked against `Person`; a note typed only `Robot` gets `unknown-type` and nothing else.

## Supertypes are declared types

Abstract types and supertypes named by `is`, `from` and `to` count as declared, and their notes and subtypes raise nothing.

## Built-in types are declared

`Section`, `CodeFile`, `CodeSymbol` and `Element`, the labels tg gives the nodes it makes, count as declared in endpoints, edge rules, element types and note types without any schema.

## Edge types alone stay quiet

An ontology of edge types alone reports no `unknown-type`, neither for its endpoints nor for typed notes.

## A warning in tg validate

`unknown-type` is a warning with no line, for notes and schema notes alike, and `--schema-only` still reports the declaration findings.
