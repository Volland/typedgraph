## Why

The typed graph only remembers what an agent or a person chooses to record with `tg record` and `tg link`. Most decisions in agent-assisted work are made in a conversation: a user corrects the agent, an approach is tried and reverted, a constraint is stated once. That reasoning is lost when the session ends, and Claude Code deletes its transcripts after 30 days by default. Memory tools built on transcripts (Every's Hops experiment, Dec 10, 2026) show the raw log is a usable source of evidence. tg has the half they lack: an ontology, validation, review in the pull request and links to code. This change lets tg read the transcripts agents already write, as **evidence** for typed intent, without making them a second source of truth. It also serves Phase C of the roadmap: a new user can harvest the decisions of their last month of sessions instead of writing them by hand.

## What Changes

- **Session readers:** tg reads Claude Code transcripts (`~/.claude/projects/<project>/<session>.jsonl`) and Codex rollouts (`$CODEX_HOME/sessions/YYYY/MM/DD/rollout-*.jsonl`) that belong to the project, into one normalized model of sessions, turns and episodes. Unknown record kinds are skipped and counted, never fatal.
- **Opt-in, local cache:** nothing reads transcripts until `tg sessions enable` (or `sessions.enabled: true` in `.tg/config.json`). Normalized, redacted turns go to `.tg/sessions/`, which `.tg/.gitignore` keeps out of git. Transcripts never leave the machine: no network call, no embedding, no export, no sidecar mirror.
- **Redaction:** secrets are replaced before anything is cached, using built-in patterns plus project patterns. Results of reading secret files (`.env*`, `*.pem`, `id_*`) are dropped whole.
- **New command group `tg sessions`:** `enable`, `index`, `list`, `show <anchor>`, `search <query>`, `status` and `prune`.
- **Anchors:** `session:<agent>/<id>#t<turn>` and `session:<agent>/<id>#e<episode>` address a turn or an episode, and `tg sessions show` resolves them.
- **Evidence in the docs:** a section may carry a `<!-- tg:evidence -->` block of `evidenced_by` edge lines with a required `quote`. tg reads it; lat.md and Markdown renderers ignore it, so `lat check` keeps passing. An anchor that has no local cache is reported as info, never as an error, because teammates do not share transcripts.
- **Session nodes in the graph:** with `--sessions`, `tg cypher` adds `Session` and `Episode` nodes from the cache, with derived `touched` edges to code files, so a query can ask which episodes changed a file.
- **Opt-in session ontology:** `tg gen session-types.md` prints `Session`, `Episode`, `evidenced_by` and `touched`, in the same way as the team ontology. `tg sessions enable` offers to save it.
- **New command `tg harvest`:** deterministic, read-only detection of candidate decisions, constraints and concepts in indexed episodes. It looks for refused tool calls, user corrections, reverted approaches, decision phrases, and `tg_record` dry runs that were never applied. Each candidate has a stable id, cited evidence, the files touched, the intent already binding them, and a suggested `tg record` command. `tg harvest dismiss <id>` and recorded candidates are remembered, so a candidate is not proposed twice.
- **New skill `tg-harvest`:** reads the candidates and their cited turns, writes the title, summary and options, and proposes each one through `tg record`. Proposals are dry run first, with `proposed_by` and `{confidence: inferred}` on code links. People decide in the pull request.
- **Episodes in `tg context`:** a last-ranked tier of recent episodes that touched the target (date, opening user prompt, anchor), quoted as data. The edit hook adds at most one episode, and only when the budget has room.
- **Capture hooks:** with sessions enabled, `tg init` and `tg upgrade` register `SessionEnd` and `SessionStart` hooks for Claude Code and Codex. `SessionEnd` starts a detached index of the ending session, because Claude Code allows the hook only 1.5 s. `SessionStart` catches up on sessions that ended without the hook, so a session is captured before Claude Code deletes it.
- **Evidence writes and checked quotes:** `tg record` and `tg link` put `session:` evidence in the evidence block, and refuse a quote that is not in the cited turn.
- **Code outcome:** each harvest candidate reports whether the code its episode left is still at `HEAD` (`kept`, `changed`, `gone`), after the citation check in GitHub Copilot Memory.
- **Opt-out markers:** `tg:private` hides an episode, and `tg:no-index` keeps a session out of the cache.
- **MCP:** read-only `tg_sessions_search`, `tg_sessions_show` and `tg_harvest`.
- **Evaluation:** `npm run eval:harvest` measures candidate recall and precision on committed synthetic transcripts, and a redaction corpus must stay leak-free.

No breaking change: every behavior is off until a project enables sessions, and projects without a cache see no difference.

## Capabilities

### New Capabilities
- `tg-sessions`: reading Claude Code and Codex transcripts, the opt-in local cache, redaction, episodes, `session:` anchors, the evidence block, session nodes in the graph, the `tg sessions` commands, the session ontology template and the read-only session MCP tools.
- `tg-harvest`: candidate detection over episodes, candidate identity and dismissal, the suggested records, the `tg-harvest` skill, the `tg_harvest` tool and the harvest evaluation.

### Modified Capabilities
- `tg-context`: [[openspec:tg-context#Ranking and budget]] gains episodes as the last rank. A new requirement, Episodes in context, covers the tier and its place in the edit hook.
- `tg-agent-integration`: [[openspec:tg-agent-integration#Bundled skills]] ships eight skills, including `tg-harvest`. [[openspec:tg-agent-integration#Claude Code registration]] registers the `SessionEnd` hook when sessions are enabled. [[openspec:tg-agent-integration#MCP server]] lists the read-only session tools. A new requirement, Codex session hooks, registers the hooks in `.codex/hooks.json`.

## Impact

- **Code:**
  - New in `packages/core`: `src/sessions/` (readers, normalized model, episodes, redaction) and anchor resolution beside the spec index.
  - Parser: the evidence block in `packages/core/src/latmd/`.
  - New in `packages/cli`: `src/commands/sessions.mts`, `src/commands/harvest.mts`, `src/harvest.mts` and `src/sessions-cache.mts`.
  - Existing CLI files: `SessionEnd` in `src/commands/hook.mts`, the episode tier in `src/context.mts`, the session flag in `tg cypher`, three tools in `src/commands/mcp-server.mts`, `TG_GITIGNORE` and a `sessions` key in `src/config.mts`.
  - New templates: `packages/cli/templates/ontology/session-types.md` and `packages/cli/templates/skills/tg-harvest/`.
  - New eval: `eval/harvest/`.
- **lat.md sections touched:**
  - [[architecture#Source of truth]]: transcripts join the derived stores, as evidence only.
  - [[cli#Agent integration]] and [[cli#Agent integration#Write tools]].
  - [[cli#Change context]] and [[cli#Change context#Context is data]].
  - [[cli#Agent writes#Agents propose, people decide]].
  - A new `## Sessions` section and `## Harvest` section in `lat.md/cli.md`.
  - The Phase C entry in [[roadmap#Roadmap#Phase C lower the entry cost]].
  - Test specs in `lat.md/tests/`.
- **Binding decisions and constraints:**
  - [[architecture#Source of truth]]: markdown stays the only source of truth, and the session cache is derived and rebuildable while transcripts exist.
  - [[cli#Agent writes#Agents propose, people decide]]: harvest never writes `decided_by` and never applies a record by itself.
  - [[cli#Change context#Context is data]]: transcript text is untrusted, including tool output fetched from the web.
  - [[cli#Change context#Hook cost]]: the 500 ms budget of the edit hook.
  - [[cli#Spec frameworks#Scheme per framework]]: the scheme prefix keeps `session:` ids out of lat.md id space.
  - [[roadmap#Roadmap#Operating rules]]: a feature must move a phase gate, which here is the Phase C entry cost.
- **External constraints:**
  - Claude Code and Codex own their transcript formats and change them without notice.
  - Claude Code deletes transcripts after 30 days by default.
  - `lat check` reports `[[scheme:...]]` links in lat.md prose as broken (verified Dec 12, 2026) but ignores links inside HTML comments.
- **Requirements added:**
  - `tg-sessions`: [[openspec:tg-sessions#Sessions opt-in]], [[openspec:tg-sessions#Transcript discovery]], [[openspec:tg-sessions#Normalized turns]], [[openspec:tg-sessions#Tolerant readers]], [[openspec:tg-sessions#Episodes]], [[openspec:tg-sessions#Redaction before caching]], [[openspec:tg-sessions#Local cache]], [[openspec:tg-sessions#Incremental index]], [[openspec:tg-sessions#Session anchors]], [[openspec:tg-sessions#Sessions commands]], [[openspec:tg-sessions#Transcript text is data]], [[openspec:tg-sessions#Evidence block]], [[openspec:tg-sessions#Missing evidence is info]], [[openspec:tg-sessions#Session nodes in the graph]], [[openspec:tg-sessions#Session ontology template]], [[openspec:tg-sessions#Never leaves the machine]], [[openspec:tg-sessions#Session capture hook]], [[openspec:tg-sessions#Capture backstop]], [[openspec:tg-sessions#Evidence writes]] and [[openspec:tg-sessions#Session MCP tools]].
  - `tg-harvest`: [[openspec:tg-harvest#Harvest command]], [[openspec:tg-harvest#Candidate detectors]], [[openspec:tg-harvest#Candidate identity]], [[openspec:tg-harvest#Already covered]], [[openspec:tg-harvest#Code outcome]], [[openspec:tg-harvest#Suggested record]], [[openspec:tg-harvest#Dismiss and recorded state]], [[openspec:tg-harvest#Harvest never writes docs]], [[openspec:tg-harvest#Harvest skill]], [[openspec:tg-harvest#Harvest MCP tool]] and [[openspec:tg-harvest#Harvest evaluation]].
  - `tg-context`: [[openspec:tg-context#Episodes in context]].
- `tg-agent-integration`: [[openspec:tg-agent-integration#Codex session hooks]].
- **Requirements modified:** [[openspec:tg-context#Ranking and budget]], [[openspec:tg-agent-integration#Bundled skills]], [[openspec:tg-agent-integration#Claude Code registration]] and [[openspec:tg-agent-integration#MCP server]].
