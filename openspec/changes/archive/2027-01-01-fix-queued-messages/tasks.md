# Tasks

## 1. Readers

- [x] 1.1 Read queued messages in `packages/core/src/sessions/claude.ts`, count what may be a lost message, and annotate `[[openspec:tg-sessions#Queued messages]]` and `[[openspec:tg-sessions#Tolerant readers]]`. Verify with 1.4.
- [x] 1.2 Read answers to questions as `answer` turns, and annotate `[[openspec:tg-sessions#Answers to questions]]`. Verify with 1.4.
- [x] 1.3 Apply `tg:private` and `tg:no-index` to both in `redact.ts`. Verify with 1.4.
- [x] 1.4 Write `packages/core/test/sessions-queued.test.ts` with a `@tg: verifies::` comment for each new scenario.

## 2. Anchors and cache

- [x] 2.1 Number queued turns between whole ones, and resolve such anchors. Annotate `[[openspec:tg-sessions#Session anchors]]`.
- [x] 2.2 Raise the reader version, and report sessions of an older one as not indexed.
- [x] 2.3 Write tests in `packages/cli/test/sessions-queued.test.ts` for the cache, the anchors, `status` and an upgrade from the older reader.

## 3. Docs

- [x] 3.1 Record the decisions in `lat.md/cli.md` and the test specs in `lat.md/tests/tg-sessions.md`, and update `packages/cli/README.md`.

## 4. Integration

- [x] 4.1 Run the full test suite, `tg check`, `lat check`, `tg ontology check` and `tg trace tg-sessions tg-harvest --gaps` with the local build, and close every gap this change opened.
