## 1. History and fingerprints

- [x] 1.1 Extend `packages/cli/src/git.mts` (from `add-tg-impact`) with `blame --porcelain -w` per file, boundary detection, `.git-blame-ignore-revs` and uncommitted lines; cache per file for the run
- [x] 1.2 Line ranges for targets: lat.md section spans, spec requirement blocks (heading to the next requirement heading) and decision sections
- [x] 1.3 `symbolFingerprint` in `packages/core/src/code/`; annotate with `@tg: implements:: [[openspec:tg-drift#Declaration fingerprint]]`

## 2. Checks

- [x] 2.1 `stale-intent`; annotate with `@tg: implements:: [[openspec:tg-drift#Stale intent]]`
- [x] 2.2 `stale-doc` for lat.md links to code symbols; annotate with `@tg: implements:: [[openspec:tg-drift#Stale docs]]`
- [x] 2.3 Reviewed marker and `reviewed-invalid`; annotate with `@tg: implements:: [[openspec:tg-drift#Reviewed marker]]`
- [x] 2.4 `contradiction-expired` and `until-unreadable` with date, month and quarter parsing against `--as-of`; annotate with `@tg: implements:: [[openspec:tg-drift#Expired contradictions]]`
- [x] 2.5 `implements-superseded`; annotate with `@tg: implements:: [[openspec:tg-drift#Implements a superseded decision]]`
- [x] 2.6 Shallow and non-git fallbacks; annotate with `@tg: implements:: [[openspec:tg-drift#Shallow history]]`

## 3. Command and tool

- [x] 3.1 `tg drift` with severities, exit codes, `--since` (merge base), `--as-of`, text, JSON with `version: 1` and SARIF with `partialFingerprints` (moving the SARIF writer of `tg validate` to a shared module); annotate with `@tg: implements:: [[openspec:tg-drift#Drift command]]`
- [x] 3.2 `tg_drift` in `createTgMcpServer` with `outputSchema` and `structuredContent`; annotate with `@tg: implements:: [[openspec:tg-drift#Drift MCP tool]]`

## 4. Ontology

- [x] 4.1 Add `reviewed` to `implements` in `Types/code-types.md` and its template, document `until` forms in `Types/core-types.md`, and let `tg upgrade` add both to existing projects

## 5. Tests

- [x] 5.1 A test per scenario on temporary git repositories with fixed commit dates and `--as-of`, each with `@tg: verifies:: [[openspec:tg-drift#<Requirement>#<Scenario>]]` directly above the `it(`
- [x] 5.2 A performance test: 2,000 annotated edges over 200 files finish in under 5 s, with one blame per file
- [x] 5.3 Test specs in `lat.md/tests/` with `@lat:` refs

## 6. Docs and checks

- [x] 6.1 Record the design's decisions in lat.md as typed `Decision` sections with `motivated_by` edges; document the command in `lat.md/cli.md` with `tg-drift` in its `openspec:` frontmatter, and the `reviewed` and `until` properties in [[cli#Annotations]] and [[code-ontology]]
- [x] 6.2 Run `tg check`, `lat check`, `tg ontology check` and `tg trace tg-drift --gaps` and close every gap
