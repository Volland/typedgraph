## MODIFIED Requirements

### Requirement: Refs and expand
The system SHALL list the sections and code locations referencing a section with `tg refs [--scope md|code|md+code] <query>` (default `md+code`). With `tg expand [--stdin] [text]` it SHALL rewrite each `[[ref]]` to the canonical id of the section it locates and append a `<lat-context>` block giving, for each ref, the section id, its `file:start-end` location and the first line of its leading paragraph; with `--json` it SHALL print the rewritten text and the resolved refs instead. Both SHALL accept the id of a requirement or scenario, looked up in the specs only. When any ref cannot be located, `tg expand` SHALL name it, ask the user to correct it and exit 1.

#### Scenario: Code reference listed
- **WHEN** a source file has `// @lat: [[tests#Login]]`
- **THEN** `tg refs tests#Login` lists that file and line

#### Scenario: Expand text
- **WHEN** `tg expand "see [[architecture#Source of truth]]"` runs
- **THEN** the link becomes `[[lat.md/architecture#Architecture#Source of truth]]` and a `<lat-context>` block lists `lat.md/architecture.md:<start>-<end>`

#### Scenario: Unknown ref
- **WHEN** `tg expand "[[zzz]]"` runs and no section name is close to `zzz`
- **THEN** it names `zzz`, asks the user to correct the reference and exits 1

#### Scenario: References of a requirement
- **WHEN** `tg refs "openspec:auth#Token refresh"` runs, a section links to that requirement and a source file implements it
- **THEN** the section and the file with its line are listed

#### Scenario: Expand a spec id
- **WHEN** `tg expand "see [[openspec:auth#token refresh]]"` runs
- **THEN** the link holds the id as the spec writes it, and the `<lat-context>` block gives its file, lines and first line of text

#### Scenario: Unknown spec ref
- **WHEN** `tg expand "[[openspec:auth#Token refrsh]]"` runs
- **THEN** it exits 1 with the nearest requirement as a suggestion
