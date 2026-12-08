## Context

Code symbols have line ranges from the symbol provider; `@tg:` comment runs sit above the declaration and are outside its range, so editing an annotation does not change the declaration's lines. lat.md sections have line spans, and spec requirements start at their heading and end before the next requirement heading. `tg migrate` already reads `git blame --line-porcelain`. Edge properties are parsed by the core edge parser, so `{reviewed: ...}` and `{until: ...}` need no new syntax.

## Goals / Non-Goals

**Goals:**
- Flag intent that may be out of date, cheaply enough for every pull request.
- Give people and agents a way to say "re-read, still true" that does not decay with history rewrites.
- Enforce recorded debt deadlines.

**Non-Goals:**
- Judging whether text and code agree semantically; that is an agent's job, prompted by the finding.
- Editing annotations; agents and people edit code comments with their own tools.

## Decisions

**1. One blame per file, not one log per edge.** For every file holding an annotated declaration or a target, run `git blame --porcelain -w` once and keep the committer time per line; an edge's age on each side is the newest time over its line range. Cost is proportional to the files involved, not edges times history. Rejected: `git log -1 -L` per edge, which re-walks history for every edge and is slow on large repositories. `-w` ignores whitespace-only changes, and `.git-blame-ignore-revs` is honoured when present, so formatting commits do not make everything look fresh or stale.

**2. Fingerprints for review, history for detection.** The fingerprint of a declaration is `fp:` plus the first 12 hex digits of SHA-256 over its lines with runs of whitespace collapsed. `{reviewed: "fp:..."}` on an `implements` annotation suppresses `stale-intent` while the fingerprint matches. Rejected: a review date, which is wrong after a rebase or cherry-pick and needs full history to compare. Motivated by [[openspec:tg-drift#Shallow history]]: fingerprints need no history at all.

**3. Today is an input.** `--as-of <YYYY-MM-DD>` sets the date for deadline checks (default: today in UTC), so CI runs and tests are reproducible. A quarter ends on the last day of its third month, a month on its last day.

**4. Shallow clones degrade per edge.** Blame marks lines from a boundary commit; an edge whose newest line on either side is a boundary line is skipped for `stale-intent` and counted in a one-time hint to fetch full history. Expired debt, superseded decisions and fingerprint checks still run.

**5. SARIF identity.** Each SARIF result carries `partialFingerprints` built from the finding code, the source edge and its target, so GitHub code scanning keeps one alert per edge across runs and line moves.

## Risks / Trade-offs

- [Noise on first adoption, every old edge looks stale] → `--since` limits findings to edges whose code or target changed after a ref, and the Phase B Action uses it; findings are warnings unless `--strict`.
- [Symbol ranges are heuristic] → A wrong range changes which commit is newest, never whether the command runs; fingerprints use the same range on both sides, so a review still holds.
- [Fingerprint churn from trivial edits] → Whitespace is collapsed; renaming a local variable does invalidate a review, which is intended.

## Migration Plan

Additive. `tg upgrade` adds the `reviewed` property to `implements` in `Types/code-types.md` and documents `until` in `Types/core-types.md`.
