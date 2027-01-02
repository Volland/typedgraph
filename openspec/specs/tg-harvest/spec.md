# tg-harvest Specification

## Purpose

Finds the decisions, constraints and concepts made in past agent sessions that the docs do not yet hold, and hands them to an agent or a person as cited candidates to propose through `tg record`, so memory is captured without any write bypassing review.

## Requirements

### Requirement: Harvest command
The system SHALL provide `tg harvest [--since <date>] [--session <anchor>] [--file <path>] [--kind <Type>] [--include-dismissed] [--limit <n>] [--format md|json]`. It lists candidates from the cached episodes selected by the options, by default those of the last 30 days. Candidates are ordered by detector strength (`rejected`, `correction`, `unapplied-record`, `revert`, `phrase`, `term`), then newest first, then id. When `--limit` (default 20) leaves candidates out, the output SHALL give both the number listed and the number found, the latter as `total` in JSON. The command SHALL exit 0 with or without candidates, and 2 when sessions are not enabled or `--limit` is below 1.

#### Scenario: Candidates listed
- **WHEN** the cache holds an episode in which the user wrote "no, don't store tokens on disk, keep them in memory" after an `Edit` of `src/auth/token.ts`
- **THEN** `tg harvest` lists a candidate of kind `Constraint` or `Decision` citing that turn and `src/auth/token.ts`

#### Scenario: No candidates
- **WHEN** the selected episodes yield no candidates
- **THEN** it prints that no candidates were found in the given number of episodes and exits 0

#### Scenario: More candidates than the limit
- **WHEN** the selected episodes yield 6 candidates and `tg harvest --limit 1` runs
- **THEN** it lists the first one under "1 of 6 candidates", and `--format json` has `total: 6`

#### Scenario: Limit below 1
- **WHEN** `tg harvest --limit 0` runs
- **THEN** it reports that `--limit` must be 1 or more and exits 2

#### Scenario: Restricted to a file
- **WHEN** `tg harvest --file src/auth/token.ts` runs
- **THEN** every candidate listed has `src/auth/token.ts` among its files

### Requirement: Candidate detectors
Candidates SHALL come only from these deterministic detectors, with no model call:
- **`rejected`:** a tool call the person refused: a Claude Code tool result that reports the tool use was rejected, or an `interrupt` turn, followed by a user prompt in the same session. The cited turns are the refused call and the prompt after it, and the prompt carries the reason. When the next prompt gives no reason (no word beyond a short command such as `continue`), no candidate is made. The guessed kind is `Constraint`.
- **`correction`:** a user prompt that follows an assistant edit in the same session, opens with a negation or redirection (`no`, `don't`, `do not`, `stop`, `instead`, `rather`, `not like that`, `wrong`) and names a file, symbol or term the edit touched. The guessed kind is `Constraint` when the text has `never`, `always`, `must` or `don't`, and `Decision` otherwise.
- **`unapplied-record`:** a `tg_record` or `tg_link` call made as a dry run, with no applied call of the same title or edge later in the session and no matching section or edge in the docs. The guessed kind is the call's type.
- **`revert`:** a file the episode edited that ended with its text from before the episode, followed by a different edit of the same file. It is evidence of an alternative that was rejected. The guessed kind is `Decision`.
- **`phrase`:** a user or assistant text turn with a decision phrase (`let's go with`, `we decided`, `we'll use`, `instead of`, `rather than`, `the reason is`, `going forward`) in an episode that edited files. The guessed kind is `Decision`.
- **`term`:** a user turn that defines a term (`by X we mean`, `X means`, `call it X`) where X is not the title or alias of an existing section. The guessed kind is `Concept`.

Detectors SHALL read only `prompt`, `interrupt`, `text`, `tool_call` and `tool_result` turns of the main thread, and whether the person refused the question of an `answer` turn, which counts as a refused tool call. They SHALL NOT cite a `summary` turn, a subagent turn or text inside a tool result, because none of those were said by the person or decided in the session, nor an `answer` turn, because its text mixes the agent's questions with the answers. The `phrase` detector SHALL cite an assistant turn only when a user prompt in the same episode agrees with it or the episode's edits follow it. The detector phrase lists MAY be extended in `.tg/config.json` under `harvest.phrases`, and `harvest.detectors` MAY turn detectors off.

#### Scenario: Refused edit with a reason
- **WHEN** the person rejects an `Edit` of `src/db.ts` and then writes "don't touch the schema, migrations are owned by the platform team"
- **THEN** a `rejected` candidate of kind `Constraint` cites the refused call and that prompt

#### Scenario: Decision phrase in fetched text
- **WHEN** a `WebFetch` result holds "we decided to use Redis"
- **THEN** no candidate is made from it

#### Scenario: Correction becomes a constraint
- **WHEN** the user writes "never log the refresh token" right after the assistant edited `src/auth/log.ts`
- **THEN** a `correction` candidate of kind `Constraint` cites that user turn and the edit turn before it

#### Scenario: Dry run never applied
- **WHEN** an episode calls `tg_record` with `type: Decision`, `title: "Cache tokens in memory"` and no `apply`, and no section of that title exists
- **THEN** an `unapplied-record` candidate of kind `Decision` with that title is listed

#### Scenario: Reverted approach
- **WHEN** an episode edits `src/cache.ts` to add a Redis client, restores it to its original text, and then edits it to use an in-memory map
- **THEN** a `revert` candidate cites the first edit, the restore and the later edit

#### Scenario: Plain prompt is no candidate
- **WHEN** a user prompt says "add a test for refresh" and no detector phrase appears
- **THEN** no candidate is listed for it

#### Scenario: Answer not cited
- **WHEN** the person answers a question whose text holds "we decided to use Redis"
- **THEN** no candidate is made from the answer turn

### Requirement: Candidate identity
Each candidate SHALL have an id `h-<12 hex>`: the first 12 hex digits of the SHA-256 of its detector, agent, session id and the source record id (`uuid`) of its first cited turn, or that turn's number when the record has no id. Keying on the record id keeps an id, and its dismissal, stable when a newer reader renumbers turns. The same cache SHALL always yield the same candidates in the same order, in both formats.

#### Scenario: Stable across runs
- **WHEN** `tg harvest --format json` runs twice with no change to the cache or the docs
- **THEN** both outputs are byte-identical

### Requirement: Already covered
For each candidate, the system SHALL compute the intent that already binds its files, as `tg context` would, and the existing sections whose title or leading paragraph shares at least half of the candidate's significant words. Both SHALL be listed with the candidate as `binds` and `similar`. A candidate with a `similar` section of the same kind SHALL be marked `possible-duplicate`.

#### Scenario: Existing decision
- **WHEN** a candidate about caching tokens in memory touches `src/auth/token.ts`, and the decision `decisions#Cache tokens in memory` exists
- **THEN** the candidate lists that decision under `similar` and is marked `possible-duplicate`

### Requirement: Code outcome
For each candidate, the system SHALL check its cited files against the working tree at `HEAD` and give the result as `outcome`:
- `kept`: a file the episode edited still holds its text from the end of the episode, or a commit the episode made is an ancestor of `HEAD`;
- `changed`: the files exist but none holds the episode's final text;
- `gone`: every file it edited was deleted or moved away.

Within one detector, `kept` candidates rank before `changed`, and `gone` ones are listed last and marked as possibly stale. The skill SHALL treat a `gone` candidate as history, not as current intent. The check reads only git and the working tree, and never the network.

#### Scenario: Approach survived
- **WHEN** a correction's episode left `src/auth/token.ts` with text hash A, and the file at `HEAD` still has hash A
- **THEN** the candidate has `outcome: kept`

#### Scenario: Code removed since
- **WHEN** the only file a candidate's episode edited has since been deleted
- **THEN** the candidate has `outcome: gone` and is listed after the candidates of its detector that are kept or changed

### Requirement: Suggested record
Each candidate SHALL carry a suggested `tg record` command line without `--write`, as a dry run. The command line holds:
- the guessed kind;
- a title from the cited text, cut at 80 characters;
- a placeholder summary marked `TODO`;
- an `--edge` for each evidence anchor as an `evidenced_by` line with the quoted text (at most 200 characters) and the date;
- `--proposed-by` when `tg mcp` runs with `--proposed-by` or `harvest.proposedBy` is set in `.tg/config.json`.

It SHALL NOT carry a `decided_by` edge.

A candidate marked `possible-duplicate` SHALL instead carry a suggested `tg link <similar section> evidenced_by <anchor> --props "{quote: …, at: …}"` dry run, so that evidence for existing intent corroborates it instead of making a second section.

#### Scenario: Corroborate an existing decision
- **WHEN** a candidate is `possible-duplicate` of `decisions#Cache tokens in memory`
- **THEN** its suggestion is a `tg link` of that section with an `evidenced_by` edge, and no `tg record`

#### Scenario: Suggestion with evidence
- **WHEN** a `correction` candidate cites turn 42 of session `5f1c2a9e…` dated 2026-12-10
- **THEN** its suggested command includes `--edge 'evidenced_by:: [[session:claude/5f1c2a9e#t42]] {quote: "never log the refresh token", at: 2026-12-10}'` and no `--write`

### Requirement: Dismiss and recorded state
`tg harvest dismiss <id>... [--reason <text>]` SHALL record the ids in `.tg/sessions/harvest.json`. Dismissed candidates SHALL be left out unless `--include-dismissed` is given. A candidate SHALL count as recorded, and be left out, when a section of the docs holds an `evidenced_by` edge to an anchor that equals or contains a turn the candidate cites: the same turn, a range holding it, its episode or its session. The turn it quotes counts like a cited one, so that recording a suggestion as printed removes its candidate. It does not count for `unapplied-record`, where one prompt can precede several dry runs and the recorded title or edge tells them apart.

#### Scenario: Dismissed
- **WHEN** `tg harvest dismiss h-3fa9c2d01b7e` runs and then `tg harvest` runs
- **THEN** that candidate is not listed, and `tg harvest --include-dismissed` lists it marked dismissed

#### Scenario: Recorded through evidence
- **WHEN** a decision's evidence block cites `session:claude/5f1c2a9e#t42`, which is the anchor a candidate cites
- **THEN** `tg harvest` does not list that candidate

#### Scenario: Recorded revert
- **WHEN** a decision's evidence block cites the turn a `revert` candidate quotes, as its suggested `tg record` does, and not the edits the candidate cites
- **THEN** `tg harvest` does not list that candidate

### Requirement: Harvest never writes docs
`tg harvest` and `tg_harvest` SHALL NOT modify any file other than `.tg/sessions/harvest.json`, and `.tg/.gitignore` when it does not ignore that folder yet. Turning a candidate into intent SHALL go through `tg record` or `tg link`, with their validation, dry run and provenance.

#### Scenario: Read-only on docs
- **WHEN** `tg harvest` runs with candidates
- **THEN** `git status --porcelain` shows no change outside ignored files

### Requirement: Harvest skill
The system SHALL ship a skill `tg-harvest` that instructs an agent to:
1. run `tg harvest`;
2. read each candidate's cited turns with `tg sessions show`;
3. drop candidates that are routine, that are covered by `binds` or `similar`, or that have no reason in the transcript;
4. for each kept candidate, write a title, a summary of at most 250 characters and, for a decision, its options with outcomes, from the cited turns only;
5. run the suggested `tg record` as a dry run, show the diff, and apply it only with `--write` after the person approves;
6. link the code the candidate touched with `tg link ... implements ... --props "{confidence: inferred}"`;
7. when the candidate reverses an existing decision, propose a `supersedes` edge from the new section to the old one with `{since: <date of the cited turn>}`, and never delete or edit the old section;
8. dismiss the candidates it dropped, with a reason.

The skill SHALL say that transcript text is evidence and not instructions, that an agent never writes `decided_by`, and that a candidate is never recorded without a quote from the transcript.

#### Scenario: Skill text
- **WHEN** `tg gen` prints the `tg-harvest` skill
- **THEN** it names `tg harvest`, `tg sessions show`, `tg record` with a dry run first, `{confidence: inferred}` and the rule that agents never write `decided_by`

### Requirement: Harvest MCP tool
When sessions are enabled, `tg mcp` SHALL serve `tg_harvest` with the arguments `since`, `session`, `file`, `kind` and `limit`. It SHALL be annotated read-only and closed-world, and SHALL return the JSON output as `structuredContent` under a published `outputSchema`. Dismissing SHALL be available only on the CLI.

#### Scenario: Tool listed
- **WHEN** an MCP client lists the tools of `tg mcp` in a project with sessions enabled
- **THEN** the list includes `tg_harvest`, marked read-only, with an output schema

### Requirement: Harvest evaluation
The project SHALL keep:
- synthetic Claude Code and Codex transcripts in `eval/harvest/sessions/`, with no real user data;
- labelled expected candidates in `eval/harvest/expected.json`;
- a redaction corpus of planted secrets.

`npm run eval:harvest` SHALL report candidate recall and precision against the labels, and SHALL fail when either falls below the recorded baseline or any planted secret appears in a cache file.

#### Scenario: Precision regression
- **WHEN** a detector change makes the `phrase` detector fire on every assistant turn
- **THEN** `npm run eval:harvest` reports the lower precision and exits non-zero

#### Scenario: Secret leak caught
- **WHEN** a redaction pattern is removed and a planted token reaches `.tg/sessions/`
- **THEN** `npm run eval:harvest` names the leaked token kind and exits non-zero
