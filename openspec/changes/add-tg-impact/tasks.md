## 1. Git and symbols

- [x] 1.1 Add `packages/cli/src/git.mts`, the one git helper of Phase A: work-tree detection, `merge-base`, `diff --unified=0 -M` for `--since` and `--staged`, file text at a ref; `execFileSync` with argument arrays only
- [x] 1.2 Map hunks to the innermost declaration, falling back to the file for unsupported languages and unreliable scans; report removed declarations; cache scans per blob
- [x] 1.3 Annotate the mapping with `@tg: implements::` for [[openspec:tg-impact#Changed symbols from a diff]], [[openspec:tg-impact#Files without reliable symbols]] and [[openspec:tg-impact#Impact without git]]

## 2. Command

- [x] 2.1 Implement `tg impact` over the code-annotated graph: implements, scenarios and verifying tests, constraints, contradictions and explaining docs; reverse direction for changed sections and requirements
- [x] 2.2 Lost coverage: read annotations at the merge base for the changed files only and diff them with the working tree
- [x] 2.3 Text, `--json` and `--tests` output; the JSON Schema with `version: 1`; exit codes 0 and 2
- [x] 2.4 Annotate the command with `@tg: implements::` for [[openspec:tg-impact#Impact command]], [[openspec:tg-impact#Code to intent]], [[openspec:tg-impact#Intent to code]], [[openspec:tg-impact#Lost coverage]], [[openspec:tg-impact#Test selection]] and [[openspec:tg-impact#Stable JSON output]]

## 3. Agents

- [x] 3.1 Add `tg_impact` to `createTgMcpServer` with the schema as `outputSchema` and `structuredContent`; annotate with `@tg: implements:: [[openspec:tg-impact#Impact MCP tool]]`
- [x] 3.2 Rewrite the `tg-impact` skill around the command; keep the Cypher queries as a fallback section

## 4. Tests

- [x] 4.1 A test per scenario on a temporary git repository fixture (including a branch behind `main`, a Ruby file and an unbalanced TypeScript file), each with `@tg: verifies:: [[openspec:tg-impact#<Requirement>#<Scenario>]]` directly above the `it(`
- [x] 4.2 A test that a ref containing shell syntax is passed to git as one argument and rejected by git
- [x] 4.3 Test specs in `lat.md/tests/` with `@lat:` refs

## 5. Docs and checks

- [x] 5.1 Record the design's decisions in lat.md as typed `Decision` sections with `motivated_by` edges; document the command in `lat.md/cli.md` and list `tg-impact` in its `openspec:` frontmatter; update [[cli#Agent integration]]
- [x] 5.2 Run `tg check`, `lat check`, `tg ontology check` and `tg trace tg-impact --gaps` and close every gap
