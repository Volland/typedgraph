## Context

See proposal.md for the motivation. Today tg reads only what is in the repository: lat.md sections, spec files and `@tg:` annotations. The agent layer has a write path:
- `tg record` and `tg link` validate, dry-run first and append only;
- `tg mcp --proposed-by` adds `proposed_by` to every MCP write and refuses `decided_by`;
- the team ontology's `proposed_by` already declares a `session` property ("a link to the agent session or pull request where it started").

`tg context` walks a fixed set of named relations and quotes docs as data. The edit hook must stay near 500 ms. `.tg/` holds the committed `config.json` and derived caches that `.tg/.gitignore` excludes (`vectors.json`, `vectors.f32`, `cache/`).

Two probes on Dec 12, 2026 fixed the shape of the evidence syntax:
- `lat check` reports `[[session:…]]` and `[[openspec:…]]` links in lat.md prose as broken.
- Both `lat check` and `tg check` ignore links inside HTML comments and code fences.

## Goals / Non-Goals

**Goals:**
- Read Claude Code and Codex transcripts of the project into one normalized, redacted, local model, captured before the agents delete them.
- Let typed intent cite the exact turn it came from, without breaking `lat check` or failing `tg check` for teammates who lack the transcript.
- Find candidate intent deterministically, and leave the wording and the decision to an agent skill and a person.
- Show recent episodes in `tg context` without displacing intent.

**Non-Goals:**
- A model call inside tg. Summaries, titles and judgement live in the `tg-harvest` skill, run by the user's own agent.
- Semantic search over transcripts, or sending them to an embedding provider.
- Sharing transcripts across a team, or a hosted store. The quote on an evidence edge is the only shared part.
- A wiki generated from sessions. The docs stay authored and reviewed; the cache is never rendered as pages.
- Agents other than Claude Code and Codex. Cursor, OpenCode and others can follow as contributed readers behind the same model.
- Line-level attribution of code to sessions (Agent Trace, git-ai notes). tg links episodes to files and commits, not to line ranges; reading Agent Trace records is an open question.
- Committing or pushing transcripts, as Entire does with git refs. The quote on an evidence edge is the only part that is shared.

## Decisions

**1. Transcripts are evidence, never a source of truth.** Normalized turns live in `.tg/sessions/`, which is derived and ignored by git. Intent enters the docs only through `tg record` and `tg link`, or by hand.
- Motivated by [[architecture#Source of truth]]: markdown is the only source of truth, and every other store is derived.
- Rejected: committing an `episodes.md` of summaries to lat.md. It would put transcript-derived text in the repository without review of each line, grow without bound, and make the docs depend on the cache.
- Rejected: Hops's model, where the raw log is the source of truth with a wiki on top. tg's claims must be reviewable in a pull request, and a log is not.

**2. Opt-in per project, local per machine.** Nothing reads `~/.claude` or `~/.codex` until `sessions.enabled` is set in `.tg/config.json`. The flag is committed, so a team agrees to it together. Each machine still indexes only its own transcripts.
- Motivated by the constraint that transcripts hold secrets, personal data and content fetched from the web.
- Rejected: on by default. Reading a home folder without consent is not acceptable for a docs tool.

**3. One normalized model, one reader per agent, tolerant of drift.** Two pure functions map vendor records to `Session`, `Turn` and `Episode`: `readClaudeTranscript` and `readCodexRollout`, in `packages/core/src/sessions/`. They match on the fields they need and skip and count the rest.
- Constrained by vendor-owned formats that change without notice, so readers are tested against committed fixture transcripts per format version. A new version is a new fixture, not a crash.
- Rejected: a strict schema per format, which would break on every agent update.

**4. Episodes are cut at user prompts.** An episode is one user prompt and the work that follows it. It is deterministic, needs no model, and matches how people remember work ("when I asked it to make tokens rotate").
- Rejected: topic segmentation with embeddings, which conflicts with decision 2's no-network rule and is not reproducible.

**5. Redaction at the boundary, before the cache.** The readers emit turns, and the cache writer redacts each one before it is written. No unredacted text is ever written to disk by tg. Secret-file reads are dropped whole, because partial redaction of an `.env` file is unreliable.
- Rejected: redacting at display time. The cache would then hold secrets, and every output path would have to remember to redact.
- Redaction is best effort. The cache is still local and git-ignored, and the docs only receive quotes of at most 200 characters, which a person reviews.

**6. Evidence goes in an HTML-comment block.** The block is `<!-- tg:evidence … -->` holding `evidenced_by` edge lines, read as edges of the enclosing section. It is the only place a `session:` link is valid.
- Motivated by the probe result that `lat check` rejects scheme links in prose but ignores comments, and by [[cli#Spec frameworks#Scheme per framework]] (scheme prefixes keep new ids out of lat.md id space).
- Bonus: rendered docs in Obsidian, VS Code previews and GitHub stay clean, while the pull request diff shows the evidence.
- Rejected: plain edge lines. They break `lat check` for every project with the lat integration.
- Rejected: putting the anchor in `proposed_by {session: …}`. That needs the team ontology, holds one anchor only, and drops the quote.
- Rejected: a fenced `tg-evidence` code block. It renders as code in every viewer.

**7. The quote travels with the edge; the anchor is a bonus.** `quote` is required, so the evidence stays meaningful for teammates and after the cache is pruned. An anchor missing from the cache is `info`, never an error.
- Motivated by decision 2: transcripts are per machine, so a reviewer usually cannot resolve the anchor.

**8. Session nodes enter the graph only on request.** `--sessions` on `tg cypher` adds `Session` and `Episode` nodes, `episode_of` edges and `touched` edges to `CodeFile`. This mirrors `--code annotated`. Without the flag, evidence edges end at `SessionRef` placeholders, so queries over docs give the same answer on every machine.
- Rejected: always loading the cache. Query results would differ between teammates, and the hook would pay the cost.

**9. Harvest is deterministic detection; the skill does the judgement.** `tg harvest` runs six detectors: `rejected`, `correction`, `unapplied-record`, `revert`, `phrase` and `term`. Candidates have stable ids, and the output is byte-identical across runs. The `tg-harvest` skill reads the cited turns, writes the wording, and proposes each candidate through `tg record`.
- Motivated by [[cli#Agent writes#Agents propose, people decide]] and by the project's habit of keeping commands deterministic and testable (`tg context`, `tg review`).
- `rejected` and `correction` rank first, because a person refusing or redirecting an agent is the most reliable sign of a constraint that nobody wrote down. This is SpecStory Lore's "beat" idea: the agent acts, and the next prompt judges it.
- Detectors read only what the person said or the agent did in the main thread: never compaction summaries, subagent turns or tool output, which the person never said.
- Rejected: an LLM extractor inside tg. It would need a provider and keys and would send transcripts over the network (decision 2), and its output would not be reproducible or testable in CI.

**10. Dismissals and recordings close candidates.** `.tg/sessions/harvest.json` remembers dismissed ids per machine. A candidate also closes once any section's evidence cites its anchor, so a candidate recorded on one machine is closed for anyone with the same session cached.

**11. Episodes rank last in context, with prompts only.** An episode item holds the opening user prompt and the touched files, never tool output, which may hold injected web content. It ranks after docs, so it can never push intent out of the budget.
- Motivated by [[cli#Change context#Context is data]] and [[cli#Change context#Hook cost]].
- The hook reads only `index.json`, already parsed and cached by mtime in `.tg/cache/`, never the session files.

**12. Capture at `SessionEnd`, detached, with a `SessionStart` backstop.** Claude Code and Codex both pass `transcript_path` to hooks, so the hook needs no slug guessing. Claude Code gives `SessionEnd` hooks only 1.5 s by default, and the transcript may lag, so the hook starts a detached index and returns at once. `SessionEnd` is not documented to fire on a crash or kill, so `SessionStart` starts a detached catch-up index, and `tg sessions status` warns about transcripts close to the `cleanupPeriodDays` cutoff.
- Rejected: indexing synchronously in `SessionEnd`. It would be killed at 1.5 s on a large session.

**13. Readers allowlist the conversation records.** Claude Code transcripts now hold `attachment`, `api-request*`, `session-owner` (account and credential data), file-history snapshots, the system prompt and loaded CLAUDE.md. Codex rollouts hold base instructions and reasoning. Readers take only the records that carry the conversation, and "skipped" counts only unknown types, so it measures drift instead of noise.
- Verified on local transcripts (Claude Code 2.x and Codex cli 0.174, Dec 12, 2026). Codex now nests tool calls, `apply_patch` included, in a code-mode `exec` call, so files come from patch markers anywhere in the input.

**14. Hashes, not file text, for reverts.** Claude Code's `toolUseResult.originalFile` holds the whole file before an edit. The reader keeps only SHA-256 hashes before and after each edit, which is enough to detect a restore and to compare with `HEAD`, without caching source code.

**15. Quotes are checked against the cited turn.** `tg record` and `tg link` refuse an evidence quote that is not in the cited turn when the turn is cached. An agent summarizing a session cannot then invent a quote.

**16. Code outcome, after Copilot Memory.** GitHub's agentic memory checks a memory's code citations against the current branch before using it. A harvest candidate likewise reports whether the code its episode left is still at `HEAD` (`kept`, `changed`, `gone`). A decision whose code survived ranks first, and a `gone` one is shown as history.

**17. Opt-out markers typed by the person.** `tg:private` hides an episode and `tg:no-index` keeps a whole session out, after episodic-memory's `DO NOT INDEX` and claude-mem's `<private>`. They cost nothing and let a person exclude a conversation without editing config.
- Rejected: indexing in the `Stop` hook. `Stop` runs after every response, and it already carries the docs sync check.

### Session ontology sketch

```yaml
schemas:
  Session: {description: "One agent session of this project, made by tg from the local session cache; nobody writes a note of this type."}
  Episode: {description: "One user prompt and the work after it, within a Session; made by tg from the cache."}
edgeTypes:
  evidenced_by:
    description: The conversation this intent came from, quoted.
    from: [Decision, Constraint, Requirement, Concept, Change]
    to: [Session, Episode]
    properties:
      quote: {kind: text, required: true, description: "At most 200 characters, quoted from the turn."}
      at: {kind: date}
      turn: {kind: number}
      agent: {kind: text}
  touched: {from: Episode, to: CodeFile, description: Edited in this episode.}
  episode_of: {from: Episode, to: Session}
```

The edge is `episode_of`, not `part_of`: the composed spec ontology already owns `part_of` ([[cli#Spec frameworks#Composed spec ontology]]), and `tg validate` reports an edge type declared in two schema notes as `duplicate-declaration`.

### Evidence block example

```markdown
## Keep refresh tokens in memory

Refresh tokens live in process memory and are never written to disk.

<!-- tg:evidence
- evidenced_by:: [[session:claude/5f1c2a9e#t42]] {quote: "no, don't store tokens on disk, keep them in memory", at: 2026-12-10}
-->

- motivated_by:: [[constraints#Token storage]]
- proposed_by:: [[team#Claude]]
```

### Constraints the design respects

- **Vendor transcript formats:** they bind the readers (decision 3). Claude Code and Codex may change them in any release.
- **Claude Code retention:** transcripts are deleted after 30 days by default, which binds capture timing (decision 12).
- **`lat check` link rule:** `[[scheme:…]]` in prose is a broken link, which binds the evidence syntax (decision 6).
- **Hook budget:** about 500 ms for the edit hook, which binds the episode tier (decision 11).
- **Privacy:** transcripts may hold secrets and personal data. This binds opt-in, redaction and the never-leaves-the-machine rule (decisions 2 and 5).

## Risks / Trade-offs

- **Format drift breaks readers silently** → Mitigated by skipped-record counts in `tg sessions status`, versioned fixture transcripts in CI, and an unknown-format report when no line is recognized.
- **A secret slips past redaction into a quote** → Mitigated by redaction before caching, a planted-secret corpus that fails `eval:harvest`, quotes capped at 200 characters, and a person reviewing the quote in the pull request.
- **Heuristic detectors are noisy** → Mitigated by recall and precision tracked against a baseline, ranking by detector strength, dismissals remembered, and the skill told to drop routine candidates. The person merging is the final filter.
- **Transcript text carries prompt injection into context and skills** → Mitigated by quoting as data with fences, episode items that never include tool output, and skill text that says transcripts are evidence and not instructions.
- **Teammates see anchors they cannot open** → Expected. The quote and date carry the meaning, and the anchor is only `info`.
- **Cache grows without bound** → Mitigated by `tg sessions status` reporting the size and `tg sessions prune --older-than`. Turns are stored as normalized, redacted JSONL, much smaller than raw transcripts with tool output.
- **A changed ending to the evidence block** → Mitigated by the parser accepting only a comment that opens with exactly `<!-- tg:evidence` on its own line. Any other comment stays ignored.

## Migration Plan

Additive and off by default. Projects without `sessions.enabled` see no new hook, no new MCP tool, no change in `tg context` output and no cache. Existing comments in docs are untouched unless they open with `<!-- tg:evidence`. Rollback: `tg sessions enable --off` sets `sessions.enabled: false` and removes the `SessionEnd` hook. Deleting `.tg/sessions/` removes every derived file.

## Prior art

Researched Dec 12, 2026. None of these combines evidence with a typed, reviewed ontology.

| Product | What tg borrows | What tg avoids |
|---|---|---|
| SpecStory and its Lore skill | Beats (act, then the next prompt judges it), `session#ord` anchors, typed redaction markers | Committing whole chats as markdown |
| Entire | Session↔commit linkage, showing what leaves the machine | Transcripts pushed in git refs |
| GitHub Copilot Memory | Citations checked against current code (`outcome`) | LLM-written facts without review |
| obra/episodic-memory, cass | One normalizer for Claude Code and Codex, capture at session end, opt-out marker, lexical search with no network call | Embeddings in the core |
| claude-mem, Windsurf, Claude Code auto-memory | Nothing structural | Opaque LLM memories re-injected without review |
| Zep / Graphiti | Validity windows: a reversal closes the old fact (`supersedes {since}`) instead of deleting it | A hosted store |
| Agent Trace, git-ai | Possible interop later (open question) | Line-level attribution as a goal |

## Open Questions

- Should tg read Agent Trace records, or emit `related: [{type: "session"}]` entries, so evidence lines up with line attribution from Cursor and git-ai?

- Should `tg harvest` also read Cursor's and OpenCode's local histories? This is deferred until a user asks. The model and the detectors are agent-neutral.
- Should the `phrase` detector lists be localized for non-English sessions? This is deferred, and `harvest.phrases` allows it per project.
