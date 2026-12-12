# Session fixtures

Synthetic transcripts, written by hand for the session readers' tests. They hold no real user data: the project root is `/work/app`, ids and timestamps are made up, and the shapes follow Claude Code 2.x and Codex cli 0.174 as of Dec 12, 2026.

- `claude/basic.jsonl` — Claude Code: records outside the allowlist (`session-owner`, `attachment`, `api-request`), a prompt, `thinking`, `Read`, `Edit` with `originalFile`, a failing `Bash`, an unknown `checkpoint` record, an edit restored to its first text, an `ai-title`, a correction prompt, a slash command, an `isMeta` record, a `compact_boundary` and compaction summary, a rejected `Edit`, an interrupt and a prompt that gives the reason.
- `claude/truncated.jsonl` — a session cut off mid-record, as one still being written.
- `codex/rollout-…-000000000002.jsonl` — Codex: `session_meta` with git, `turn_context`, injected AGENTS.md and environment messages, a prompt, reasoning, a shell call that exits 1, an `apply_patch` custom tool call, a code-mode `exec` with a nested command and patch, an `event_msg`, and an unknown `mystery_record`.
- `codex/rollout-…-other.jsonl` — a Codex session of another project (`cwd: /work/other`).
