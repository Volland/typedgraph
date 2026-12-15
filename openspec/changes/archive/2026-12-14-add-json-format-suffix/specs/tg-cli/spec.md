## MODIFIED Requirements

### Requirement: Output and exit codes
The system SHALL exit 0 on success, 1 when a command reports findings or, for `locate`, `section`, `refs`, `search` and `edges`, when nothing matches, and 2 on usage or internal errors, and SHALL print exactly one machine-readable JSON document instead of text when `--json` is given, including when nothing matches. `--json=pretty` SHALL indent the document, and so SHALL `--json` alone, except for `locate`, `section`, `refs`, `expand`, `search`, `cypher`, `edges`, `init` and `upgrade`, where `--json` alone SHALL mean `--json=minify`; `--json=minify` SHALL print it on one line without whitespace between tokens, and `--json=compact` SHALL print it as `--json=minify` does; `--json=false` SHALL turn JSON output off, and any other format SHALL be a usage error. A command whose `--format` option takes `json` SHALL also take `json:pretty`, `json:compact` and `json:minify`, which SHALL print JSON as the matching `--json=<format>` does and SHALL win over a `--json=<format>` given beside them; `--format json` SHALL follow `--json=<format>`.

#### Scenario: Findings
- **WHEN** `tg check` finds a broken link
- **THEN** it exits with code 1

#### Scenario: JSON output
- **WHEN** `tg locate Foo --json` runs
- **THEN** stdout is a single JSON document and nothing else

#### Scenario: No match
- **WHEN** `tg section "no-such#Section" --json` runs
- **THEN** stdout is one JSON document reporting no match and the exit code is 1

#### Scenario: JSON formats
- **WHEN** a command prints a JSON document under `--json`, `--json=pretty`, `--json=compact` or `--json=minify`
- **THEN** the first two print it indented by two spaces, the last two on one line without whitespace, all with the same content; `--json=yaml` prints `invalid value "yaml" for --json; expected one of pretty, compact, minify` and exits 2

#### Scenario: JSON formats in --format
- **WHEN** `tg validate --format json:minify`, `tg validate --format json:pretty --json=minify` or `tg validate --format json:yaml` runs
- **THEN** the first prints the JSON document on one line, the second indents it, and the third prints `unknown format "json:yaml"; expected text, json[:pretty|compact|minify] or sarif` and exits 2

#### Scenario: Minified by default
- **WHEN** `tg locate Foo --json` or `tg locate Foo --json=pretty` runs
- **THEN** the first prints the document on one line, the second the same document indented, and `tg locate --help` lists `--json` among the command's options with `minify` as its default
