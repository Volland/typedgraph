## Why

`tg check` proves that every link resolves; it cannot tell whether what a link says is still true. When code under `@tg: implements:: [[decisions#Short-lived access tokens]]` is rewritten and the decision is not touched, the graph keeps asserting a relation nobody has re-read, and an agent reading that context trusts it more than the code. The same holds for lat.md sections that describe a symbol, and for known debt: `-contradicts {until: "2026-Q4"}` records a deadline that nothing enforces. Drift is the signal that turns the graph from documentation into something CI can hold to account, and it is what makes agent-facing context safe to rely on.

## What Changes

- New command `tg drift [--since <ref>] [--as-of <date>] [--strict] [--json] [--format text|json|sarif]`, read-only. `--since` scopes warnings; expired debt is always reported.
- **Stale intent:** for each `implements` edge from code to a lat.md section, decision or spec requirement, the newest commit among the declaration's lines is compared with the newest among the target's lines, read with one `git blame` per file. Code newer than its intent is a `stale-intent` warning naming both commits; uncommitted lines count as newest.
- **Stale docs:** a lat.md section that links to a code symbol (`[[src/auth/token.ts#refresh]]`) older than the symbol's last change is a `stale-doc` warning.
- **Reviewed marker:** `{reviewed: "fp:<12 hex>"}` on an `implements` annotation records the fingerprint of the declaration someone re-read against its intent. While the declaration's fingerprint matches, the edge is not stale; no history is needed, so it works in shallow clones and survives rebases. Findings print the current fingerprint and the annotation to paste.
- **Expired debt:** a `contradicts` edge whose `until` (date, month or quarter) ended before the `--as-of` date (default today, UTC) is a `contradiction-expired` error; an `until` it cannot read is a warning.
- **Implements a superseded decision** is an `implements-superseded` warning.
- Severities follow `tg validate`. SARIF results carry `partialFingerprints`, so code scanning tracks a finding across runs instead of reopening it.
- MCP tool `tg_drift` with structured output.

## Capabilities

### New Capabilities
- `tg-drift`: the drift command, the finding codes, the fingerprint and reviewed marker, history fallbacks, output formats and the MCP tool.

### Modified Capabilities
- `tg-upgrade`: a new requirement, Introduced edge properties: ontology enrichment adds an edge property a newer tg introduces on a shared edge type (`reviewed` on `implements`).

## Impact

- `packages/cli`: `src/commands/drift.mts`; `src/git.mts` from `add-tg-impact` gains `blame --porcelain -w` with boundary detection and an `--ignore-revs-file` pass-through; the SARIF writer of `tg validate` moves to a shared module; `tg_drift` in the MCP server.
- `packages/core`: `symbolFingerprint(lines)` next to the symbol provider, so the CLI, VS Code and the sidecar compute the same value.
- Depends on `add-tg-impact` for the git helper and on the code layer for symbol ranges.
- lat.md: [[cli#Annotations]] (the `reviewed` property), [[code-ontology]] (`until` on `contradicts`, `reviewed` on `implements`), a new section in `lat.md/cli.md`, test specs.
- Ontology: `Types/code-types.md` adds `reviewed` (text, pattern `fp:` and 12 hex digits) to `implements`; `Types/core-types.md` documents the `until` forms. `tg upgrade` adds both.
- Requirements added: [[openspec:tg-drift#Drift command]], [[openspec:tg-drift#Stale intent]], [[openspec:tg-drift#Stale docs]], [[openspec:tg-drift#Declaration fingerprint]], [[openspec:tg-drift#Reviewed marker]], [[openspec:tg-drift#Expired contradictions]], [[openspec:tg-drift#Implements a superseded decision]], [[openspec:tg-drift#Shallow history]], [[openspec:tg-drift#Drift MCP tool]].
