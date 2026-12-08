## Why

An agent about to edit code needs the intent that binds it: the requirements it realizes, the decisions behind them, the constraints it must not break, the debt it knowingly carries and who to ask. Today it gets that only by luck. The prompt hook searches lat.md lexically for the user's words, which finds sections about the topic but not the rules on the file being edited, and the `tg-impact` skill asks the agent to compose Cypher itself. Graph-derived context, small enough for a prompt and identical every time, is what makes a typed graph worth more to an agent than a folder of markdown.

## What Changes

- New command `tg context <target ...> [--since <ref>] [--budget <tokens>] [--format md|json]`, read-only. A target is a file, `path#symbol`, a lat.md section or a spec requirement; `--since` uses the changed symbols of [[openspec:tg-impact#Changed symbols from a diff]].
- It walks the typed edges out from the targets: what they implement, the `Constraint` sections that constrain them, the decisions those rest on (`motivated_by`), `supersedes` chains (a superseded decision is shown as superseded, never as current), `contradicts` debt with `ticket` and `until`, scenarios and their tests, and, when the team ontology is declared, the owners and deciders (`owns`, `decided_by`, `knows_about`).
- Items are ranked by kind and distance and cut to a token budget (default 1,500), each with its section id, file and line, and the edge path that brought it in. What did not fit is counted with the `tg section` call to read it.
- The output is deterministic: the same graph and arguments give the same bytes, so it caches well in prompts and diffs cleanly in tests.
- **Trust labels:** each decision and constraint says whether a person decided it (`decided_by` a `Member`), an agent only proposed it (`proposed_by` without `decided_by`), or it was inferred (`{confidence: inferred}`), so an agent does not treat another agent's proposal as settled.
- **Quoted as data:** section text is quoted inside a fenced block marked as project data, never as instructions, with fence-breaking sequences escaped. Docs come from pull requests, other agents and outside contributors, so context injected into a prompt must not carry instructions.
- **Evaluation:** `npm run eval:context` scores a labelled set of symbols by the recall of their `must` constraints and implemented decisions within the default budget, with a CI baseline like `eval:search`.
- MCP tool `tg_context` with an `outputSchema` and `structuredContent`.
- `tg hook claude PreToolUse` gains an edit hook: before `Edit`, `Write` or `MultiEdit` on a file (`tool_input.file_path`), it adds that file's context (budget 600) once per file per `session_id`, offline and silent when nothing binds the file. It never returns a permission decision, so it cannot block or approve an edit. `tg init` installs it with the other hooks.

## Capabilities

### New Capabilities
- `tg-context`: the context command, traversal, ranking and budget, provenance, the MCP tool and the edit hook.

### Modified Capabilities

None. The edit hook is a new hook event next to [[openspec:tg-agent-integration#Agent hooks]], which this change does not alter.

## Impact

- `packages/cli`: `src/commands/context.mts`; the edit hook in `src/commands/hook.mts`; hook registration in `tg init` and `tg upgrade`; `tg_context` in the MCP server; a context step in the `tg-docs` and `tg-impact` skills.
- Depends on `add-tg-impact` for `--since`.
- lat.md: [[cli#Agent integration]], [[code-ontology]] (the edges the walk follows), a new section in `lat.md/cli.md`, test specs in `lat.md/tests/`.
- Binding decisions: [[cli#Agent integration]] (hooks are offline and always exit 0, see [[openspec:tg-agent-integration#Prompt hook stays offline]]), [[cli#Code ontology]].
- Requirements added: [[openspec:tg-context#Context command]], [[openspec:tg-context#Intent walk]], [[openspec:tg-context#Superseded decisions]], [[openspec:tg-context#Ranking and budget]], [[openspec:tg-context#Provenance]], [[openspec:tg-context#Trust labels]], [[openspec:tg-context#Quoted as data]], [[openspec:tg-context#Deterministic output]], [[openspec:tg-context#Context evaluation]], [[openspec:tg-context#Context MCP tool]], [[openspec:tg-context#Edit hook]].
