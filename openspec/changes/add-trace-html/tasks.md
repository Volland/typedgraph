## 1. Report

- [ ] 1.1 `src/trace-html.mts`: index, gaps, capability pages and `trace.json` from the trace data; `@tg: implements:: [[openspec:tg-trace#HTML report]]`
- [ ] 1.2 One escape function, CSP meta tag, link builder that rejects `..` and schemes; `@tg: implements:: [[openspec:tg-trace#Safe HTML]]`
- [ ] 1.3 Folder marker, refusal and cleanup of its own old files; `@tg: implements:: [[openspec:tg-trace#HTML output folder]]`
- [ ] 1.4 `--html`, `--repo-url`, `--ref`, `--title` on `tg trace`

## 2. Publishing

- [ ] 2.1 This repository's `pages.yml` publishes the report under `/trace/`; the action README shows the same job

## 3. Tests

- [ ] 3.1 A test per scenario with `@tg: verifies::`, including a requirement with script and an `href="javascript:` path
- [ ] 3.2 Test specs in `lat.md/tests/` with `@lat:` refs

## 4. Docs and checks

- [ ] 4.1 Document the report in the trace section of `lat.md/cli.md`
- [ ] 4.2 Run `tg check`, `lat check`, `tg ontology check` and `tg trace tg-trace --gaps`
