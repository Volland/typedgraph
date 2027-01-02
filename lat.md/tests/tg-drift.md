---
type: Scenario
openspec: [tg-drift]
lat:
  require-code-mention: true
---
# TG Drift Tests

Test specifications for `tg drift` and the `tg_drift` MCP tool, in `packages/cli/test/drift.test.ts`, on temporary git repositories with fixed commit dates and `--as-of`. See [[cli#Change drift]].

## Drift command

A clean project prints one summary line and exits 0; a warning exits 1 only with `--strict`; `--since` drops old warnings but keeps expired debt; SARIF lists the codes in use with partial fingerprints.

A bad `--as-of` or an unknown ref exits 2.

## Stale intent

Code changed after the decision it implements is reported with both commits; a later decision edit, a whitespace-only change, an edit to the next requirement and an `implements` line written with the code do not count; uncommitted lines are newest.

## Stale docs

A section linking `[[src/token.ts#refresh]]` is reported when `refresh` changed in a later commit, at the line of the link.

## Declaration fingerprint

Reindenting keeps the fingerprint, an edit changes it, the hash of `abc` is pinned, and a finding shows the annotation with `reviewed` set to the current fingerprint.

## Reviewed marker

The pasted marker silences `stale-intent` until the declaration changes again; a marker that is not a fingerprint is a `reviewed-invalid` warning.

## Expired contradictions

`2026-Q4` is an error with its ticket on 2027-01-05 and nothing on 2026-12-08; `after launch` is unreadable; dates, months, leap years and code annotations are read.

## Implements a superseded decision

Code implementing a decision another one supersedes is warned, naming the superseding decision.

## Shallow history

A depth-1 clone skips history checks at the cut with one `fetch-depth: 0` hint and keeps deadline and marker checks; outside git the same checks run and `--since` exits 2.

### Shallow summary

With every edge skipped in a depth-1 clone, the last line says `0 of 1 edge` was checked, not that one was.

## Drift MCP tool

`tg_drift` is listed read-only and closed-world with an output schema, and returns the findings as structured content.

## Performance

2,000 annotated edges over 200 files are checked in under 5 s with nothing reported.
