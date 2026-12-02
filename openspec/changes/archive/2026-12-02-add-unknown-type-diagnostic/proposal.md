## Why

A misspelled type name goes unnoticed. `to: Compnay` in an edge type, `worksAt: Organisation` in a type's edges, `type: Duty` on an element or `type: Robot` on a note all read without a word: the endpoint then rejects every typed node with a confusing `wrong-target-type`, and the note silently gets no schema. `unknown-base-type` already catches the same mistake in `is`; nothing catches it anywhere else.

## What Changes

- New warning `unknown-type`, reported when the ontology declares at least one type and a type name that no schema declares appears in:
  - an edge type's `from` or `to`;
  - the targets of a type's `edges` entry;
  - an element's `type`, nested elements included;
  - a note's `type` (once per note and name).
- The unknown name is kept, not dropped, unlike `unknown-base-type`: an endpoint that names only unknown types still accepts no typed node, and a note keeps its label.
- A vault that declares only edge types (such as the shared core) reports nothing, so an ontology of edge types can name the types of another one.
- `tg validate` and the plugin report it through the schema diagnostics; `tg validate --schema-only` reports the declaration findings. `tg ontology check` reports both declaration findings and doc files typed with an undeclared type, with the closest declared name as a suggestion.
- The code ontology declares `CodeSymbol` and `CodeFile`, the labels tg's code layer gives code nodes, which the code, requirements and team ontologies name as endpoints.
- TGS 0.8 is started as a draft: 0.7 is archived unchanged in `spec/tgs/archive/v0.7/`, section 9 and the diagnostics table add `unknown-type`, and conformance example 11 shows it. Every 0.7 note is a valid 0.8 note.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `schema-notes`: the `unknown-type` diagnostic.
- `tg-cli`: `tg ontology check` reports unknown types.
- `tgs-spec`: TGS 0.8 draft.

## Impact

- `packages/core/src/schema/schema.ts` (`schemaSetFromNotes`, `validateSchemas`, `TGS_VERSION`), `packages/cli/src/commands/ontology.mts` (`checkOntology`).
- The code ontology in `Types/`, `packages/cli/templates/ontology/` and `ontologies/code/`.
- `spec/tgs/` (SPEC.md, JSON Schema `$id`, examples 01, 05, 09 and the new 11, `archive/v0.7/`), `site/build-spec.mjs`.
- Projects whose own `Types/` name a type they do not declare see new warnings; projects with an older bundled code ontology see them for `CodeSymbol` and `CodeFile` until they update it.
