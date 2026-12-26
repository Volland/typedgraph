# Tasks

## 0. Gate

- [x] 0.1 Start only when someone asks for roles in Obsidian, or a vault declares them. Verify that the request is linked from [[roadmap#Roadmap#Roles for agents]]. (Asked for by the maintainer, Dec 26, 2026.)

## 1. Role in the view model

- [x] 1.1 Read `roles` and their errors in `packages/plugin/src/tg-config.ts`, without adding them to the synced settings, and watch the file whether or not sync is on. Verify with tests for sync on and off in `packages/plugin/test/tg-config.test.ts`.
- [x] 1.2 Apply a set of visible ids before `applyFilters`, keeping the followed note, and count what was removed. Annotate `@tg: implements:: [[openspec:graph-view#Role with other filters]]`. Add the notice for tables. Verify with tests for its three scenarios, each with its `@tg: verifies::` comment.

## 2. Picker

- [x] 2.1 Add the picker to the controls with names, purposes, counts and the hidden-node line, keep the chosen role and its count visible when the controls are closed, and compute visibility once per graph version and config, one role at a time. After an edit, evaluate only the chosen role, and verify that with a count of evaluations. Annotate `[[openspec:graph-view#Role picker]]` and `[[openspec:graph-view#Chosen role stays visible]]`. Verify with tests for their five scenarios in `packages/plugin/test/view.test.ts`.
- [x] 2.2 Run role queries with a limit of one second for each role, list unusable roles with their reason and handle a chosen role that disappears. Annotate `[[openspec:graph-view#Roles that cannot be used]]`. Verify with tests for its four scenarios, the slow one with a fake clock.
- [x] 2.3 In a copy of the example vault outside the repository, declare one role over `Person` and `Company` notes. Verify in a live vault that the count beside it equals `MATCH (n) WHERE n:Person OR n:Company RETURN count(n)`. The example vault itself gets no `.tg/` folder, since that would make it a project root without docs and break `tg` commands started there. (Checked by a test over the example vault's notes in `packages/plugin/test/example-vault.test.ts`, not in a running Obsidian.)

## 3. Docs

- [x] 3.1 Add a `### Roles in the Graph view` section under [[visualization#Graph view filters]], record decisions 4 and 7 of the design as typed `Decision` sections, and add the test specs to `lat.md/tests/graph-view.md`. Document the picker in `site/docs.html`. Verify with `tg check`, `lat check` and `tg ontology check`.

## 4. Integration

- [x] 4.1 Run `npm run verify`, `tg check`, `lat check`, `tg ontology check` and `tg trace graph-view --gaps` with the local build, and close every gap this change opened.
