## Why

`tg ontology` and `tg ontology check` were the last commands that read the ontology and still exited 0 without one, so the agent tool `tg_ontology` and a CI step running `tg ontology check` passed in a project whose schema folder is missing, misspelled or holds no readable schema note. `tg ontology check` also had no way to select findings, unlike `tg validate`.

## What Changes

- **BREAKING** `tg ontology` prints the "No ontology declared" message to stderr and exits 2 without schema notes; the MCP tool `tg_ontology` reports it as an error. `--ignore missing-ontology` lists an empty ontology and exits 0.
- **BREAKING** `tg ontology check` reports a `missing-ontology` finding first and exits 1 without schema notes.
- `tg ontology check` takes `--only` and `--ignore` with comma-separated finding codes, as `tg validate` does. When `--only` hides `missing-ontology`, a warning on stderr says how to report or skip it.
- `--only`, `--ignore` and `--ignore missing-ontology` are defined once in `packages/cli/src/finding-flags.mts` and shared by `tg validate`, `tg ontology check`, `tg cypher` and `tg ontology`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `tg-cli`: `tg ontology` and `tg ontology check` fail without schema notes; `tg ontology check` selects findings by code.

## Impact

- `packages/cli`: `finding-flags.mts` (new), `commands/ontology.mts`, `commands/validate.mts`, `commands/graph.mts`.
- lat.md: [[cli#Code ontology#Schema folder required]] and [[tests/tg-ontology]].
- Requirements: modifies [[openspec:tg-cli#Ontology listing]], [[openspec:tg-cli#Ontology check]] and [[openspec:tg-cli#Schema folder required]].
