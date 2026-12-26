## 1. Report

- [x] 1.1 `src/trace-html.mts`: index, gaps, capability pages and `trace.json` from the trace data; `@tg: implements:: [[openspec:tg-trace#HTML report]]`
- [x] 1.2 One escape function, CSP meta tag, link builder that rejects `..` and schemes; `@tg: implements:: [[openspec:tg-trace#Safe HTML]]`
- [x] 1.3 Folder marker, refusal and cleanup of its own old files; `@tg: implements:: [[openspec:tg-trace#HTML output folder]]`
- [x] 1.4 `--html`, `--repo-url`, `--ref`, `--title` on `tg trace`

## 2. Publishing

- [x] 2.1 This repository's `pages.yml` publishes the report under `/trace/`; the action README shows the same job

## 3. Tests

- [x] 3.1 A test per scenario with `@tg: verifies::`, including a requirement with script and an `href="javascript:` path
- [x] 3.2 Test specs in `lat.md/tests/` with `@lat:` refs

## 4. Docs and checks

- [x] 4.1 Document the report in the trace section of `lat.md/cli.md`
- [x] 4.2 Run `tg check`, `lat check`, `tg ontology check` and `tg trace tg-trace --gaps`
