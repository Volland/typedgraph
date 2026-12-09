## 1. Walk and ranking

- [x] 1.1 Implement the intent walk over the code-annotated graph, following only the edges in the design; annotate with `@tg: implements:: [[openspec:tg-context#Intent walk]]`
- [x] 1.2 Label superseded decisions; annotate with `@tg: implements:: [[openspec:tg-context#Superseded decisions]]`
- [x] 1.3 Rank, cut to the budget and write the footer; annotate with `@tg: implements:: [[openspec:tg-context#Ranking and budget]]`
- [x] 1.4 Item provenance and stable ordering; annotate with `@tg: implements::` for [[openspec:tg-context#Provenance]] and [[openspec:tg-context#Deterministic output]]
- [x] 1.5 Trust labels from `decided_by`, `proposed_by` and `confidence`; annotate with `@tg: implements:: [[openspec:tg-context#Trust labels]]`
- [x] 1.6 Data framing: the opening line, fences longer than any backtick run, control characters removed; annotate with `@tg: implements:: [[openspec:tg-context#Quoted as data]]`

## 2. Command and tool

- [x] 2.1 `tg context` with targets, `--since` (through `add-tg-impact`), `--budget` and `--format md|json`; annotate with `@tg: implements:: [[openspec:tg-context#Context command]]`
- [x] 2.2 `tg_context` in `createTgMcpServer` with `outputSchema` and `structuredContent`; annotate with `@tg: implements:: [[openspec:tg-context#Context MCP tool]]`

## 3. Edit hook

- [x] 3.0 Confirm the Claude Code version that accepts `additionalContext` from `PreToolUse`; if it is not accepted, serve the same handler on `PostToolUse` for `Read` and record the choice in the design
- [x] 3.1 `PreToolUse` handling in `tg hook claude` reading `session_id`, `tool_name` and `tool_input.file_path`, with the per-session cache in `.tg/cache/hook-context.json` (pruned after 24 hours), no permission decision, a 2 s give-up and exit 0; annotate with `@tg: implements:: [[openspec:tg-context#Edit hook]]`
- [x] 3.2 Register the hook in `tg init` and add it in `tg upgrade`
- [x] 3.3 Add a context step to the `tg-docs` and `tg-impact` skills

## 4. Tests

- [x] 4.1 A test per scenario on a fixture project with decisions, constraints, a superseded decision, a contradiction and the team ontology, each with `@tg: verifies:: [[openspec:tg-context#<Requirement>#<Scenario>]]` directly above the `it(`
- [x] 4.2 A timing test of the hook on a generated 300-file project (under 500 ms); on this repository it takes about 1 s, see the design risk
- [x] 4.3 The labelled target set and `npm run eval:context` with a CI baseline; annotate the runner with `@tg: implements:: [[openspec:tg-context#Context evaluation]]`
- [x] 4.4 Test specs in `lat.md/tests/` with `@lat:` refs

## 5. Docs and checks

- [x] 5.1 Record the design's decisions in lat.md as typed `Decision` sections with `motivated_by` edges, and document the command and hook in `lat.md/cli.md` with `tg-context` in its `openspec:` frontmatter
- [x] 5.2 Run `tg check`, `lat check`, `tg ontology check` and `tg trace tg-context --gaps` and close every gap
