---
type: Scenario
lat:
  require-code-mention: true
---
# Built-in Ontology Tests

Test specifications for `ontologies/builtin/`, the schema note for tg's own node types, described in [[graph-model#Built-in ontology]]. They are in `packages/core/test/builtin-ontology.test.ts`.

## Declares the built-in types

The note reads without diagnostics, passes the TGS JSON Schema, declares exactly the types in `BUILTIN_TYPES` and the edge types `contains` and `references`, and exports a SHACL shape for each type.

`Section` and `Element` set no style, so a typed section keeps the style of its own type.

## Describes the nodes tg makes

The sections, elements, code files and symbols tg builds from a small lattice and an annotated source file validate against the note, and every property tg sets on them is declared.

The graph's own `path` and `title` and an element's attributes are left out of that comparison.

## Hand-typed notes are checked

A note typed `Section` by hand, without the properties tg always sets, is reported missing `section`, `file`, `depth`, `startLine` and `endLine`.

## Composes with every ontology

The note composes with every gallery ontology with no diagnostic, and it is neither a gallery ontology nor required by one: `requires.json` does not name it and the packaging script skips it.
