## MODIFIED Requirements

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
