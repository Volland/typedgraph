## Context

The CLI already produces every artifact the Action needs: SARIF (`tg validate`, `tg drift`), the comment body and JSON (`tg review`). GitHub's `GITHUB_TOKEN` cannot comment or upload SARIF on pull requests from forks under `pull_request`, and `pull_request_target` with a checkout of the head is a known way to run untrusted code with a write token. Shallow checkouts (`actions/checkout` default depth 1) hide the merge base that `--since` needs.

## Goals / Non-Goals

**Goals:**
- Add the Action to a workflow with one `uses:` line, in under five minutes, with nothing to build.
- Never post more than one comment per pull request, and never run untrusted code with a write token.
- Block merges only on findings that are errors by design.

**Non-Goals:**
- A GitHub App or hosted service; that is the paid tier in the roadmap's Later.
- GitLab and other CI systems as first-class targets; `tg review` works there, and the README shows the commands.
- Marketplace listing on day one; it needs a repository with `action.yml` at its root, a mirror that can follow once the gate is passed.

## Decisions

**1. Composite action with `npx`, not a JavaScript action.** A composite action runs shell steps and needs no `dist/` bundle checked in. The CLI version is pinned in `action.yml` (input `version`, default set by the release workflow), so a run is reproducible and moving `v1` changes it on purpose. Rejected: a Node action bundling the CLI, which doubles the release surface and goes stale.

**2. The logic is plain Node with tests.** `lib.mjs` (comment, approvers, history, verdict) and `action.mjs` (the flow, with its `tg` runner and `fetch` passed in) run under the CLI's tests; `run.mjs` only wires in the real ones. `comment.mjs` lists the pull request's comments, finds the one whose body starts with the marker and was written by the token's user, and creates, updates or leaves it. It uses `fetch` and the REST API with `GITHUB_TOKEN`, no npm packages. Rejected: `gh` CLI calls in shell, which are hard to test and to make idempotent.

**3. History: the Action fetches it.** In a shallow checkout the Action fetches the whole history by default, because `tg drift` dates edges with `git blame` and skips any whose lines sit at the shallow cut; finding only the merge base would leave older edges unjudged. `fetch: merge-base` is the cheaper choice for very large repositories: the base branch, deepened step by step until `git merge-base` succeeds. Rejected: requiring `fetch-depth: 0` in the workflow, which most users forget.

**4. Severity decides the check, not the Action.** The job fails when `tg review` exits 1 or `tg check` or `tg validate` report errors (broken links and schema errors are errors by design). Drift and trace warnings appear in the comment and code scanning but do not fail the check unless `strict: true`. This keeps adoption cheap: old edges warn, new debt deadlines and unapproved decisions block.

**5. Approvers from the reviews API.** The Action reads the pull request's reviews, keeps each user's latest state, and passes users whose state is `APPROVED`. The workflow template triggers on `pull_request` and `pull_request_review: submitted`, so approving reruns the check.

**6. Security rules are written into the template and the README.** Triggers are `pull_request` and `pull_request_review`; `permissions` are `contents: read`, `pull-requests: write`, `security-events: write`; every expression reaches a `run:` step through `env:`. Fork pull requests get the report in the job summary and the check result, without a token that can write.

## Risks / Trade-offs

- [`npx` downloads the CLI on every run] → `actions/setup-node` cache keyed on the pinned version; about 5 s.
- [Big repositories make the graph build slow] → `tg review` builds the graph once; the Action's timeout is documented, and the scan cache follow-up from `add-tg-context` helps here too.
- [Comment noise on every push] → Updates only when the text changed; the marker keeps one comment.

## Migration Plan

Additive. `tg init --integrations github-action` writes `.github/workflows/typed-graph.yml`; `tg upgrade` refreshes the pinned version in it.
