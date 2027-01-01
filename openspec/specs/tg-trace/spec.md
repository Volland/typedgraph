# tg-trace Specification

## Purpose
Defines how `tg` reads OpenSpec requirements and traces them to the code that implements them, the tests that verify them and the lat.md files that explain them.

## Requirements

### Requirement: OpenSpec reader
The system SHALL read every `openspec/specs/<capability>/spec.md` under the project root, and the ADDED and MODIFIED requirements of every `openspec/changes/<change>/specs/<capability>/spec.md` except under `changes/archive/`, into an index of requirements with their scenarios, file and line.

#### Scenario: Main spec
- **WHEN** `openspec/specs/tg-check/spec.md` has `### Requirement: Check` with two `#### Scenario:` headings
- **THEN** the index holds requirement `Check` of capability `tg-check` with status `active` and both scenarios

#### Scenario: Active change
- **WHEN** `openspec/changes/add-x/specs/tg-x/spec.md` has `## ADDED Requirements` with `### Requirement: Y`
- **THEN** the index holds `Y` of `tg-x` with status `pending` and change `add-x`

#### Scenario: No openspec folder
- **WHEN** the project has no `openspec/` folder
- **THEN** the index is empty and no command fails because of it

### Requirement: Requirement ids
The system SHALL resolve `openspec:<capability>#<requirement>` and `openspec:<capability>#<requirement>#<scenario>` case-insensitively with whitespace collapsed, preferring a main-spec requirement over a pending one, and SHALL suggest the closest id when a target does not resolve.

#### Scenario: Scenario id
- **WHEN** a target is `openspec:TG-check#check#clean PROJECT`
- **THEN** it resolves to scenario `Clean project` of requirement `Check`

#### Scenario: Misspelled requirement
- **WHEN** a target is `openspec:tg-check#Chek`
- **THEN** it does not resolve and the suggestion is `openspec:tg-check#Check`

### Requirement: Docs frontmatter
The system SHALL read an `openspec:` list in a lat.md file's frontmatter, each entry a capability or `capability#requirement`, as `references` edges from the file's root section to the named requirements.

#### Scenario: Capability entry
- **WHEN** `lat.md/cli.md` has `openspec: [tg-check]` in frontmatter
- **THEN** its root section references every requirement of `tg-check`

### Requirement: Trace command
The system SHALL print, with `tg trace [<capability...>]`, each requirement's implementing code, verifying tests per scenario and explaining lat.md files, mark requirements that are unimplemented, unverified or undocumented, and support `--gaps` (only incomplete requirements), `--json` and `--strict`.

#### Scenario: Full trace
- **WHEN** a requirement has an `implements` annotation on a function and each scenario has a `verifies` annotation on a test
- **THEN** `tg trace` lists it as implemented and verified with those locations and exits 0

#### Scenario: Strict gap
- **WHEN** a scenario has no `verifies` edge and `tg trace --strict` runs
- **THEN** that scenario is listed as unverified and the exit code is 1

#### Scenario: Unknown capability
- **WHEN** `tg trace no-such-cap` runs
- **THEN** it reports the unknown name and exits 2

### Requirement: Colored trace output
When color is on (see the tg-cli Color opt-out and Color by default requirements), `tg trace` SHALL show a `✓` in green, a `✗` in red and the `·` of a retired record in gray, each with the requirement or scenario title after it in the same color; `pending in <change>` and `removed by <change>` in yellow and `retired` in gray; the list of gaps after `—` in red; code, test and doc locations in gray; and each spec header's name and the totals line in bold. With the escape sequences removed, the text SHALL be exactly the text printed without color, and `--json` SHALL be unchanged.

#### Scenario: Colored marks and states
- **WHEN** `tg trace` runs in a terminal that shows color on a project with a verified and an unverified scenario, a pending change that also removes a requirement, and a superseded ADR
- **THEN** the marks and their titles, states, gaps, locations, header and totals have those colors, and the text without escape sequences equals `tg trace --no-color`

### Requirement: Requirement nodes
The system SHALL add `Requirement` and `Scenario` nodes with `contains` edges between them to the section graph used by `tg cypher`, `tg edges` and the MCP server, and annotation and frontmatter edges SHALL end at those nodes; the MCP server SHALL expose `tg_trace`.

#### Scenario: Cypher over requirements
- **WHEN** `tg cypher --code annotated "MATCH (s:CodeSymbol)-[:implements]->(r:Requirement) RETURN r.name"` runs on a project with one implements annotation
- **THEN** the requirement's name is returned

### Requirement: HTML report
`tg trace --html <dir> [--repo-url <url>] [--ref <sha>] [--title <text>]` SHALL write an index page with coverage per capability, a gaps page, one page per capability listing each requirement with its status, scenarios with verifying tests, implementing code and explaining docs, and `trace.json` holding the `--json` data. The same input SHALL give the same bytes. `--ref` without `--repo-url` SHALL be a usage error, as no page would link to it.

#### Scenario: Site written
- **WHEN** `tg trace --html out --repo-url https://github.com/o/r --ref abc123` runs
- **THEN** `out/index.html`, `out/gaps.html`, a page per capability and `out/trace.json` exist, and code locations link to `https://github.com/o/r/blob/abc123/<path>#L<line>`

#### Scenario: Ref without a repository
- **WHEN** `tg trace --html out --ref abc123` runs
- **THEN** it exits 2, names `--repo-url` and writes nothing

#### Scenario: Same bytes
- **WHEN** the command runs twice on the same project and arguments
- **THEN** every file is byte-identical

### Requirement: Safe HTML
The pages SHALL contain no script, load nothing from outside the folder, carry a Content-Security-Policy that forbids scripts, HTML-escape every text from specs, docs and paths, and build links only from `--repo-url`, `--ref` and repository-relative paths without `..` or a URL scheme.

#### Scenario: Script in a requirement
- **WHEN** a requirement's text contains `<script>alert(1)</script>`
- **THEN** the page shows it as text and contains no script element

### Requirement: HTML output folder
The command SHALL write only into an empty or missing folder, or one holding its own `.tg-trace-html` marker, SHALL refuse any other folder with exit 2, and SHALL remove only files it wrote before.

#### Scenario: Folder with other files
- **WHEN** `tg trace --html .` runs in the project root
- **THEN** it exits 2 saying the folder is not empty and was not written by `tg trace`, and writes nothing
