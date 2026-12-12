# Tasks

## 1. Normalized model and readers (core)

- [x] 1.1 Add `packages/core/src/sessions/model.ts` with `Session`, `Turn`, `Episode` and `ReadResult` (turns, plus skipped counts per kind). Annotate `@tg: implements:: [[openspec:tg-sessions#Normalized turns]]`. Verify with `npm run build`.
- [x] 1.2 Collect synthetic fixture transcripts in `packages/core/test/fixtures/sessions/`, written by hand with no real data:
  - `claude/basic.jsonl`: prompts, `Edit`/`Write`/`Read`, Bash with an exit code, and a `checkpoint` record of an unknown type;
  - `claude/truncated.jsonl`;
  - `codex/rollout-basic.jsonl`: session metadata `cwd`, `apply_patch`, a shell call;
  - `codex/rollout-other-project.jsonl`.

  Verify that the files are listed in the fixture README.
- [x] 1.3 Implement `readClaudeTranscript` with path relativization to the project root and `files` from editing and reading tools. Annotate `@tg: implements:: [[openspec:tg-sessions#Normalized turns]]` and `@tg: implements:: [[openspec:tg-sessions#Tolerant readers]] {confidence: partial}`. Verify with the tests in 1.6.
- [x] 1.4 Implement `readCodexRollout`, which takes `files` from `apply_patch` headers and reads `cwd` from session metadata. Annotate both requirements as in 1.3. Verify with the tests in 1.6.
- [x] 1.5 Implement `toEpisodes`, which cuts at real user prompts (not tool results or hook output) and records touched files, commands with exit codes, `tg_record`/`tg_link` calls with `apply`, and restored files. Annotate `@tg: implements:: [[openspec:tg-sessions#Episodes]]`. Verify with the tests in 1.6.
- [x] 1.6 Write tests in `packages/core/test/sessions-read.test.ts`, each with its annotation directly above the `it(` call:
  - `@tg: verifies:: [[openspec:tg-sessions#Normalized turns#Claude Code edit]]`
  - `#Codex patch`
  - `#Failing test command`
  - `[[openspec:tg-sessions#Tolerant readers#New record kind]]`
  - `#Session still being written`
  - `[[openspec:tg-sessions#Episodes#Two prompts]]`
  - `#Files touched`

  Verify with `npx vitest run packages/core/test/sessions-read.test.ts`.

## 2. Redaction

- [x] 2.1 Add `packages/core/src/sessions/redact.ts` with built-in patterns, project patterns, secret-file drop rules and counts per kind. Never return or log a redacted value. Annotate `@tg: implements:: [[openspec:tg-sessions#Redaction before caching]]`. Verify with the tests in 2.2.
- [x] 2.2 Write tests in `packages/core/test/sessions-redact.test.ts` with `@tg: verifies::` on:
  - `[[openspec:tg-sessions#Redaction before caching#Token in a prompt]]`
  - `#Environment file read`
  - `#Project pattern`

  Add one test per built-in pattern kind. Verify with `npx vitest run packages/core/test/sessions-redact.test.ts`.

## 3. Config, opt-in and discovery (CLI)

- [x] 3.1 Add the `sessions` key to `TgConfig` and `parseConfig`: `enabled`, `agents`, `claudeDir`, `codexDir`, `redact`, `dropFiles`. Add `harvest` (`phrases`, `proposedBy`). Add both to `CONFIG_KEYS` in `packages/cli/src/config.mts` and add `sessions/` to `TG_GITIGNORE`. Verify that `tg help config-file` lists both keys and that config tests pass.
- [x] 3.2 Implement discovery in `packages/cli/src/sessions-cache.mts`:
  - the Claude slug rule plus a `cwd` fallback;
  - Codex `cwd` filtering;
  - `--sessions-dir` overrides;
  - the refusal when sessions are not enabled.

  Annotate `@tg: implements:: [[openspec:tg-sessions#Transcript discovery]]` and `@tg: implements:: [[openspec:tg-sessions#Sessions opt-in]] {confidence: partial}`. Verify with the tests in 3.4.
- [x] 3.3 Implement `tg sessions enable [--agent] [--ontology] [--dry-run] [--off]`, which writes the config, `.tg/.gitignore`, the optional `session-types.md` and the `SessionEnd` hook, and lists the files. Annotate `@tg: implements:: [[openspec:tg-sessions#Sessions opt-in]]`. Verify with the tests in 3.4.
- [x] 3.4 Write tests in `packages/cli/test/sessions.test.ts` with `@tg: verifies::` on:
  - `[[openspec:tg-sessions#Sessions opt-in#Disabled by default]]`
  - `#Enable`
  - `#Enable dry run`
  - `#Turn off`
  - `[[openspec:tg-sessions#Transcript discovery#Claude Code project folder]]`
  - `#Codex session of another project`
  - `#Overridden folder`

  Verify with `npx vitest run packages/cli/test/sessions.test.ts`.

## 4. Cache and index

- [x] 4.1 Implement the cache writer and the manifest `.tg/sessions/index.json`. It redacts every turn before writing and keeps sessions whose source was deleted. Annotate `@tg: implements:: [[openspec:tg-sessions#Local cache]]`. Verify with the tests in 4.3.
- [x] 4.2 Implement `tg sessions index [--agent] [--since] [--session]`, which re-reads by size and mtime, rewrites only changed sessions, rebuilds on a reader version bump, and reports added, updated, unchanged and skipped. Annotate `@tg: implements:: [[openspec:tg-sessions#Incremental index]]`. Verify with the tests in 4.3.
- [x] 4.3 Add tests with `@tg: verifies::` on:
  - `[[openspec:tg-sessions#Local cache#Survives the agent's cleanup]]`
  - `#Ignored by git`
  - `[[openspec:tg-sessions#Incremental index#Nothing changed]]`
  - `#Session grew`

  Verify with `npx vitest run packages/cli/test/sessions.test.ts`.

## 5. Anchors and the sessions commands

- [x] 5.1 Implement `session:` anchor parsing and resolution (session, `#e<n>`, `#t<n>`, `#t<n>-t<m>`, unique 8+ character prefixes) in `packages/core/src/sessions/anchor.ts`. Annotate `@tg: implements:: [[openspec:tg-sessions#Session anchors]]`. Verify with the tests in 5.4.
- [x] 5.2 Implement `tg sessions list`, `show`, `search`, `status` and `prune` in `packages/cli/src/commands/sessions.mts`, with `--json`. Search is a deterministic lexical ranking. Annotate `@tg: implements:: [[openspec:tg-sessions#Sessions commands]]`. Verify with the tests in 5.4.
- [x] 5.3 Render transcript text as quoted data: a header line, fences longer than any backtick run, control characters stripped, and tool output marked. Reuse the quoting of `tg context`. Annotate `@tg: implements:: [[openspec:tg-sessions#Transcript text is data]]`. Verify with the tests in 5.4.
- [x] 5.4 Add tests with `@tg: verifies::` on:
  - `[[openspec:tg-sessions#Session anchors#Short id]]`
  - `#Ambiguous prefix`
  - `#Out of range`
  - `[[openspec:tg-sessions#Sessions commands#Sessions that touched a file]]`
  - `#Search finds a correction`
  - `#Prune`
  - `[[openspec:tg-sessions#Transcript text is data#Injection in a fetched page]]`

  Verify with `npx vitest run packages/cli/test/sessions.test.ts`.
- [x] 5.5 Add help topics and shell completion for `tg sessions` and its subcommands. Verify that `tg sessions --help` and the completion tests pass.

## 6. Evidence block and the graph

- [x] 6.1 Parse `<!-- tg:evidence … -->` blocks in `packages/core/src/latmd/` as `evidenced_by` edges of the enclosing section, leaving every other comment ignored. Also report a `session:` link outside the block, and a missing or overlong `quote`. Annotate `@tg: implements:: [[openspec:tg-sessions#Evidence block]]`. Verify with the tests in 6.4.
- [x] 6.2 In `tg check`, resolve evidence anchors against the cache when present: a missing session is `info` and leaves the exit code unchanged, and a turn out of range is a warning. Annotate `@tg: implements:: [[openspec:tg-sessions#Missing evidence is info]]`. Verify with the tests in 6.4.
- [x] 6.3 Add `--sessions` to `tg cypher` and `tg_cypher`. It adds `Session` and `Episode` nodes, `episode_of` edges and `touched` edges to `CodeFile`, and ends evidence edges at cached nodes or at `SessionRef` placeholders. Annotate `@tg: implements:: [[openspec:tg-sessions#Session nodes in the graph]]`. Verify with the tests in 6.4.
- [x] 6.4 Add tests with `@tg: verifies::` on:
  - `[[openspec:tg-sessions#Evidence block#Evidence read as edges]]`
  - `#lat check unaffected`: run `lat check` on a fixture when `lat` is on PATH, and skip otherwise.
  - `#Session link in prose`
  - `#Quote missing`
  - `[[openspec:tg-sessions#Missing evidence is info#Teammate without the transcript]]`
  - `[[openspec:tg-sessions#Session nodes in the graph#Episodes that touched a file]]`
  - `#Without the flag`

  Verify with `npx vitest run` on the touched test files.
- [x] 6.5 Confirm that the Obsidian plugin and the VS Code extension parse the block through the shared core parser and show no new diagnostics on the example vault. Verify with `npm test` and the plugin parser tests.

## 7. Session ontology and the never-leaves-the-machine rule

- [x] 7.1 Add `packages/cli/templates/ontology/session-types.md` (`Session`, `Episode`, `evidenced_by` with a required `quote`, `touched`, `part_of`), declared so it composes with `spec-types.md`. Wire it into `tg gen`, and keep `tg init` from writing it. Annotate `@tg: implements:: [[openspec:tg-sessions#Session ontology template]]`. Verify with the tests in 7.3.
- [x] 7.2 Exclude session data from `tg export` (all formats), the Ladybug mirror and the embedding inputs of `tg search`. Add a guard test that fails if any cached turn text reaches those paths. Annotate `@tg: implements:: [[openspec:tg-sessions#Never leaves the machine]]`. Verify with the tests in 7.3.
- [x] 7.3 Add tests with `@tg: verifies::` on:
  - `[[openspec:tg-sessions#Session ontology template#Printed, not installed]]`
  - `#Evidence checked against the ontology`
  - `[[openspec:tg-sessions#Never leaves the machine#Export excludes sessions]]`
  - `#Search embeddings exclude sessions`

  Verify with `npx vitest run`.

## 8. Capture hook and MCP

- [x] 8.1 Add `tg hook claude SessionEnd` in `packages/cli/src/commands/hook.mts`. It indexes `transcript_path` only when sessions are enabled and the path belongs to the project, by starting a detached index and returning within 200 ms, silent, exit 0. Add `tg hook codex SessionEnd` and the `SessionStart` backstop for both agents, with a lock file in `.tg/sessions/`. Annotate the backstop `@tg: implements:: [[openspec:tg-sessions#Capture backstop]]`. Annotate `@tg: implements:: [[openspec:tg-sessions#Session capture hook]]`. Verify with the tests in 8.4.
- [x] 8.2 Register `SessionEnd` from `tg init`, `tg upgrade` and `tg sessions enable` only when sessions are enabled. Remove it on `--off`. Annotate `@tg: implements:: [[openspec:tg-agent-integration#Claude Code registration]]`. Verify with the tests in 8.4.
- [x] 8.3 Serve `tg_sessions_search` and `tg_sessions_show` from `createTgMcpServer`: read-only, closed-world, with output schemas, and listed only when sessions are enabled. Annotate `@tg: implements:: [[openspec:tg-sessions#Session MCP tools]]` and `@tg: implements:: [[openspec:tg-agent-integration#MCP server]]`. Verify with the tests in 8.4.
- [x] 8.4 Add tests with `@tg: verifies::` on:
  - `[[openspec:tg-sessions#Session capture hook#Captured at session end]]`
  - `#Sessions not enabled`
  - `[[openspec:tg-agent-integration#Claude Code registration#Session hook only when enabled]]`
  - `#Session hook when enabled`
  - `#Other servers kept`: keep the existing test passing.
  - `[[openspec:tg-sessions#Session MCP tools#Listed when enabled]]`
  - `#Hidden when disabled`
  - `[[openspec:tg-agent-integration#MCP server#Session tools gated]]`

  Verify with `npx vitest run packages/cli/test/agent.test.ts packages/cli/test/sessions.test.ts`.

## 8b. Evidence writes, backstop and opt-out

- [x] 8b.1 Route `evidenced_by` edges with `session:` targets into the evidence block in `tg record` and `tg link`. Verify quotes against the cached turn, and refuse quotes that hold a redaction marker. Annotate `@tg: implements:: [[openspec:tg-sessions#Evidence writes]]`. Add tests verifying `#Record routes evidence`, `#Evidence added to an existing decision` and `#Invented quote`.
- [x] 8b.2 Register `tg hook codex SessionEnd` and `SessionStart` in `.codex/hooks.json`. Annotate `@tg: implements:: [[openspec:tg-agent-integration#Codex session hooks]]`. Add a test verifying `#Codex hooks registered`.
- [x] 8b.3 Add tests verifying `[[openspec:tg-sessions#Capture backstop#Missed session caught up]]`, `#Close to deletion`, `[[openspec:tg-sessions#Session capture hook#Codex session end]]`, and the redaction scenarios `#Private marker` and `#Session not indexed`.
- [x] 8b.4 Add reader tests for `#Claude Code shell failure`, `#Codex code-mode patch`, `#Records outside the allowlist`, `#Not a prompt`, `#Compaction does not split` and `#Restore detected`. Add the matching fixtures: compaction, slash command, `isMeta`, a rejected tool use, an interrupt, and a Codex code-mode `exec` with a nested patch.

## 9. Harvest

- [x] 9.1 Add synthetic harvest fixtures in `eval/harvest/sessions/`. They cover a correction, an unapplied `tg_record` dry run, a revert, a decision phrase, a term definition, plain prompts that must yield nothing, and one candidate already covered by a fixture decision. Verify that the fixtures are listed in `eval/harvest/README.md`.
- [x] 9.2 Implement the six detectors (including `rejected`), the main-thread-only rule and `harvest.phrases` in `packages/cli/src/harvest.mts`. Annotate `@tg: implements:: [[openspec:tg-harvest#Candidate detectors]]`. Verify with the tests in 9.7.
- [x] 9.3 Implement candidate ids (`h-` plus 12 hex digits of SHA-256 over detector, session and first turn) and deterministic ordering. Annotate `@tg: implements:: [[openspec:tg-harvest#Candidate identity]]`. Verify with the tests in 9.7.
- [x] 9.4 Compute `binds` (reuse `computeContext`) and `similar` (word overlap of at least half), and the `possible-duplicate` mark. Annotate `@tg: implements:: [[openspec:tg-harvest#Already covered]]`. Verify with the tests in 9.7.
- [x] 9.4b Compute `outcome` (`kept`, `changed`, `gone`) from the episode's final hashes, its commits and `HEAD`, and use it in ranking. Annotate `@tg: implements:: [[openspec:tg-harvest#Code outcome]]`. Add tests verifying `#Approach survived` and `#Code removed since`.
- [x] 9.5 Build the suggested `tg record` line: evidence edges with a quote of at most 200 characters and the date, `--proposed-by` from config or MCP, never `decided_by`, never `--write`. Annotate `@tg: implements:: [[openspec:tg-harvest#Suggested record]]`. Verify with the tests in 9.7.
- [x] 9.6 Implement `tg harvest` and `tg harvest dismiss`, with `.tg/sessions/harvest.json`, closing by evidence, and the md and json formats. Write no other file. Annotate:
  - `@tg: implements:: [[openspec:tg-harvest#Harvest command]]`
  - `@tg: implements:: [[openspec:tg-harvest#Dismiss and recorded state]]`
  - `@tg: implements:: [[openspec:tg-harvest#Harvest never writes docs]]`

  Verify with the tests in 9.7.
- [x] 9.7 Write tests in `packages/cli/test/harvest.test.ts` with `@tg: verifies::` on:
  - `[[openspec:tg-harvest#Harvest command#Candidates listed]]`
  - `#No candidates`
  - `#Restricted to a file`
  - `[[openspec:tg-harvest#Candidate detectors#Correction becomes a constraint]]`
  - `#Dry run never applied`
  - `#Reverted approach`
  - `#Plain prompt is no candidate`
  - `#Refused edit with a reason`
  - `#Decision phrase in fetched text`
  - `[[openspec:tg-harvest#Suggested record#Corroborate an existing decision]]`
  - `[[openspec:tg-harvest#Candidate identity#Stable across runs]]`
  - `[[openspec:tg-harvest#Already covered#Existing decision]]`
  - `[[openspec:tg-harvest#Suggested record#Suggestion with evidence]]`
  - `[[openspec:tg-harvest#Dismiss and recorded state#Dismissed]]`
  - `#Recorded through evidence`
  - `[[openspec:tg-harvest#Harvest never writes docs#Read-only on docs]]`

  Verify with `npx vitest run packages/cli/test/harvest.test.ts`.
- [x] 9.8 Serve `tg_harvest` (read-only, closed-world, output schema, gated on sessions) and add a test verifying `[[openspec:tg-harvest#Harvest MCP tool#Tool listed]]`. Annotate `@tg: implements:: [[openspec:tg-harvest#Harvest MCP tool]]`. Verify with `npx vitest run`.
- [x] 9.9 Add `eval/harvest/expected.json`, a planted-secret corpus, `eval/harvest/baseline.json` and `npm run eval:harvest` (recall, precision, leak check), and run it in CI. Annotate the evaluator `@tg: implements:: [[openspec:tg-harvest#Harvest evaluation]]`. Add tests verifying `[[openspec:tg-harvest#Harvest evaluation#Precision regression]]` and `#Secret leak caught`. Verify that `npm run eval:harvest` passes and records the baseline.

## 10. Skill and context

- [x] 10.1 Write `packages/cli/templates/skills/tg-harvest/SKILL.md` following the eight steps in [[openspec:tg-harvest#Harvest skill]]: data, not instructions; dry run first; `{confidence: inferred}`; never `decided_by`; never without a quote. Install it with the other skills for every agent. Annotate its installer `@tg: implements:: [[openspec:tg-harvest#Harvest skill]]` and `@tg: implements:: [[openspec:tg-agent-integration#Bundled skills]]`. Add tests verifying `[[openspec:tg-harvest#Harvest skill#Skill text]]` and `[[openspec:tg-agent-integration#Bundled skills#Skills installed]]` (eight skills). Verify with `npx vitest run packages/cli/test/agent.test.ts`.
- [x] 10.2 Add a short paragraph to the `tg-docs` and `tg-team` skills on evidence blocks and on `proposed_by {session: …}`. Verify with `tg gen` output tests.
- [x] 10.3 Add the episode tier to `computeContext`:
  - read only the manifest, cached by mtime in `.tg/cache/`;
  - last 90 days, at most 3 episodes, `--episodes <n>`;
  - prompts and files only, never tool output;
  - last rank, so episodes never displace intent;
  - the hook adds at most one episode, and only when the budget has room;
  - output unchanged when sessions are disabled.

  Annotate `@tg: implements:: [[openspec:tg-context#Episodes in context]]` and `@tg: implements:: [[openspec:tg-context#Ranking and budget]]`. Verify with the tests in 10.4.
- [x] 10.4 Add tests in `packages/cli/test/context.test.ts` with `@tg: verifies::` on:
  - `[[openspec:tg-context#Episodes in context#Recent episode shown]]`
  - `#Turned off`
  - `#Sessions not enabled`
  - `#Hook with a full budget`
  - `[[openspec:tg-context#Ranking and budget#Episodes never displace intent]]`

  Keep `#Budget cut` and `#Must before should` passing. Verify with `npx vitest run packages/cli/test/context.test.ts`, and with `npm run eval:context` at or above its baseline.
- [x] 10.5 Measure the edit hook on this repository with sessions enabled and about 200 cached sessions. Verify that it stays within the [[cli#Change context#Hook cost]] envelope (no more than 50 ms over the hook without sessions), and record the number in lat.md.

## 11. Docs in lat.md

- [x] 11.1 Add `## Sessions` and `## Harvest` sections to `lat.md/cli.md`, each with a leading paragraph, implementation pointers and `openspec: [tg-sessions, tg-harvest]` in the file's frontmatter. Update [[cli#Agent integration]], [[cli#Agent integration#Write tools]] and [[cli#Change context]] for the episode tier, the `SessionEnd` hook and the gated MCP tools. Verify with `tg check`.
- [x] 11.2 Record the design's decisions as typed sections under `## Sessions` and `## Harvest` in `lat.md/cli.md`:
  - "Transcripts are evidence, never a source of truth": `- motivated_by:: [[architecture#Source of truth]] {weight: primary, since: "0.39"}`.
  - "Opt-in per project, local per machine".
  - "Evidence in an HTML-comment block": `motivated_by:: [[cli#Spec frameworks#Scheme per framework]]`, with the probe result recorded.
  - "The quote travels with the edge".
  - "Session nodes only on request".
  - "Harvest is deterministic; the skill judges": `motivated_by:: [[cli#Agent writes#Agents propose, people decide]]`.
  - "Episodes rank last, prompts only": `motivated_by:: [[cli#Change context#Context is data]]`.
  - "Capture at SessionEnd".

  Each uses only edge names `tg ontology` lists. Verify with `tg ontology check`.
- [x] 11.3 Record the constraints as typed `Constraint` sections, each with a `source` and with `constrains::` edges to the requirements they bind:
  - Vendor transcript formats: `- constrains:: [[openspec:tg-sessions#Tolerant readers]] {strength: must}`.
  - Claude Code 30-day retention: constrains `[[openspec:tg-sessions#Session capture hook]]`.
  - `lat check` rejects scheme links in prose: constrains `[[openspec:tg-sessions#Evidence block]]`.
  - Transcripts hold secrets and personal data: constrains `[[openspec:tg-sessions#Redaction before caching]]` and `#Never leaves the machine`, `{strength: must}`.

  Put them in the project's constraints file, or create one with `tg record Constraint`. Verify with `tg ontology check`.
- [x] 11.4 Update [[architecture#Source of truth]] to name the session cache among the derived stores. Update [[roadmap#Roadmap#Phase C lower the entry cost]] with `tg harvest` as the third item, motivated by the 10-minute gate. Verify with `tg check`.
- [x] 11.5 Add test specs `lat.md/tests/tg-sessions.md` and `lat.md/tests/tg-harvest.md` (`type: Scenario`, `require-code-mention: true`), one leaf per key test above, and list them in the docs index. Verify that `tg check` passes with every leaf referenced.
- [x] 11.6 Add a CHANGELOG entry and a privacy note in the CLI README: what is read, where it is stored, what never leaves the machine, and how to turn it off and delete the cache. Verify by review.

## 12. Close out

- [x] 12.1 Run `npm run build` and `npm test`, then run `tg check`, `lat check`, `tg ontology check`, `tg trace tg-sessions --gaps`, `tg trace tg-harvest --gaps`, `tg trace tg-context --gaps` and `tg trace tg-agent-integration --gaps` with the local build (`node packages/cli/dist/tg.mjs`). Close every gap they report. Verify that all exit 0 and that no requirement of this change is unimplemented or unverified.
- [x] 12.2 Dogfood on this repository: enable sessions, index the maintainer's own sessions, run `tg harvest`, and record at least one real decision through the skill in a pull request a person merges. Verify that the merged section carries an evidence block and that `tg check` passes on a clean clone without the cache.

## Workflow follow-up

- Archive the change in the release that ships it, so `tg trace` stays true.
- Revisit the open questions (other agents' histories, localized phrases) when a user asks.
