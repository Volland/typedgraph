---
type: Scenario
openspec: [tg-review]
lat:
  require-code-mention: true
---
# TG Review Tests

Test specifications for `tg review` and the `tg_review` MCP tool, in `packages/cli/test/review.test.ts`, on temporary git repositories with a `main` branch, a feature branch and `--as-of`. See [[cli#Pull request review]].

## Review command

A branch that changed one annotated function prints the report and exits 0; without `--since`, with a bad `--max-bytes`, `--head` or an unknown ref it exits 2; the same diff gives the same bytes.

## Review parts

A scenario the diff adds without a test is listed as an unverified trace gap; gaps of untouched capabilities appear only in the project-wide count.

### Shallow clone

In a depth-1 clone with an annotated function edited, the text output counts the skipped edges and gives the `fetch-depth: 0` hint.

## Doc edges in the diff

A `supersedes` edge written by hand is listed as added with its section and line; a deleted edge is listed as removed, and an edge that only moved is neither.

## Decisions need an approver

A `decided_by` to a person whose handle is not among `--approvers` is an error that exits 1, a warning without `--approvers`, and nothing when they approved, matched without case.

A person without a handle is `decided-by-no-handle`; a section with only `proposed_by` is listed as proposed.

## Handles

The handle is the first `@login` of the leading paragraph, lower-cased; e-mail addresses, code spans and wiki links are skipped.

## Markdown comment

The output starts with `<!-- tg:review v1 -->`, links locations to the file and line at `--head` under `--repo-url`, and makes doc text inert: no HTML, no mentions.

## Size limit

A report of about 200 KB under the default limit is at most 60,000 bytes, keeps the verdict and every blocking finding, and names the parts it cut with the command to see them.

## Review exit codes

Deleting the only function that implements a requirement is `coverage-lost`, an error that exits 1; a warning exits 1 only with `--strict`.

## Review MCP tool

`tg_review` is listed read-only and closed-world with an output schema, returns the report as structured content and leaves every file as it was.
