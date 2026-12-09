## MODIFIED Requirements

### Requirement: Ontology listing
`tg ontology [--schema-folder Types] [--ignore missing-ontology] [--json]` SHALL list the types and edge types declared by the schema notes directly in the schema folder of the project root (`Types/` by default): for each type its properties with kind, allowed values, default and whether required, its allowed edges with target types, and the declaring note; for each edge type its source and target types, properties and declaring note. With no schema notes, because the folder is missing or no markdown note directly inside it has frontmatter that parses as a YAML mapping, it SHALL print the "No ontology declared" message of [[openspec:tg-cli#Schema folder required]] to stderr, write nothing to stdout even with `--json`, and exit 2. With `--ignore missing-ontology`, or when the schema notes declare nothing, it SHALL say that no types or edge types are declared and exit 0. The same listing SHALL be available to MCP clients as the `tg_ontology` tool, which reports a missing ontology as an error.

#### Scenario: Code ontology listed
- **WHEN** `tg ontology --json` runs in a project set up by `tg init`
- **THEN** it lists six types including `Decision` with property `status` and eleven edge types including `motivated_by` from `Decision` to `Constraint`, `Concept` and `Decision`

#### Scenario: No ontology
- **WHEN** `tg ontology` runs in a project without a `Types/` folder, or whose only note in `Types/` has frontmatter that is not valid YAML
- **THEN** stderr says that no ontology is declared and names `tg init`, stdout is empty, and the exit code is 2

#### Scenario: Listing without an ontology on purpose
- **WHEN** `tg ontology --ignore missing-ontology` runs without schema notes
- **THEN** it says that no types or edge types are declared in `Types/` and exits 0

### Requirement: Ontology check
`tg ontology check [--schema-folder Types] [--only code[,...]] [--ignore code[,...]] [--json]` SHALL report every typed edge in docs and in code annotations whose type the ontology does not declare, with the closest declared name as a suggestion; every edge whose source or target carries types and none of them is allowed by the edge type's `from` or `to`; every edge property the edge type does not declare or whose value is outside its allowed values; every `unknown-type` in the schema notes; and every doc file typed with a type the ontology does not declare, once per file and type, with the closest declared name as a suggestion. `references`, `contains` and edges written by `@lat:` comments SHALL NOT be reported. With no schema notes, as [[openspec:tg-cli#Ontology listing]] defines them, it SHALL report a `missing-ontology` finding first, on the schema folder with no line, with the "No ontology declared" message. Every finding SHALL carry its code (`kind` in `--json`), and `--only` and `--ignore` SHALL select findings by comma-separated codes as they do in `tg validate`. When `--only` hides the `missing-ontology` finding and `--ignore` does not name it, the check SHALL print a warning to stderr that says no ontology is declared and how to report the finding (`--only` with `missing-ontology` added) or skip it (`--ignore missing-ontology`). It SHALL exit 0 when it reports no finding and 1 when it reports one.

#### Scenario: Unknown edge name
- **WHEN** a doc section contains `- motivatedBy:: [[constraints#GDPR]]`
- **THEN** `tg ontology check` reports `motivatedBy` as undeclared, suggests `motivated_by`, and exits 1

#### Scenario: Wrong endpoint type
- **WHEN** a section of a file typed `Concept` contains `- supersedes:: [[decisions#Old cache]]`
- **THEN** the check reports that `supersedes` does not allow a `Concept` source

#### Scenario: Clean ontology use
- **WHEN** every typed edge uses a declared type with allowed endpoints and properties
- **THEN** the check prints that the edges agree with the ontology and exits 0

#### Scenario: Unknown type
- **WHEN** a doc file is typed `Constriant` and the ontology declares `Constraint`, or an edge type's `to` names the undeclared `Decison`
- **THEN** the check reports each as an unknown type, suggests `Constraint` for the doc, and exits 1

#### Scenario: Check without an ontology
- **WHEN** `tg ontology check` runs in a project without schema notes
- **THEN** it reports a `missing-ontology` finding on `Types` with the "No ontology declared" message and exits 1; with `--ignore missing-ontology` it says that no types or edge types are declared and exits 0

#### Scenario: Selecting findings by code
- **WHEN** a doc writes an undeclared edge and a doc file is typed with an undeclared type, and the check runs with `--only unknown-edge` or `--ignore unknown-edge`
- **THEN** `--only` reports only the `unknown-edge` finding and `--ignore` only the `unknown-type` finding

#### Scenario: --only hides a missing ontology
- **WHEN** `tg ontology check --only unknown-edge` runs without schema notes
- **THEN** stderr warns that no ontology is declared and suggests `--only unknown-edge,missing-ontology` and `--ignore missing-ontology`, no finding is reported, and the exit code is 0; with `--ignore missing-ontology` added there is no warning

### Requirement: Schema folder required
Every command that builds the graph from the ontology or exports it (`tg cypher`, the MCP tool `tg_cypher`, and `tg schema export`) SHALL stop before any other work when its schema folder (the folder [[openspec:tg-cli#Schema folder]] resolves: `--schema-folder`, else `schemaFolder` in `.tg/config.json`, else `Types/`) gives no schema notes, because it is missing, is not a directory or holds no schema note: a markdown note directly inside it whose frontmatter parses as a YAML mapping. It SHALL print the "No ontology declared" message of `tg ontology` (`No ontology declared: Types/ has no schema notes. Run tg init to install one of the packaged ontologies, or add schema notes to Types/.`) to stderr, write nothing to stdout even with `--json`, and exit 2. When the folder holds markdown notes but none of them is a schema note, the message SHALL say so instead of that wording, count the notes and name the first three with the reason each is no schema note (no frontmatter, empty frontmatter, frontmatter that is not valid YAML or not a YAML mapping), for example `No ontology declared: Types/ has one markdown note, but it is not a schema note: README.md has no frontmatter. A schema note declares its types in YAML frontmatter: fix the notes meant as schema notes, or run tg init to install one of the packaged ontologies.` `tg cypher` SHALL also take `--ignore missing-ontology` to carry on without schema notes; `tg schema export` SHALL NOT, since without schema notes there is nothing to export. `tg ontology` and `tg ontology check` SHALL fail without schema notes as [[openspec:tg-cli#Ontology listing]] and [[openspec:tg-cli#Ontology check]] describe, and `tg schema import` SHALL be exempt, since it creates the folder.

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
