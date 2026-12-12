## 1. Shared test

- [x] 1.1 `isSchemaNote(note, folder)` in core, exported, used by `validateVault`
- [x] 1.2 `missingOntology` reads the notes with `readSchemaNotes` (through `parseNote` of node-vault) and uses `isSchemaNote`
- [x] 1.3 `noOntologyMessage(folder, notes)` names the markdown notes that are no schema notes

## 2. Tests

- [x] 2.1 `tg validate`, `tg cypher` and `tg schema export` treat a `Types/` with only unreadable notes as no ontology; core tests for `isSchemaNote`

## 3. Docs

- [x] 3.1 lat.md [[cli#Code ontology#Schema folder required]] and test specs
- [x] 3.2 CHANGELOG entry
