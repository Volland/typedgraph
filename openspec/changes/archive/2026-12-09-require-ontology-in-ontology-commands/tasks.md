## 1. Shared flags

- [x] 1.1 `ONLY_FLAG`, `IGNORE_FLAG`, `IGNORE_MISSING_ONTOLOGY_FLAG` and `codeFilter` in `packages/cli/src/finding-flags.mts`, used by `tg validate`, `tg ontology check`, `tg cypher` and `tg ontology`

## 2. Commands

- [x] 2.1 `tg ontology` exits 2 with the message on stderr without schema notes, unless `--ignore missing-ontology`
- [x] 2.2 `tg ontology check` reports `missing-ontology` first, filters by `--only` and `--ignore`, and warns when `--only` alone hides `missing-ontology`

## 3. Tests

- [x] 3.1 `@tg: verifies::` for every new and changed scenario of the modified requirements

## 4. Docs

- [x] 4.1 lat.md [[cli#Code ontology#Schema folder required]] and [[tests/tg-ontology]]
- [x] 4.2 CHANGELOG entry
