# Harvest evaluation

`npm run eval:harvest` measures `tg harvest` against labelled synthetic transcripts. It reports candidate recall and precision, fails when either drops below `baseline.json`, and fails when a planted secret reaches the session cache. There is no model and no network.

The transcripts are written by hand and hold no real user data. The project root is `/work/app`, which the evaluator rewrites to a temporary folder. Ids and timestamps are made up.

- `sessions/claude/correction.jsonl` — "never log the refresh token" right after an edit of `src/auth/log.ts`: a `correction` Constraint.
- `sessions/claude/unapplied.jsonl` — a `tg_record` dry run that was never applied: an `unapplied-record` Decision.
- `sessions/claude/revert.jsonl` — a Redis client added to `src/cache.ts`, then restored, then replaced by an in-memory map: a `revert` Decision.
- `sessions/claude/term.jsonl` — "by tenant we mean …": a `term` Concept.
- `sessions/claude/plain.jsonl` — plain prompts, and a fetched page holding decision phrases: no candidate.
- `sessions/claude/rejected.jsonl` — a refused schema edit, then the reason: a `rejected` Constraint.
- `sessions/codex/rollout-…-000000000008.jsonl` — "let's go with a Map instead of Redis" with a patch: a `phrase` Decision, already covered by the fixture decision `Cache tokens in memory`, so it is a `possible-duplicate`.
- `project/` — the fixture docs that candidates are compared against.
- `expected.json` — the labelled candidates.
- `baseline.json` — the recall and precision the eval must keep.

The planted-secret session is built at run time by `evaluate.mts` (`plantedSecrets`), so no secret scanner flags the repository. It holds a GitHub token, an AWS key, an Anthropic key, a Stripe key read from `.env.local`, and a URL password.
