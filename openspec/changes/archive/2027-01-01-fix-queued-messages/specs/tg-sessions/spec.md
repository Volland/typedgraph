## ADDED Requirements

### Requirement: Queued messages
A message the person sent while the agent was working SHALL be read as a turn. Claude Code stores it as an `attachment` record whose `attachment.type` is `queued_command`, with the text in `attachment.prompt`, a string or a list of content blocks. The reader SHALL read such a record when `attachment.origin.kind` is `human`, or when `attachment.humanTurn` is true and the origin is not a known other sender, by the same rules as a `user` record: a `prompt`, or a `command` when it is a slash command. Images are left out. The turn SHALL have `queued: true` and the time the record gives.

These queued messages are not the person's, and SHALL NOT become turns or be counted as skipped:
- an `origin.kind` of `task-notification` or `peer` (a message from another agent);
- without an origin, a `commandMode` of `task-notification`, or text that opens with a tag of the harness, such as `<artifact-view-context`.

Each record SHALL make one turn, also when its text equals that of an earlier message, because a person may say the same thing twice. `queue-operation` records repeat the text and stay ignored.

#### Scenario: Sent while the agent was working
- **WHEN** a transcript holds a `queued_command` attachment with `origin: {kind: "human"}` and `prompt: "never log the refresh token"`
- **THEN** it is a turn with `role: user`, `kind: prompt`, `queued: true` and that text

#### Scenario: Queued message with an image
- **WHEN** a person's `queued_command` has a `prompt` list of a text block and an image block
- **THEN** the turn holds the text and nothing of the image

#### Scenario: Notifications and agents are not the person
- **WHEN** `queued_command` attachments hold a task notification, a message of origin `peer` and text that opens with `<artifact-view-context`
- **THEN** none of them is a turn, and none is counted as skipped

#### Scenario: Same words twice
- **WHEN** the person queues "Revert this" twice, and `queue-operation` records repeat both
- **THEN** there are exactly two turns with that text

### Requirement: Answers to questions
The result of Claude Code's `AskUserQuestion` SHALL be a turn of `role: user` and `kind: answer` when it holds something the person said: an answer to at least one question, or a refusal with words of their own. The turn SHALL take the place of the `tool_result` turn, with the same number, text, `tool` and call id, so it stays tied to the question. Its text repeats the agent's questions beside the answers.

A refusal without words, a wish to talk first with no question answered, a failure and a question that timed out are not answers. They SHALL stay `tool_result` turns.

#### Scenario: Question answered
- **WHEN** the result of an `AskUserQuestion` call is `The user answered: "Which store?"="In memory"`
- **THEN** the turn has `role: user`, `kind: answer`, `tool: AskUserQuestion` and the call's id, and `tg sessions show` does not mark it as tool output

#### Scenario: Question refused
- **WHEN** the person refuses an `AskUserQuestion` call without a word
- **THEN** the turn is a `tool_result` with `rejected: true`

#### Scenario: Question refused with a reason
- **WHEN** the refusal of an `AskUserQuestion` call ends with `the user said:` and the person's words
- **THEN** the turn is an `answer` with `rejected: true`

## MODIFIED Requirements

### Requirement: Normalized turns
Each session SHALL be read into an ordered list of turns, numbered from 1 in whole numbers, except that a `queued` turn is numbered between two of them (see Session anchors). Readers SHALL work from an allowlist of the records that carry the conversation, and SHALL NOT read any other record into a turn:
- **Claude Code:** `user` and `assistant` records, `system` records of subtype `compact_boundary`, and the one shape of `attachment` record that the requirement Queued messages allows. Every other record, including every other `attachment`, `file-history-*`, `api-request*`, `session-owner`, `mode` and `queue-operation`, SHALL be ignored. Some of these hold account and credential data, so of any other attachment the reader SHALL look only at the type and the two fields that mark a person's message (`origin.kind`, `humanTurn`), and never keep its content.
- **Codex:** `response_item` records of payload type `message`, `function_call`, `function_call_output`, `custom_tool_call` and `custom_tool_call_output`, and `event_msg` records that report a patch or command result. `session_meta` and `turn_context` fill in session fields only.
- **Never cached:** reasoning and `thinking` content, base instructions, token counts.

Each turn SHALL have:
- `role`: `user`, `assistant` or `tool`.
- `kind`: `prompt`, `command`, `interrupt`, `summary`, `text`, `tool_call`, `tool_result` or `answer`. A user record is a `prompt` only when it holds text the person typed. It is a `command` when it is a slash command (`<command-name>`), an `interrupt` when it is the agent's interruption marker, and a `summary` when it is a compaction summary (`isCompactSummary`) or a `compact_boundary`. `isMeta` records and hook output are not turns.
- `queued`: true for a message sent while the agent was working.
- `sidechain`: true for a subagent's turn (`isSidechain`).
- `tool`: the tool name, for tool calls and results.
- `files`: the project-relative paths it names in a file-editing or file-reading tool input. These are Claude Code's `Edit`, `Write`, `MultiEdit`, `NotebookEdit` and `Read`. For Codex they are the paths after `*** Add File:`, `*** Update File:`, `*** Delete File:` and `*** Move to:` markers anywhere in the call input, which covers both a direct `apply_patch` and a patch nested in a code-mode `exec` call.
- `edit`: for an edit, the SHA-256 of the file text before and after the edit when the record holds them (Claude Code `toolUseResult.originalFile` and the applied patch). Only the hashes are kept, never the file text.
- `command`: for shell tool calls, including commands nested in a Codex `exec` call.
- `error`: for tool results, true when the result reports failure: Claude Code `is_error`, or a nonzero `exit_code` in a Codex result. `exit` holds the exit code when the result reports one.
- `text`: the redacted text, with the project root replaced by `.` and the home folder by `~`.
- `at`: the turn's ISO timestamp.
- `uuid`: the source record's id when it has one.

A session SHALL carry its agent (`claude` or `codex`), its id, its start and end time, its title when the agent recorded one (Claude Code `ai-title`), its model when recorded, its git branch when recorded, its git commit at start when recorded (Codex `session_meta.git`), and the agent version.

#### Scenario: Claude Code edit
- **WHEN** a Claude Code record is an assistant `tool_use` named `Edit` with `file_path: /work/app/src/auth/token.ts`
- **THEN** the turn has `role: assistant`, `kind: tool_call`, `tool: Edit` and `files: ["src/auth/token.ts"]`

#### Scenario: Codex patch
- **WHEN** a Codex rollout holds an `apply_patch` call that updates `src/auth/token.ts` and adds `src/auth/cache.ts`
- **THEN** the turn has `kind: tool_call` and `files: ["src/auth/cache.ts", "src/auth/token.ts"]`

#### Scenario: Failing test command
- **WHEN** a Codex shell call runs `npm test` and its result reports exit code 1
- **THEN** the call turn has `command: "npm test"` and the result turn has `error: true` and `exit: 1`

#### Scenario: Claude Code shell failure
- **WHEN** a Claude Code `Bash` call's `tool_result` has `is_error: true` and no exit code
- **THEN** the result turn has `error: true` and no `exit`

#### Scenario: Codex code-mode patch
- **WHEN** a Codex `custom_tool_call` named `exec` holds a script whose patch text has `*** Update File: src/auth/token.ts`
- **THEN** the turn has `files: ["src/auth/token.ts"]`

#### Scenario: Records outside the allowlist
- **WHEN** a Claude Code transcript holds `attachment`, `session-owner` and `api-request` records
- **THEN** no turn holds their content, and they are not counted as skipped

#### Scenario: Not a prompt
- **WHEN** a Claude Code user record holds `<command-name>/clear</command-name>`, another has `isCompactSummary: true`, and a third has `isMeta: true`
- **THEN** the first is a `command` turn, the second a `summary` turn, and the third is not a turn

#### Scenario: Other attachments stay out
- **WHEN** a transcript holds attachments of other types, such as `file`, `credential_org` and `instructions`, beside a message the person queued
- **THEN** only the queued message is a turn, and neither a turn, a skipped count nor the cache holds any text of the others

### Requirement: Tolerant readers
A record of an unknown type, an allowlisted record missing a field the reader needs, a line that is not JSON, or a truncated last line SHALL be skipped and counted per kind, and SHALL NOT stop the read. Known record types outside the allowlist are ignored and are not counted as skipped, so the count shows format drift and not noise. An `attachment` record SHALL be counted only when it may hold a person's words that the reader cannot place:
- `queued_command-unknown-origin`: a queued message whose sender it cannot tell;
- `queued_command-missing-field`: a person's queued message without text, a time or a session id;
- `attachment-from-person`: an attachment of another type marked as the person's (`origin.kind` is `human`, or `humanTurn` is true);
- `attachment-missing-field`: a record without an attachment.

`tg sessions status` SHALL report the skipped counts per agent and the agent versions seen (Claude Code `version`, Codex `cli_version`) with their skip rates, so a format change can be traced to the release that made it. A file in which no allowlisted record is read SHALL be reported as an unknown format and not cached.

#### Scenario: New record kind
- **WHEN** a Claude Code transcript holds records of a type `"checkpoint"` the reader does not know
- **THEN** the other records are read, and `tg sessions status` reports the skipped `checkpoint` records

#### Scenario: Session still being written
- **WHEN** the last line of a transcript is cut off mid-object
- **THEN** every earlier turn is read and the partial line is counted as skipped

#### Scenario: Queued message of unknown origin
- **WHEN** a transcript holds a `queued_command` with an `origin.kind` the reader does not know, and one with neither an origin nor `humanTurn`
- **THEN** neither is a turn, and `tg sessions status` reports `queued_command-unknown-origin 2` among the skipped records

#### Scenario: Person's message in a new kind of attachment
- **WHEN** an attachment of a type other than `queued_command` has `humanTurn: true`
- **THEN** `tg sessions status` reports `attachment-from-person 1`, and no output holds its text

### Requirement: Episodes
A session SHALL be divided into episodes. Each episode starts at a `prompt` turn and runs to the turn before the next `prompt` turn that starts one. Episodes are numbered from 1 within the session. A `queued` prompt never starts an episode, because it was sent during the work of the one under way and belongs to it. `command`, `interrupt`, `summary` and `answer` turns, tool results, hook output and subagent (`sidechain`) turns never start one; a subagent's turns belong to the episode whose tool call started the subagent. A compaction summary is never a source of evidence, because the agent wrote it and the person did not. Each episode SHALL record:
- its turn range;
- its opening prompt, cut to 280 characters;
- the union of files it touched through editing tools;
- the commands it ran, with whether they failed;
- the `tg_record` and `tg_link` calls it made, with whether `apply` was set;
- whether it held an `interrupt` turn;
- each file it edited whose final text hash equals its hash before the episode's first edit of it (a restore), computed from the `edit` hashes;
- the git branch, and the commits made by its `git commit` commands when their output names them.

#### Scenario: Two prompts
- **WHEN** a session has user prompts at turns 1 and 9 and 14 turns in all
- **THEN** it has episode 1 covering turns 1 to 8 and episode 2 covering turns 9 to 14

#### Scenario: Files touched
- **WHEN** episode 2 holds `Edit` calls on `src/a.ts` and `src/b.ts` and a `Read` of `src/c.ts`
- **THEN** the episode's touched files are `src/a.ts` and `src/b.ts`

#### Scenario: Compaction does not split
- **WHEN** a `compact_boundary` and a compaction summary come between turns 20 and 21 of one prompt's work
- **THEN** turns 20 and 21 are in the same episode, and the summary is never cited by a harvest candidate

#### Scenario: Restore detected
- **WHEN** an episode edits `src/cache.ts` from text hash A to B, then from B back to A
- **THEN** the episode lists `src/cache.ts` as restored

#### Scenario: Queued message does not split
- **WHEN** the person sends a message while the agent works on the prompt of episode 1, and then a prompt after that work ended
- **THEN** the message lies in episode 1, and the later prompt starts episode 2

### Requirement: Redaction before caching
Before any turn is written to the cache, its text, command and tool input SHALL be redacted:
- **Replaced with `[redacted:<kind>]`:** values that match the built-in patterns, which cover:
  - AWS access keys;
  - GitHub, GitLab, Slack, Stripe, OpenAI and Anthropic tokens;
  - JWTs;
  - PEM private key blocks;
  - `password=`, `secret=`, `token=` and `api_key=` assignments;
  - URLs with credentials.
- **Project patterns:** `sessions.redact` regular expressions from `.tg/config.json`.
- **Opt-out markers typed by the person:** `tg:private` in a prompt or answer makes its whole episode private, also when it was sent while the agent was working, and `tg:no-index` anywhere in a user prompt or answer keeps the whole session out of the cache. A marker in the question of an answer counts too.
- **Dropped whole:** the result of a tool that read a file matching `.env*`, `*.pem`, `*.key`, `id_rsa*`, `id_ed25519*` or `sessions.dropFiles`. The turn keeps its tool name and path, with text `[dropped:<path>]`.

The cache SHALL store the count of redactions per kind and never the redacted values. Redaction SHALL leave commit hashes, UUIDs, file paths and code that matches no pattern unchanged, so evidence stays verbatim.

#### Scenario: Private marker
- **WHEN** a user prompt holds `tg:private`
- **THEN** that prompt and every turn of its episode are cached as `[private]`, with their turn numbers, tools and files kept, and no detector cites them

#### Scenario: Session not indexed
- **WHEN** any user prompt of a session holds `tg:no-index`
- **THEN** the session is not cached, and `tg sessions status` counts it as excluded by the person

#### Scenario: Token in a prompt
- **WHEN** a user prompt contains `ghp_` followed by 36 alphanumeric characters
- **THEN** the cached turn text holds `[redacted:github-token]` in its place

#### Scenario: Environment file read
- **WHEN** an assistant reads `/work/app/.env` and the tool result holds `DATABASE_URL=postgres://u:p@h/db`
- **THEN** the cached result turn has text `[dropped:.env]` and no part of the URL

#### Scenario: Project pattern
- **WHEN** `.tg/config.json` has `sessions.redact: ["ACME-[0-9]{6}"]` and a turn contains `ACME-123456`
- **THEN** the cached text holds `[redacted:project]` instead

#### Scenario: Private marker in a queued message
- **WHEN** a message sent while the agent was working holds `tg:private`
- **THEN** every turn of its episode, those before the message included, is cached as `[private]`

#### Scenario: Token in a queued message or answer
- **WHEN** a queued message and an answer each contain `ghp_` followed by 36 alphanumeric characters
- **THEN** both cached turns hold `[redacted:github-token]` in its place

### Requirement: Incremental index
`tg sessions index [--agent <id>] [--since <date>] [--session <id>]` SHALL read only transcripts whose size or mtime differs from the manifest, or that are new. It SHALL rewrite a session's cache file only when its turns changed, and it SHALL report the sessions added, updated, unchanged and skipped. A cache written by an older reader version SHALL be rebuilt from its source when the source still exists, and kept as is otherwise. Until then, `tg sessions status` SHALL count it as found but not indexed.

#### Scenario: Nothing changed
- **WHEN** `tg sessions index` runs twice with no new transcript
- **THEN** the second run reports every session unchanged and writes no file

#### Scenario: Session grew
- **WHEN** a session's transcript gained 20 lines since the last index
- **THEN** that session is reported updated and its cache file holds the new turns

#### Scenario: Cached by an older reader
- **WHEN** a session was cached by an older reader version and its unchanged transcript holds queued messages
- **THEN** `tg sessions status` reports it as not indexed, and `tg sessions index` reads it again and reports it updated

### Requirement: Session anchors
The system SHALL resolve these anchors against the cache:
- `session:<agent>/<id>` for a session;
- `session:<agent>/<id>#e<n>` for an episode;
- `session:<agent>/<id>#t<n>` for a turn;
- `session:<agent>/<id>#t<n>-t<m>` for a turn range.

`<id>` MAY be shortened to any prefix of at least 8 characters that is unique among the cached sessions of that agent. An anchor that names a turn or episode its session does not have SHALL be reported as out of range.

An anchor SHALL keep naming the same turn when a newer reader learns to read more of a transcript. Turns that such a reader adds are therefore numbered after the whole-numbered turn before them, as `42.01`, `42.02` and so on, always with two digits (or more, in pairs), and `#t42.01` names one. `queued` turns are numbered this way; a range includes those between its ends.

#### Scenario: Short id
- **WHEN** the cache has one Claude Code session whose id starts with `5f1c2a9e` and `tg sessions show session:claude/5f1c2a9e#t42` runs
- **THEN** it prints turn 42 of that session

#### Scenario: Ambiguous prefix
- **WHEN** two cached sessions start with `5f1c2a9e`
- **THEN** `tg sessions show session:claude/5f1c2a9e` lists both ids and exits 2

#### Scenario: Out of range
- **WHEN** the session has 30 turns and `session:claude/5f1c2a9e#t42` is shown
- **THEN** it reports that the session has 30 turns and exits 2

#### Scenario: Anchors survive the new turns
- **WHEN** a decision cites `#t3` and `#e2` of a session, and the session is read again with two queued messages after turn 2
- **THEN** `#t3` and `#e2` name the same turns as before, and the messages are `#t2.01` and `#t2.02`

#### Scenario: No such queued turn
- **WHEN** `session:claude/5f1c2a9e#t2.03` is shown and only two messages were queued after turn 2
- **THEN** it reports that no turn has that number and exits 2
