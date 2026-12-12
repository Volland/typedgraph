## MODIFIED Requirements

### Requirement: Schema folder required
Every command that builds the graph from the ontology or exports it (`tg cypher`, the MCP tool `tg_cypher`, and `tg schema export`) SHALL stop before any other work when its schema folder (the folder [[openspec:tg-cli#Schema folder]] resolves: `--schema-folder`, else `schemaFolder` in `.tg/config.json`, else `Types/`) gives no schema notes, because it is missing, is not a directory or holds no schema note: a markdown note directly inside it whose frontmatter parses as a YAML mapping. It SHALL print the "No ontology declared" message of `tg ontology` (`No ontology declared: Types/ has no schema notes. Run tg init to install one of the packaged ontologies, or add schema notes to Types/.`) to stderr, write nothing to stdout even with `--json`, and exit 2. When the folder holds markdown notes but none of them is a schema note, the message SHALL say so instead of that wording, count the notes and name the first three with the reason each is no schema note (no frontmatter, empty frontmatter, frontmatter that is not valid YAML or not a YAML mapping), for example `No ontology declared: Types/ has one markdown note, but it is not a schema note: README.md has no frontmatter. A schema note declares its types in YAML frontmatter: fix the notes meant as schema notes, or run tg init to install one of the packaged ontologies.` `tg cypher` SHALL also take `--ignore missing-ontology` to carry on without schema notes; `tg schema export` SHALL NOT, since without schema notes there is nothing to export. `tg ontology`, `tg ontology check` and `tg schema import` SHALL be exempt: the first two report an empty ontology themselves, and import creates the folder.

#### Scenario: Missing schema folder
- **WHEN** `tg cypher` or `tg schema export` runs where there is no `Types/` folder
- **THEN** stderr says `No ontology declared: Types/ has no schema notes` and names `tg init`, and the exit code is 2

#### Scenario: Schema folder without schema notes
- **WHEN** `Types/` exists but holds no `*.md` file directly inside it
- **THEN** the same message is printed and the exit code is 2

#### Scenario: Markdown notes that are no schema notes
- **WHEN** `Types/` holds only `broken.md`, whose frontmatter is not valid YAML, and `plain.md`, which has none
- **THEN** stderr says that `Types/` has 2 markdown notes but none of them is a schema note, names `broken.md` and `plain.md` with their reasons, and the exit code is 2

#### Scenario: Ignore a missing ontology
- **WHEN** `tg cypher --ignore missing-ontology` runs without schema notes
- **THEN** cypher runs the query on a graph without types; `tg schema export` rejects `--ignore` as an unknown option
