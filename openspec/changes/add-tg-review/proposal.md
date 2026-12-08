## Why

Phase A gave `tg impact`, `tg drift`, `tg trace` and agent writes, but each answers one question at a terminal. A reviewer opening a pull request needs one answer: what intent this change touches, what it breaks, and whether the docs it adds are trustworthy. Building that answer inside a GitHub Action script would make it untestable and GitHub-only. A `tg review` command makes the pull request summary a CLI result like any other: tested, versioned, usable from GitLab CI, Buildkite or a laptop, and wrapped by the Action in `add-github-action`.

It also closes the gap the write tools left open. `tg_record` refuses `decided_by` through MCP, but an agent with file tools can still write the line by hand. Only the pull request knows who approved it, so the check belongs here.

## What Changes

- New command `tg review --since <ref> [--approvers <login,...>] [--as-of <date>] [--format markdown|json|text] [--max-bytes <n>] [--strict]`, read-only.
- **One report from existing engines:** impact of the diff (requirements and decisions touched, constraints, tests to run), lost coverage, drift scoped to the diff plus every expired contradiction, trace gaps of requirements the diff adds or changes, and the typed edges the diff adds or removes in the docs.
- **Decisions need a person:** a `decided_by` edge added in the diff must point at a `Member` whose handle (the first `@login` in the section's leading paragraph) is among `--approvers`; otherwise `decided-by-unapproved`. `proposed_by` without `decided_by` is listed as "proposed, not decided".
- **Markdown for comments:** a stable first line `<!-- tg:review v1 -->` so a bot can update its own comment, a verdict line, collapsed `<details>` per part, links to files at the head commit when `--repo-url` and `--head` are given, and a hard cap (`--max-bytes`, default 60,000, under GitHub's 65,536) that drops the least important parts first and says so.
- **Exit codes:** 0 when nothing blocks, 1 on errors (expired debt, unapproved decisions, lost coverage that leaves a requirement unimplemented) or on warnings with `--strict`, 2 on bad input.
- JSON `version: 1`, and MCP tool `tg_review` with an `outputSchema`, so an agent can review its own branch before opening the pull request.

## Capabilities

### New Capabilities
- `tg-review`: the review command, its parts, the decided-by check, the Markdown format and its limits, exit codes and the MCP tool.

### Modified Capabilities

None.

## Impact

- `packages/cli`: `src/review.mts` composing `computeImpact`, `computeDrift` and the trace engine; `src/commands/review.mts`; `tg_review` in the MCP server; a doc edge differ shared with the write tools' parse difference.
- Depends on `add-tg-impact`, `add-tg-drift` and `add-agent-write-tools` (the parse difference of edges).
- lat.md: a new section in `lat.md/cli.md`, test specs, and [[cli#Agent writes#Agents propose, people decide]] (the check that turns the guard rail into a gate).
- Requirements added: [[openspec:tg-review#Review command]], [[openspec:tg-review#Review parts]], [[openspec:tg-review#Doc edges in the diff]], [[openspec:tg-review#Decisions need an approver]], [[openspec:tg-review#Markdown comment]], [[openspec:tg-review#Size limit]], [[openspec:tg-review#Review exit codes]], [[openspec:tg-review#Review MCP tool]].
