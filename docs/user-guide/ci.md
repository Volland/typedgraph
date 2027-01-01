---
description: "Check your docs and review every pull request automatically."
icon: circle-check-big
---
# CI and GitHub Action

*Run the checks on every pull request, and get a comment that says what the change affects.*

## Validating in CI {#ci}

A GitHub Actions job that fails on schema errors and shows every finding as a code scanning annotation:

```yaml title=".github/workflows/validate.yml"
- run: npx -y @typedgraph/cli validate --format sarif > tg.sarif || true
- uses: github/codeql-action/upload-sarif@v4
  with: { sarif_file: tg.sarif }
- run: npx -y @typedgraph/cli validate --strict   # or drop --strict to fail on errors only
```

For a pre-commit hook, `tg validate --schema-only` checks only the schema notes; it still reads every note, so it takes longer on a large vault.

## GitHub Action

For a code project, the action runs `tg check`, `tg validate`, `tg drift` and `tg review` on every pull request. It keeps one comment with the review, sends findings to code scanning, and fails only on what blocks: expired debt, a `decided_by` the named person has not approved, a requirement left without code, or `tg check` and `tg validate` errors. `tg init --integrations github-action` writes this workflow, and `tg upgrade` keeps its version current:

```yaml title=".github/workflows/typed-graph.yml"
on:
  pull_request:
  pull_request_review:
    types: [submitted]        # approving reruns the check (the if below)
permissions:
  contents: read
  pull-requests: write
  security-events: write
jobs:
  typed-graph:
    if: github.event_name != 'pull_request_review' || github.event.review.state == 'approved'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: Volland/typedgraph/action/check@v1
```

The checkout can stay shallow: the action fetches the history itself. Inputs: `strict` (fail on warnings too), `comment`, `sarif`, `fetch` (`full` or `merge-base`), `base`, `working-directory` and `version` (the pinned CLI). Pull requests from forks get the report in the job summary, because their token cannot comment. [Action README](https://github.com/Volland/typedgraph/tree/main/action/check).
