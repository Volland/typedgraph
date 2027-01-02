# tg-drift Specification

## Purpose

Finds typed relations that may no longer be true, because code moved on without its intent or docs, or because recorded debt is past its deadline.

## Requirements

### Requirement: Drift command
The system SHALL provide `tg drift [--since <ref>] [--as-of <date>] [--strict] [--json] [--format text|json|sarif]`, which reads git history and SHALL NOT modify any file. Warnings SHALL exit 0, or 1 with `--strict`; any error SHALL exit 1; a bad option or ref SHALL exit 2. `--since` SHALL limit warnings to edges whose code or target changed after the merge base of the ref and `HEAD`; errors SHALL always be reported.

#### Scenario: Clean project
- **WHEN** no edge drifts and no contradiction is past its deadline
- **THEN** `tg drift` prints a one-line summary and exits 0

#### Scenario: Warnings under strict
- **WHEN** one `stale-intent` warning exists and `tg drift --strict` runs
- **THEN** it exits 1

#### Scenario: Since keeps expired debt
- **WHEN** `tg drift --since main` runs, a `stale-intent` pair and an expired contradiction were both last changed before the merge base
- **THEN** it reports only `contradiction-expired`

#### Scenario: SARIF output
- **WHEN** `tg drift --format sarif` runs with findings
- **THEN** it writes SARIF 2.1.0 whose rules are the finding codes in use and whose results carry `partialFingerprints`

### Requirement: Stale intent
For each `implements` edge from code to a lat.md section, decision or spec requirement without a matching reviewed marker, the system SHALL report `stale-intent` with both commits when the newest commit over the declaration's lines is newer than the newest over the target's lines and than the annotation line, ignoring whitespace-only changes; uncommitted lines SHALL count as newest.

#### Scenario: Code rewritten, decision untouched
- **WHEN** `refresh` carries `@tg: implements:: [[decisions#Short-lived access tokens]]` and was changed in a commit after the last commit touching that section
- **THEN** `tg drift` reports `stale-intent` for the pair with both commit ids

#### Scenario: Decision updated after the code
- **WHEN** the section changed in a later commit than `refresh`
- **THEN** no finding is reported for the pair

#### Scenario: Uncommitted edit
- **WHEN** `refresh` has an uncommitted change and the target is committed
- **THEN** `stale-intent` is reported with `working tree` as the code side

#### Scenario: Whitespace-only change
- **WHEN** the only commit after the target reindented `refresh`
- **THEN** no finding is reported for the pair

#### Scenario: Link written with the code
- **WHEN** a new function and its `implements` line are written in the same commit, after the target last changed
- **THEN** no finding is reported for the pair

### Requirement: Stale docs
A lat.md section that links to a code symbol, where the symbol's newest commit is newer than the section's, SHALL be reported as the warning `stale-doc`, naming the section, the symbol and both commits.

#### Scenario: Symbol changed after its description
- **WHEN** `lat.md/auth.md#Tokens` links `[[src/auth/token.ts#refresh]]` and `refresh` changed in a later commit than the section
- **THEN** `tg drift` reports `stale-doc` for the section and the symbol

### Requirement: Declaration fingerprint
The fingerprint of a declaration SHALL be `fp:` followed by the first 12 hexadecimal digits of the SHA-256 of its lines with every run of whitespace collapsed to one space. Every `stale-intent` finding SHALL show the current fingerprint and the annotation text with the reviewed marker added.

#### Scenario: Fingerprint ignores formatting
- **WHEN** `refresh` is reindented without other change
- **THEN** its fingerprint is unchanged

#### Scenario: Finding offers the marker
- **WHEN** `tg drift` reports `stale-intent` for `refresh`
- **THEN** the finding shows `@tg: implements:: [[decisions#Short-lived access tokens]] {reviewed: "fp:<12 hex>"}` with the current fingerprint

### Requirement: Reviewed marker
An `implements` edge MAY carry `{reviewed: "fp:<12 hex>"}`. While it equals the declaration's current fingerprint, the system SHALL NOT report `stale-intent` for the edge, without reading history. A value not of that form SHALL be reported as `reviewed-invalid`.

#### Scenario: Reviewed and unchanged
- **WHEN** the edge has the reviewed marker with `refresh`'s current fingerprint and the code is newer than the decision
- **THEN** no `stale-intent` is reported

#### Scenario: Changed after review
- **WHEN** `refresh` changes so its fingerprint no longer matches
- **THEN** `stale-intent` is reported again

#### Scenario: Invalid marker
- **WHEN** an edge has `{reviewed: "2026-12-10"}`
- **THEN** `tg drift` reports `reviewed-invalid` as a warning

### Requirement: Expired contradictions
A `contradicts` edge, in docs or code, whose `until` is a date (`YYYY-MM-DD`), month (`YYYY-MM`) or quarter (`YYYY-Qn`) that ended before the `--as-of` date (default today in UTC) SHALL be the error `contradiction-expired` with its `ticket`. An `until` in none of these forms SHALL be the warning `until-unreadable`.

#### Scenario: Quarter passed
- **WHEN** `tg drift --as-of 2027-01-05` runs and an edge has `{ticket: "PLAT-481", until: "2026-Q4"}`
- **THEN** it reports `contradiction-expired` with `PLAT-481` and exits 1

#### Scenario: Deadline ahead
- **WHEN** `tg drift --as-of 2026-12-08` runs and the edge has `until: "2026-Q4"`
- **THEN** no finding is reported

#### Scenario: Unreadable deadline
- **WHEN** an edge has `until: "after launch"`
- **THEN** `tg drift` reports `until-unreadable` as a warning

### Requirement: Implements a superseded decision
An `implements` edge to a decision that another decision `supersedes` SHALL be reported as the warning `implements-superseded`, naming the superseding decision.

#### Scenario: Code still on the old decision
- **WHEN** code implements `decisions#Long-lived sessions` and `decisions#Short-lived access tokens` has `supersedes:: [[decisions#Long-lived sessions]]`
- **THEN** `tg drift` reports `implements-superseded` naming `Short-lived access tokens`

### Requirement: Shallow history
In a shallow clone, an edge whose newest line on either side comes from a boundary commit SHALL be skipped for `stale-intent` and `stale-doc`, with a single hint that full history (`fetch-depth: 0`) is needed, and the text summary SHALL NOT count it as checked. Outside a git work tree only the checks that need no history SHALL run.

#### Scenario: Shallow CI checkout
- **WHEN** `tg drift` runs in a clone made with depth 1
- **THEN** it reports expired contradictions and reviewed-marker results, skips history checks and prints the `fetch-depth: 0` hint once

#### Scenario: Summary of a shallow clone
- **WHEN** `tg drift` runs in a clone made with depth 1, finds nothing and had to skip both of its two edges
- **THEN** the last line says that 0 of 2 edges were checked

#### Scenario: No repository
- **WHEN** `tg drift` runs outside a git work tree
- **THEN** it runs the deadline, superseded and fingerprint checks and exits by their findings

### Requirement: Drift MCP tool
`tg mcp` SHALL serve `tg_drift` with the arguments `since`, `asOf` and `strict`, annotated read-only and closed-world, returning its JSON output as `structuredContent` under a published `outputSchema` and as text.

#### Scenario: Tool listed
- **WHEN** an MCP client lists the tools of `tg mcp`
- **THEN** the list includes `tg_drift`, marked read-only, with an output schema
