## ADDED Requirements

### Requirement: HTML report
`tg trace --html <dir> [--repo-url <url>] [--ref <sha>] [--title <text>]` SHALL write an index page with coverage per capability, a gaps page, one page per capability listing each requirement with its status, scenarios with verifying tests, implementing code and explaining docs, and `trace.json` holding the `--json` data. The same input SHALL give the same bytes.

#### Scenario: Site written
- **WHEN** `tg trace --html out --repo-url https://github.com/o/r --ref abc123` runs
- **THEN** `out/index.html`, `out/gaps.html`, a page per capability and `out/trace.json` exist, and code locations link to `https://github.com/o/r/blob/abc123/<path>#L<line>`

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
