## MODIFIED Requirements

### Requirement: Output and exit codes
The system SHALL exit 0 on success, 1 when a command reports findings or, for `locate`, `section`, `refs`, `search` and `edges`, when nothing matches, and 2 on usage or internal errors, and SHALL print exactly one machine-readable JSON document instead of text when `--json` is given, including when nothing matches. `--json=pretty` SHALL indent the document, and so SHALL `--json` alone, except for `locate`, `section`, `refs`, `expand`, `search`, `cypher`, `edges`, `init` and `upgrade`, where `--json` alone SHALL mean `--json=minify`; `--json=minify` SHALL print it on one line without whitespace between tokens, and `--json=compact` SHALL print it as `--json=minify` does; `--json=false` SHALL turn JSON output off, and any other format SHALL be a usage error. A command whose `--format` option takes `json` SHALL also take `json:pretty`, `json:compact` and `json:minify`, which SHALL print JSON as the matching `--json=<format>` does; beside a `--json=<format>` that names another format, they SHALL print `--json=<format> and --format json:<other> ask for different JSON layouts; give one of them` and exit 2, while `--json` alone or `--json=true` SHALL go with any of them. `--format json` SHALL follow `--json=<format>`. `--json` SHALL be an option of the commands that print JSON only: any other command given `--json`, in any of its formats and wherever on the command line, SHALL print `tg <command> does not print JSON; leave out --json` and exit 2. `--json` given beside a `--format` that is neither `json` nor `json:<format>` SHALL print `--json and --format <value> ask for different output; give one of them` and exit 2 before the command does any work.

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
- **WHEN** `tg validate --format json:minify`, `tg validate --format json:pretty --json`, `tg validate --format json:pretty --json=minify` or `tg validate --format json:yaml` runs
- **THEN** the first prints the JSON document on one line, the second indents it, the third prints `--json=minify and --format json:pretty ask for different JSON layouts; give one of them` and exits 2, and the fourth prints `unknown format "json:yaml"; expected text, json[:pretty|compact|minify] or sarif` and exits 2

#### Scenario: Minified by default
- **WHEN** `tg locate Foo --json` or `tg locate Foo --json=pretty` runs
- **THEN** the first prints the document on one line, the second the same document indented, and `tg locate --help` lists `--json` among the command's options with `minify` as its default

#### Scenario: No JSON output
- **WHEN** `tg import ../docs --json`, `tg gen agents.md --json=minify` or `tg --json completion bash` runs
- **THEN** each prints nothing on stdout, prints `tg import does not print JSON; leave out --json` (with `tg gen` and `tg completion bash` for the others) on stderr and exits 2, and the help of those commands does not list `--json`

#### Scenario: Conflicting output options
- **WHEN** `tg context src/a.ts --json --format md` or `tg drift --json=minify --format sarif` runs
- **THEN** each prints nothing on stdout, prints `--json and --format md ask for different output; give one of them` (with `sarif` for the second) on stderr and exits 2, while `tg drift --json --format json` prints the JSON document
