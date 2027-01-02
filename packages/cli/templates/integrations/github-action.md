# Typed Graph on pull requests: one comment with the intent the change touches, drift and trace gaps, code scanning
# alerts, and a check that fails only on blocking findings. Written by `tg init --integrations github-action`;
# `tg upgrade` updates the version below. https://typedgraph.org/docs/ci.html#github-action
name: Typed Graph

on:
  pull_request:
  # Approving the pull request reruns the check, so a decided_by that waited for that person passes.
  pull_request_review:
    types: [submitted]

# Never pull_request_target: it would run the pull request's code with a token that can write.
permissions:
  contents: read
  pull-requests: write
  security-events: write

jobs:
  typed-graph:
    # A review reruns the check only when it approves: comments and change requests change nothing tg reads.
    if: github.event_name != 'pull_request_review' || github.event.review.state == 'approved'
    # On the job, not the workflow, so a skipped review run never cancels the pull request's run.
    concurrency:
      group: typed-graph-${{ github.event.pull_request.number }}
      cancel-in-progress: true
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
      - uses: Volland/typedgraph/action/check@v1
        with:
          version: '{{version}}'
