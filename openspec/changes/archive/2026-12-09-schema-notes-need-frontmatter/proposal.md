## Why

`tg cypher`, `tg schema export` and `tg validate` counted any `*.md` note in the schema folder as a schema note, even one without frontmatter or with frontmatter that does not parse. A `Types/` holding only a README or a broken note therefore passed the missing-ontology check while declaring nothing.

## What Changes

- A schema note is a markdown note directly in the schema folder whose frontmatter parses as a YAML mapping. Without one, `tg cypher` and `tg schema export` stop with the "No ontology declared" message and `tg validate` reports `missing-ontology`, as for a missing folder.
- The message tells the two cases apart. A folder without markdown notes keeps "has no schema notes"; a folder whose markdown notes are no schema notes gets a message that counts them and names the first three with the reason (no, empty, invalid or non-mapping frontmatter), so a broken note is not mistaken for a missing folder.
- One test decides it everywhere: `isSchemaNote` in `packages/core/src/validate/validate.ts`, used by `validateVault` and by `missingOntology` in `packages/cli/src/schema-folder.mts`, which now reads the notes' frontmatter with `readSchemaNotes` (moved there from `commands/schema.mts`).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `tg-cli`: what counts as a schema note for [[openspec:tg-cli#Schema folder required]].
- `tg-validate`: the same for [[openspec:tg-validate#Missing ontology]].

## Impact

- `packages/core`: `isSchemaNote` (new, exported), `validateVault`.
- `packages/cli`: `schema-folder.mts`, `commands/schema.mts`.
- lat.md: [[cli#Code ontology#Schema folder required]] and the test specs for `tg validate` and `tg cypher`.
