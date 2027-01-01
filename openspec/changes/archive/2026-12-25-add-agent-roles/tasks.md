# Tasks

## 1. Role config (core)

- [x] 1.1 Add `RoleConfig` and `checkRole` in `packages/core/src/roles/role.ts`, and `roles` to `TgConfig`, `checkConfig` and `TgConfigPatch`, with `roleErrors` beside `error`. An unknown or invalid key drops the whole role. Annotate `@tg: implements:: [[openspec:tg-roles#Role declaration]]` and `[[openspec:tg-roles#Broken role is unusable]]`. Verify with the tests in 1.3.
- [x] 1.2 Regenerate `spec/tg-config.schema.json` with `npm run build:config-schema`, and add `roles` to `CONFIG_KEYS` in `packages/cli/src/config.mts`, saying that a role is not access control. Verify that `tg help config-file` lists `roles`.
- [x] 1.3 Write tests in `packages/core/test/roles-config.test.ts` with `@tg: verifies::` directly above each `it(` for `[[openspec:tg-roles#Role declaration#Minimal role]]` and `#Config schema describes roles`, and test in core that a misspelt key drops the role and keeps the others, and that a `roles` value that is not an object is an error. Verify with `npx vitest run packages/core/test/roles-config.test.ts`.

## 2. Visibility and redaction (core)

- [x] 2.1 Implement `roleVisibility` in `packages/core/src/roles/visibility.ts`: run the queries on `BuiltinEngine`, collect nodes from nodes, paths and lists, map elements to their section, then apply folders, types with subtypes, and `contains`. Annotate `[[openspec:tg-roles#Role selection]]`, `[[openspec:tg-roles#Role exclusion]]` and `[[openspec:tg-roles#Code stays visible]]`. Verify with the tests in 2.3.
- [x] 2.2 Implement `markerOf` and `redactLinks` in `packages/core/src/roles/redact.ts`. Annotate `[[openspec:tg-roles#Hidden content appearance]]`, `[[openspec:tg-roles#Ids of visible nodes]]` and `[[openspec:tg-roles#Hidden links in visible text]]`. Verify with the tests in 2.3.
- [x] 2.3 Write tests in `packages/core/test/roles.test.ts`, one per scenario of the six requirements in 2.1 and 2.2, each with its `@tg: verifies::` comment. Add one for a node with two labels of which one is excluded, and one on a graph of notes without `Section` labels. Verify with `npx vitest run packages/core/test/roles.test.ts`.

- [x] 2.4 Give the full text of a requirement and of a scenario from the spec index, for every framework, without changing the `text` property in the graph. Verify with tests in `packages/core/test/roles.test.ts` on an OpenSpec scenario with steps, a requirement of two paragraphs and one Spec Kit or Kiro scenario.

## 3. The `tg role` command

- [x] 3.1 Add `packages/cli/src/commands/role.mts` with `list` and `show`, both with `--json`. Annotate `[[openspec:tg-roles#Role listing]]` and `[[openspec:tg-roles#Role preview]]`. Verify with the tests in 3.4.
- [x] 3.2 Add `show --content`, with the header line `tg context` uses. Annotate `[[openspec:tg-roles#Role content]]`. Then add `--subject`, annotated `[[openspec:tg-roles#Review subject]]`. Verify with the tests in 3.4.
- [x] 3.3 Add `resolve`. Annotate `[[openspec:tg-roles#Marker resolution]]`. Verify with the tests in 3.4.
- [x] 3.4 Write tests in `packages/cli/test/roles.test.ts`, one per scenario of these five requirements and of `[[openspec:tg-roles#Broken role is unusable]]`, each with its `@tg: verifies::` comment. The content test plants a unique word in the title and one in the text of an excluded and of an unselected section: no word of the excluded one may occur, and the unselected title may occur only inside the id of a section below it. Verify with `npx vitest run packages/cli/test/roles.test.ts`.
- [x] 3.5 Add the command to the CLI reference in `site/docs.html` and to `packages/cli/README.md`. Verify that the documented commands run as written.

## 4. Ontology check

- [x] 4.1 Implement `queryNames` in `packages/core/src/roles/names.ts` and the three findings in `packages/cli/src/commands/ontology.mts`, with their codes in `diagnostics.mts`. Take aliases, inverse names and framework labels as known. Annotate `[[openspec:tg-roles#Roles checked against the ontology]]`. Verify with the tests in 4.2.
- [x] 4.2 Write tests in `packages/cli/test/roles.test.ts` for its four scenarios, and for `--ignore role-empty`. Verify with `npx vitest run packages/cli/test/roles.test.ts`.

## 5. Docs

- [x] 5.1 Add a `## Roles` section to `lat.md/cli.md` and list `tg-roles` in the file's `openspec:` frontmatter. Record decisions 1, 3, 6 and 9 of the design as sections of a file typed `Decision`, with `motivated_by::` edges; decision 6 to `[[architecture#Source of truth]]`. Say plainly that a role is not access control, and show the `coalesce` form for properties that may be unset. Verify with `tg check`, `lat check` and `tg ontology check`.
- [x] 5.2 Add `lat.md/tests/tg-roles.md`, typed `Scenario` with `require-code-mention`, and link it from `lat.md/tests/tests.md`. Verify with `tg check`.
- [x] 5.3 Declare the roles `reviewer`, `security` and `qa` in this repository's `.tg/config.json`. Verify that `tg role list` shows all three with a non-zero count, that `qa` prints scenario steps, and that `tg ontology check` passes.

## 6. Experiment

- [x] 6.1 Write the protocol in `docs/research/roles-experiment.md` before running anything. Verify that a reader could repeat all 27 reviews from it. It fixes:
  - **Drafts:** three archived changes, each on a checkout of the commit before its docs landed, so the docs do not describe the result: `add-tg-context` (48c8f57), `add-session-harvest` (7825d62) and `add-owl-export` (38576f7).
  - **Copies:** each holds the draft as its only active change, taken from the archive, and only the docs files and capabilities the draft touches or links to, so every arm fits the context. The rule a flaw contradicts is added to each as a `Constraint` section, in every arm: 48c8f57 and 38576f7 have none, and 7825d62 has only rules about OWL.
  - **Flaws:** three in each draft: a missing reason, a contradiction with a Constraint and an unstated assumption. Each can be found from the draft and content that all three arms see.
  - **Arms:** `full` (nothing hidden), `marker` (the type Decision excluded), and `selected` (Constraints, what they constrain and the touched requirements, with `marker`). There is no `silent` arm: its prompts differ from those of `marker` by one or two lines, so a difference would be chance.
  - **Runs:** three fresh agents for each draft and arm, with one model, one prompt and no other access to the docs.
  - **Scoring:** against the list of flaws, by someone who does not see the arm, with markers replaced by a neutral word.
- [x] 6.2 In the same file, fix the rule before the first run, out of 27 planted flaws an arm (3 drafts, 3 flaws, 3 runs). Verify with the file's commit date.
  - **Hiding ships** when `marker` finds at least 4 more than `full` with no more false findings. The default of `outside` stays `marker`; the experiment does not test it.
  - **Selecting ships** when `selected` finds at most 2 fewer than `full` with no more false findings, from at most half the tokens.
  - **Neither:** `add-role-mcp` stops.
- [x] 6.3 Run the reviews with `tg role show --content --subject`. Verify that 27 outputs are kept, each with its token count.
- [x] 6.4 Record flaws found, false findings, tokens and markers resolved for each review, and state which kinds of role `add-role-mcp` ships. Verify that the result is linked from [[roadmap#Roadmap#Roles for agents]].

## 7. Integration

- [x] 7.1 Run `npm run verify`, `tg check`, `lat check`, `tg ontology check` and `tg trace tg-roles --gaps` with the local build, and close every gap.
