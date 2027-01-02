---
type: Scenario
openspec: [tg-sessions]
lat:
  require-code-mention: true
---
# TG Sessions Tests

Test specifications for reading agent transcripts, the local session cache, `tg sessions`, the capture hooks and evidence blocks. See [[cli#Sessions]].

## Opt-in

Nothing is read until a project enables sessions; `tg sessions index` exits 2 and names `tg sessions enable`.

## Enable command

`tg sessions enable` writes the config, ignores `.tg/sessions/` and registers the Claude Code session hooks.

## Enable with an unusable config

With a `.tg/config.json` that is not a JSON object, `tg sessions enable` changes nothing, says so and exits 2, instead of saying that sessions are already on.

## Discovery and index

Indexing reads the project's Claude Code and Codex transcripts and skips other projects and subagent folders.

## Missing source

`tg sessions index --source` with a path that is no file is a usage error naming the path, not an index of nothing.

## Tolerant readers

An unknown record type is skipped and counted, never an error.

## Queued messages

A message sent while the agent was working is a prompt of the person, in the episode under way.

## Other senders

Queued task notifications, messages from other agents and viewer state are no turns and are not counted.

## Other attachments stay out

Attachments of any other type reach neither a turn nor the skipped counts.

## Lost messages are counted

A queued message of unknown origin, or another attachment marked as a person's, is counted without its text.

## Answers to questions

The answers to `AskUserQuestion` are the person's words, and a refusal without words stays a tool result.

## Queued messages in the cache

The cache holds queued messages and answers redacted, and no text of other attachments or senders.

## Older caches are read again

A session an older reader cached is reported as not indexed and read again, or kept when its transcript is gone.

## Episodes

An episode starts at each prompt sent while the agent was idle and runs to the turn before the next one.

## Long sessions

Cutting episodes reads each turn a fixed number of times, so the time to index a session grows with its length and not with the square of it.

## Redaction

A GitHub token in a prompt is replaced by a typed marker before anything is cached.

## Redaction of new turns

A token in a queued message or an answer is replaced as well.

## Private episodes

Every turn of a `tg:private` episode is reduced to `[private]`, keeping only tool names and files.

## Anchors

`tg sessions show` resolves a short anchor and reports a turn past the end of the session.

## Anchors survive new turns

Queued messages are numbered between whole turns, so the anchors of the turns and episodes around them do not move.

## Search

`tg sessions list --file` lists the sessions that edited a file, and `search` finds a correction by its words.

## Sessions since a date

`tg sessions list --since` reads any form of a date that `index` reads, and refuses a word that is none instead of listing nothing.

## Quoted tool output

A tool result holding a fence is quoted inside a longer fence and marked as tool output.

## Cache stays local

The cache is written only under `.tg/sessions/`, which the generated `.tg/.gitignore` lists.

## Cache ignored without enable

An index with `--sessions-dir` adds `sessions/` to `.tg/.gitignore` before it writes the cache, also to an existing file, so `git status` lists no transcript.

## Index by id prefix

`--session` takes the start of a session id of either agent. The project's folder name, the middle of an id and the start of a Codex file name select nothing.

## Prune while off

After `tg sessions enable --off` the note names `tg sessions prune --older-than 0`, which then empties the cache; in a project without a cache it removes nothing and creates no folder.

## Pruned sessions stay out

A pruned session is left out of later indexes and of the count of transcripts not indexed, its session end hook starts nothing, and only `--session` or `--source` brings it back. The manifest keeps only its key.

## Capture hooks

At session end the hook starts a detached index of that session and returns at once, printing nothing.

## Index gives up

`tg sessions index --give-up` stops in the middle of a long transcript: it prints nothing, keeps the shorter sessions, caches nothing of the long one and releases the lock.

## Gated MCP tools

The session MCP tools are listed only when sessions are enabled, read-only and with output schemas.

## No turn text in exports

No export format holds a session node or the text of a turn.

## Evidence block

Edge lines are read only from `tg:evidence` comments; links in other HTML comments are ignored.

## Uncached anchor is info

`tg check` passes with an info line when the cited session is not cached on this machine.

## Session link in prose

A `session:` link outside an evidence block is an error that names the block.

## Quote verified on write

`tg record` and `tg link` refuse a quote that the cited turn does not hold, or one holding a redaction marker.

## Plain edges stay out of the evidence block

`tg link` puts an edge to a section or code after the leading paragraph of a section whose only list is its evidence block, never inside the block, where lat.md and the graph would not see it.

## Session nodes on request

`tg cypher` adds session and episode nodes to the graph only with `--sessions`.

## Session ontology composes

The session ontology and the spec ontology validate together: `episode_of` is named apart from the spec ontology's `part_of`.
