# Tasks

## 1. Read guard

- [x] 1.1 Pass the role name to `guardReason`, block its excluded folders in every project of the call, and block when the role is unknown or broken. Keep the annotation `@tg: implements:: [[openspec:tg-agent-integration#Role read guard]]`. Verify with the tests in 1.2.
- [x] 1.2 Write tests in `packages/cli/test/role-agent.test.ts` for the two new scenarios, each with its `@tg: verifies::` comment, including another case of the folder's name, a symlink into it, a worktree, and a draft that stays readable. Verify that they fail before 1.1.

## 2. Spec ids in refs and expand

- [x] 2.1 Accept spec ids in `refs` and `expand` in `packages/cli/src/commands/read.mts`. Annotate `[[openspec:tg-check#Refs and expand]]` and `[[openspec:tg-agent-integration#Role requirement lookup]]`. Verify with the tests in 2.2.
- [x] 2.2 Write tests in `packages/cli/test/check.test.ts` and `packages/cli/test/role-mcp.test.ts` for the four new scenarios and for `Unknown ref`, each with its `@tg: verifies::` comment. Verify that they fail before 2.1.

## 3. Roles of this repository

- [x] 3.1 Change `reviewer` and `security` in `.tg/config.json` as the proposal says. Verify that `tg role list` shows requirements for both, within budget, and that `tg ontology check` passes.

## 4. Docs

- [x] 4.1 Update the Roles sections of `lat.md/cli.md`, the test specs in `lat.md/tests/tg-roles.md` and `tg-check.md`, `site/docs.html` and `packages/cli/README.md`. Verify with `tg check`, `lat check` and `tg ontology check`.

## 5. Integration

- [x] 5.1 Run `npm run verify`, `tg check`, `lat check`, `tg ontology check` and `tg trace tg-agent-integration tg-check --gaps` with the local build, and close every gap this change opened.
