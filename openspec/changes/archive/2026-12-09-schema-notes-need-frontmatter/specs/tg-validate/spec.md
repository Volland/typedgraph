## MODIFIED Requirements

### Requirement: Missing ontology
With no schema notes, because the schema folder (`Types/` of the vault, or `--schema-folder`) is missing, is not a directory or holds no schema note (a markdown note directly inside it whose frontmatter parses as a YAML mapping), `tg validate` SHALL report one finding with code `missing-ontology`, severity error, the folder as its path and no line, and the "No ontology declared" message of `tg ontology` (`No ontology declared: Types/ has no schema notes. Run tg init to install one of the packaged ontologies, or add schema notes to Types/.`, or, when the folder holds markdown notes that are no schema notes, the message that names them, as [[openspec:tg-cli#Schema folder required]] describes). It SHALL be reported with `--schema-only` too, and `--only` and `--ignore` SHALL select it like any other code, so `--ignore missing-ontology` validates a vault without schemas.

#### Scenario: Vault without schemas
- **WHEN** a vault has no schema notes
- **THEN** the first finding is `missing-ontology` with path `Types`, only edge syntax and embed findings follow, and the exit code is 1; with `--ignore missing-ontology` the exit code is 0

#### Scenario: Schema folder without schema notes
- **WHEN** `Types/` holds no `*.md` note directly inside it, or only notes without readable frontmatter, or `--schema-folder` names a folder that does not exist
- **THEN** the `missing-ontology` finding names that folder, the text summary counts one error, and `--schema-only` exits 1 as well
