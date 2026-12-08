## Why

Typed intent pays off where teams review, and today it shows up nowhere in a pull request. Phase B's gate is an Action that runs green on this repository and two outside projects. `tg review` (from `add-tg-review`) produces the summary; this change adds the thin, safe wrapper that runs it on every pull request, keeps one comment up to date, sends findings to code scanning and fails the check only on what must block.

## What Changes

- A composite GitHub Action at `action/check/action.yml` in this repository, used as `Volland/typedgraph/action/check@v1`. It has no build step and no bundled dependencies, and runs a pinned `@typedgraph/cli` through `npx`.
- **Steps:** make sure the merge base is reachable (fetching more history when the checkout is shallow), run `tg check`, `tg validate` when a schema folder exists, `tg drift --format sarif` and `tg review` in Markdown and in JSON, then publish.
- **One comment, updated:** the comment carrying `<!-- tg:review v1 -->` is created once and edited on later pushes, and not touched when its text is unchanged. Without permission to comment (pull requests from forks), the report goes to the job summary instead.
- **Code scanning:** SARIF from `tg drift` and `tg validate` is uploaded with separate categories, so alerts are tracked per finding across pushes; skipped with a notice when `security-events: write` is missing.
- **Approvers:** the logins whose latest review is an approval are passed to `tg review --approvers`. The documented workflow also runs on `pull_request_review`, so approving a pull request re-runs the decision check.
- **Fails only on blocking findings** (`tg review` exit 1), or on any warning with `strict: true`. Outputs: `blocking`, `report` (path to the JSON, also uploaded as an artifact).
- **Secure by default:** documented for `pull_request`, never `pull_request_target` with the head checked out; inputs reach scripts through environment variables, never `${{ }}` inside `run:`; minimal `permissions`.
- This repository runs the Action on its own pull requests, and `tg init` can add the workflow (`--integrations github-action`).

## Capabilities

### New Capabilities
- `tg-action`: the GitHub Action, its inputs and outputs, history, comment, code scanning, approvers, failure policy, security rules, the dogfood workflow and the `tg init` integration.

### Modified Capabilities

None.

## Impact

- New `action/check/` with `action.yml`, `comment.mjs` (find, create or update the comment through the REST API; plain Node, no dependencies) and `README.md`.
- `.github/workflows/typed-graph.yml` runs the Action on this repository; `release.yml` moves the `v1` tag and bumps the pinned CLI version in `action.yml`.
- `packages/cli`: an integration `github-action` in `src/integrations.mts` and its workflow template.
- Depends on `add-tg-review` and `add-tg-drift`.
- lat.md: a section in `lat.md/publishing.md`, the roadmap's Phase B gate, test specs.
- Requirements added: [[openspec:tg-action#Composite action]], [[openspec:tg-action#Merge base available]], [[openspec:tg-action#Checks run]], [[openspec:tg-action#One comment per pull request]], [[openspec:tg-action#Forks and missing permissions]], [[openspec:tg-action#Code scanning upload]], [[openspec:tg-action#Approvers from reviews]], [[openspec:tg-action#Failure policy]], [[openspec:tg-action#Workflow security]], [[openspec:tg-action#Dogfood and setup]].
