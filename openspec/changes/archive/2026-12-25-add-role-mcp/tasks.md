# Tasks

## 1. Gate

- [x] 1.1 Read the result in `docs/research/roles-experiment.md`. If neither kind passed, stop and archive the change without its specs. If only selecting passed, make the server refuse a role without `select`; if only hiding passed, make it refuse one with `select`. Update the spec first in both cases. Verify that the outcome is recorded in [[roadmap#Roadmap#Roles for agents]].

## 2. Role in the commands

- [x] 2.1 Add the optional `role` to `Io` and make a command that does not support roles fail when one is set. Verify with a test that runs `check` with a role.
- [x] 2.2 Implement `limitGraph` in `packages/core/src/roles/limit.ts` and use it in `cypher`. Annotate `[[openspec:tg-agent-integration#Role graph queries]]`. Redact links in the text properties of visible nodes. Verify with core tests for its three scenarios and for edge properties at a hidden node.
- [x] 2.3 Accept spec ids in `section` and `locate`, using the full text from `add-agent-roles`. Annotate `[[openspec:tg-check#Spec ids in locate and section]]`. Verify with tests in `packages/cli/test/check.test.ts` for its five scenarios, and that the existing tests of both commands pass unchanged.
- [x] 2.4 Limit `locate`, `section`, `refs`, `expand` and `search`, in text and JSON output, and add the list of visible requirements and scenarios to `search` behind a role. Annotate `[[openspec:tg-agent-integration#Role results]]` and `[[openspec:tg-agent-integration#Role requirement lookup]]`. Verify with tests for their four scenarios.
- [x] 2.5 Embed all sections and rank the visible ones. Annotate `[[openspec:tg-agent-integration#Role search cache]]`. Verify with a test that compares the cache before and after, using a fake embedding provider.
- [x] 2.6 Refuse a hidden target in `context`, and limit its result after the walk, including `of`, `supersededBy`, `path`, `targets` and omitted items, with the budget cap and without episodes. Annotate `[[openspec:tg-agent-integration#Role context]]`. Verify with tests for its four scenarios.

## 3. Role server

- [x] 3.1 Add `--role` to `tg mcp`, with the refusals, the eight tools, `tg_ontology` without `check`, and the instructions. Annotate `[[openspec:tg-agent-integration#Role server]]`, `[[openspec:tg-agent-integration#Role ontology listing]]` and `[[openspec:tg-agent-integration#Role server start]]`. Verify with tests over an in-memory MCP client for their seven scenarios.
- [x] 3.2 Keep the role view between calls and rebuild it when a file changed. Verify with a test that counts graph builds over ten calls and one edit, and measure that a second `tg_section` call on this repository takes under 500 ms.
- [x] 3.3 Write the leak test of the design: a unique word in the title and text of a hidden section, all eight tools, each value of `outside`, exact and fuzzy queries, JSON and text. Do it for an excluded and for an unselected section. With `title`, only an unselected title may appear; otherwise it may appear only inside the id of a section below it. Verify with `npx vitest run packages/cli/test/role-mcp.test.ts`.

## 4. Claude Code

- [x] 4.1 Add the read guard to `packages/cli/src/commands/hook.mts`, resolving paths before comparing them. Annotate `[[openspec:tg-agent-integration#Role read guard]]` and `[[openspec:tg-agent-integration#Draft readable behind a role]]`. Verify with tests for their six scenarios, a symlink into the docs folder, a symlink from an active change into the docs folder, `openspec/changes/<active>/../archive`, and a docs folder named `tg.md`.
- [x] 4.2 Add `tg role agent` with `--write`. Annotate `[[openspec:tg-agent-integration#Role agent file]]`. Verify with tests for its three scenarios and by parsing the file's frontmatter.
- [x] 4.3 Try the file in a trusted folder with the current Claude Code. Verify that the agent lists only its allowed tools, that `Read` on a docs file is blocked and on an active change's `design.md` is allowed, and that `CLAUDE.md` is not in its context. Record the version and the result in `lat.md/cli.md`.

## 5. Docs

- [x] 5.1 Extend the `## Roles` section of `lat.md/cli.md`, and [[cli#Agent integration]] and [[cli#Change context]] where they describe the server. Record decisions 1, 2, 5, 8 and 9 of the design as typed `Decision` sections, and the three Claude Code rules of the proposal as `Constraint` sections with `source` and `constrains::` edges. Verify with `tg check`, `lat check` and `tg ontology check`.
- [x] 5.2 Add the test specs to `lat.md/tests/tg-roles.md`, and put a `@tg: verifies::` comment for its scenario directly above each test of groups 2 to 4. Verify with `tg check`.
- [x] 5.3 Document `tg mcp --role`, `tg role agent` and spec ids in `tg section` in `site/docs.html` and `packages/cli/README.md`, saying that a role is not access control. Verify that the documented commands run as written.

## 6. Integration

- [x] 6.1 Run `npm run verify`, `tg check`, `lat check`, `tg ontology check` and `tg trace tg-agent-integration tg-check --gaps` with the local build, and close every gap this change opened.
