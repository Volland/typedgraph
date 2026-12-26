## 1. Action

- [x] 1.1 `action/check/action.yml`: inputs, outputs, `npx @typedgraph/cli@<version>`, steps in order; annotate the scripts with `@tg: implements:: [[openspec:tg-action#Composite action]]` and `[[openspec:tg-action#Checks run]]`
- [x] 1.2 History step: shallow detection, base fetch, bounded deepen, `--unshallow` fallback; `@tg: implements:: [[openspec:tg-action#Merge base available]]`
- [x] 1.3 `action/check/comment.mjs`: find by marker and author, create, update or skip; job summary fallback; `@tg: implements:: [[openspec:tg-action#One comment per pull request]]` and `[[openspec:tg-action#Forks and missing permissions]]`
- [x] 1.4 Approvers from the reviews API (latest state per user); `@tg: implements:: [[openspec:tg-action#Approvers from reviews]]`
- [x] 1.5 SARIF upload with categories and the permission check; `@tg: implements:: [[openspec:tg-action#Code scanning upload]]`
- [x] 1.6 Exit policy and outputs; `@tg: implements:: [[openspec:tg-action#Failure policy]]`
- [x] 1.7 `README.md` with the workflow, permissions and the security rules; `@tg: implements:: [[openspec:tg-action#Workflow security]]` on the template

## 2. Repository and CLI

- [x] 2.1 `.github/workflows/typed-graph.yml` for this repository; `scripts/version-bump.mjs` bumps the pinned version and `npm run action:release` moves `v1` once the CLI is on npm (not `release.yml`: npm publish is manual)
- [x] 2.2 Integration `github-action` in `src/integrations.mts` with the workflow template, written by `tg init` and refreshed by `tg upgrade`; `@tg: implements:: [[openspec:tg-action#Dogfood and setup]]`

## 3. Tests

- [x] 3.1 Unit tests for `comment.mjs` and the approver filter against a fake REST server, one per scenario with `@tg: verifies::`
- [x] 3.2 A test that runs the action's shell steps against a temporary shallow clone, and one that greps the action and template for `${{` inside `run:` and for `pull_request_target`
- [x] 3.3 `actionlint` on the workflows in CI (it cannot read a composite action; `packages/cli/test/action.test.ts` checks that file)
- [x] 3.4 Test specs in `lat.md/tests/tg-action.md` with `@lat:` refs

## 4. Gate

- [x] 4.1 The action runs green on this repository's pull requests
- [ ] 4.2 Two outside projects run it; record them in the roadmap's Phase B gate
- [x] 4.3 Run `tg check`, `lat check`, `tg ontology check` and `tg trace tg-action --gaps`
