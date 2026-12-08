## Context

`computeImpact` (diff to units, intents, constraints, lost coverage, tests), `computeDrift` (stale intent and docs, expired debt, superseded decisions; `--since` scopes warnings) and the trace engine already return versioned data. The write tools compute the typed edges a file edit adds by parsing both versions. Team ontology sections put a person's handle in their first sentence (`@alice, tech lead…`). GitHub limits an issue comment to 65,536 characters and renders `<details>` blocks.

## Goals / Non-Goals

**Goals:**
- One command whose output is the pull request comment, identical locally and in CI.
- Every claim in the comment links to a file and line a reviewer can open.
- A deterministic gate for the few things that must block: expired debt, a decision no person approved, a requirement the diff leaves unimplemented.

**Non-Goals:**
- Talking to the GitHub API. The Action fetches approvers and posts the comment; `tg review` only reads git and the files.
- Judging whether prose is right; agents and people do that, prompted by the report.

## Decisions

**1. Compose, do not reimplement.** `tg review` calls the same functions as `tg impact`, `tg drift` and `tg trace` on one graph build, so the comment cannot disagree with what a developer sees locally. Rejected: shelling out to each command, which builds the graph four times and parses text.

**2. Trace gaps only for what the diff touches.** Full-project gaps are noise on every pull request. The review lists gaps of requirements whose spec text changed in the diff, requirements the diff adds, and requirements left without implementation or verification by lost coverage. A project-wide gap count is one line, for context.

**3. Doc edges from two parses.** For every lat.md and spec file in the diff, parse the base text (`git show <base>:<path>`) and the working text, and list typed edges added and removed with their section. This is the parse difference the write tools use, so an edge written by hand and one written by `tg record` are judged alike.

**4. Approvers are input, handles are data.** `--approvers` is a comma list of logins, from wherever the CI gets them. A `Member` section's handle is the first `@login` token of its leading paragraph, compared case-insensitively. A `decided_by` added to a `Member` with no handle is `decided-by-no-handle` (warning). Rejected: a `login` edge property, which would duplicate what the team ontology already says in prose and need a schema change.

**5. Markdown is ranked, then cut.** Parts render in a fixed order: verdict, blocking findings, requirements and decisions touched, constraints, lost coverage, tests to run, doc edges, drift warnings, trace gaps. When the text exceeds `--max-bytes`, the lowest parts collapse to a count with a pointer to `tg review --since <base>` locally, until it fits. The verdict and blocking findings are never cut.

**6. Stable marker, stable bytes.** The first line `<!-- tg:review v1 -->` lets the Action find and update its own comment instead of adding one per push. Output is sorted and free of timestamps, so an unchanged diff gives the same bytes and the Action can skip an update.

## Risks / Trade-offs

- [Long comments on big refactors] → Collapsed `<details>`, the byte cap and the full JSON as a CI artifact.
- [Approvals arrive after the check] → The Action reruns on `pull_request_review`; locally, `--approvers` is simply omitted and the check reports unapproved decisions as warnings without `--approvers`, errors with it.
- [Handles in prose are informal] → The rule is documented in the `tg-team` skill and `tg review` lists `Member` sections without a handle once, as a hint.

## Migration Plan

Additive; no configuration.
