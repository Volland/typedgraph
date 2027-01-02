# tg-review Specification

## Purpose

Turns a diff into the pull request summary reviewers need: the intent it touches, what it breaks and whether the decisions it records were approved by a person.

## Requirements

### Requirement: Review command
The system SHALL provide `tg review --since <ref> [--approvers <logins>] [--as-of <date>] [--format markdown|json|text] [--max-bytes <n>] [--repo-url <url>] [--head <sha>] [--strict]`, which compares the working tree with the merge base of `<ref>` and `HEAD`, reads git and files only and SHALL NOT modify any file. Without `--since` it SHALL exit 2.

#### Scenario: Review a branch
- **WHEN** `tg review --since main` runs on a branch that changed one annotated function
- **THEN** it prints the report for that diff and exits 0

#### Scenario: Missing base
- **WHEN** `tg review` runs without `--since`
- **THEN** it reports that a base ref is needed and exits 2

### Requirement: Review parts
The report SHALL contain, for the diff: the requirements and decisions touched with their tests, binding constraints, lost coverage, test files to run, drift warnings on touched edges, every expired contradiction, and trace gaps of requirements the diff adds, changes or leaves uncovered, plus one line with the project-wide gap count. In a shallow clone the text and the Markdown SHALL say how many edges were not checked for drift.

#### Scenario: Requirement changed without tests
- **WHEN** the diff adds a scenario to a requirement and no test verifies it
- **THEN** the trace gaps part lists that scenario as unverified

#### Scenario: Unrelated gaps stay out
- **WHEN** the project has gaps in capabilities the diff does not touch
- **THEN** they appear only in the project-wide count line

#### Scenario: Shallow clone
- **WHEN** `tg review --since HEAD` runs in a clone made with depth 1 whose working tree changes an annotated function
- **THEN** the text says how many edges were skipped and that `fetch-depth: 0` is needed to check them

### Requirement: Doc edges in the diff
The report SHALL list the typed edges the diff adds to and removes from lat.md and spec files, each with its section, found by parsing the base and the working version of each changed file.

#### Scenario: Edge written by hand
- **WHEN** the diff adds `- supersedes:: [[decisions#Long-lived sessions]]` to a section without `tg link`
- **THEN** the report lists the added `supersedes` edge with its section and line

### Requirement: Decisions need an approver
A `decided_by` edge added in the diff SHALL be the error `decided-by-unapproved` when `--approvers` is given and the target `Member`'s handle, the first `@login` in its leading paragraph, is not among them; without `--approvers` it SHALL be a warning. A target without a handle SHALL be the warning `decided-by-no-handle`. Sections with `proposed_by` and no `decided_by` SHALL be listed as proposed.

#### Scenario: Agent wrote decided_by
- **WHEN** the diff adds `decided_by:: [[people#Dana]]`, Dana's section starts with `@dana`, and `--approvers alice` is given
- **THEN** `decided-by-unapproved` is reported and the exit code is 1

#### Scenario: Approved decision
- **WHEN** the same diff runs with `--approvers alice,DANA`
- **THEN** no finding is reported for the edge

#### Scenario: Proposed only
- **WHEN** the diff adds a decision with `proposed_by:: [[agents#Claude]]` and no `decided_by`
- **THEN** the report lists it under proposed, not decided, without a finding

### Requirement: Markdown comment
With `--format markdown` the first line SHALL be `<!-- tg:review v1 -->`, followed by a one-line verdict, the blocking findings, and each other part in a collapsed `<details>` block. With `--repo-url` and `--head`, locations SHALL link to the file and line at that commit. The same input SHALL give the same bytes.

#### Scenario: Comment marker and links
- **WHEN** `tg review --since main --format markdown --repo-url https://github.com/o/r --head abc123` runs
- **THEN** the output starts with the marker and links locations as `https://github.com/o/r/blob/abc123/<path>#L<line>`

### Requirement: Size limit
The Markdown SHALL NOT exceed `--max-bytes` (default 60000). When it would, the lowest-ranked parts SHALL collapse to a count with the local command to see them, in the order trace gaps, drift warnings, doc edges, tests to run; the verdict and blocking findings SHALL never be cut.

#### Scenario: Large refactor
- **WHEN** the full report would be 200 KB and `--max-bytes 60000` is in force
- **THEN** the output is at most 60000 bytes, keeps the verdict and blocking findings, and names the collapsed parts

### Requirement: Review exit codes
`tg review` SHALL exit 1 when the report has an error (`contradiction-expired`, `decided-by-unapproved`, or lost coverage that leaves a requirement unimplemented), or any warning with `--strict`; 0 otherwise; 2 on bad input. The JSON SHALL carry `version: 1` and a `blocking` flag.

#### Scenario: Coverage lost
- **WHEN** the diff deletes the only function implementing a requirement
- **THEN** the report lists the requirement as now unimplemented and exits 1

### Requirement: Review MCP tool
`tg mcp` SHALL serve `tg_review` with the arguments `since`, `approvers` and `asOf`, annotated read-only and closed-world, returning the JSON as `structuredContent` under a published `outputSchema` and as text.

#### Scenario: Agent reviews its branch
- **WHEN** an agent calls `tg_review` with `since: "main"` before opening a pull request
- **THEN** it receives the structured report, and no file changes
