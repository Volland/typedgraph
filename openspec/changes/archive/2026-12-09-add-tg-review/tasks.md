## 1. Engine

- [x] 1.1 `src/review.mts`: one graph build, then `computeImpact`, `computeDrift` (scoped by the same base) and trace for the touched requirements; annotate with `@tg: implements:: [[openspec:tg-review#Review parts]]`
- [x] 1.2 Doc edge differ over base and working texts, shared with the write tools' parse difference; annotate with `@tg: implements:: [[openspec:tg-review#Doc edges in the diff]]`
- [x] 1.3 Handles from `Member` leading paragraphs and the approver check; annotate with `@tg: implements:: [[openspec:tg-review#Decisions need an approver]]`

## 2. Output

- [x] 2.1 Markdown renderer with the marker, verdict, `<details>` parts and commit links; annotate with `@tg: implements:: [[openspec:tg-review#Markdown comment]]`
- [x] 2.2 Ranked collapsing under `--max-bytes`; annotate with `@tg: implements:: [[openspec:tg-review#Size limit]]`
- [x] 2.3 `tg review` with text, JSON (`version: 1`, `blocking`) and exit codes; annotate with `@tg: implements:: [[openspec:tg-review#Review command]]` and `[[openspec:tg-review#Review exit codes]]`
- [x] 2.4 `tg_review` in `createTgMcpServer` with `outputSchema`; annotate with `@tg: implements:: [[openspec:tg-review#Review MCP tool]]`

## 3. Tests

- [x] 3.1 A test per scenario on temporary git repositories with the code and team ontologies, `@tg: verifies::` above each `it(`
- [x] 3.2 A byte-identity test (same diff, same output) and a size test with a generated 200 KB report
- [x] 3.3 Test specs in `lat.md/tests/tg-review.md` with `@lat:` refs

## 4. Docs and checks

- [x] 4.1 Document `tg review` in `lat.md/cli.md` as typed `Decision` sections with `motivated_by` edges; add the handle rule to the `tg-team` skill
- [x] 4.2 Run `tg check`, `lat check`, `tg ontology check` and `tg trace tg-review --gaps`
