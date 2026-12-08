## Context

`tg cypher --code annotated` already holds everything the context needs: `Section`, `Requirement`, `Scenario`, `CodeFile` and `CodeSymbol` nodes with typed edges from lat.md docs and `@tg:` annotations, labelled with the project ontology. `add-tg-impact` adds the mapping from a diff to changed symbols. The prompt hook (`tg hook claude UserPromptSubmit`) is the only context an agent receives without asking; it is lexical and must stay offline and exit 0. Claude Code's `PreToolUse` hook can return `additionalContext`, which the agent reads before the tool runs.

## Goals / Non-Goals

**Goals:**
- One call that returns the intent binding a piece of code, small enough to put in a prompt.
- The same answer from the CLI, MCP and the hook.
- Every item traceable to a file and line, so the agent can cite it and a person can check it.

**Non-Goals:**
- Embeddings or any network call; the walk is over typed edges only.
- Summarising or rewriting section text; context quotes leading paragraphs as written.
- Hooks for agents other than Claude Code; they use the MCP tool.

## Decisions

**1. A fixed walk over the ontology's named relations, not a free graph neighbourhood.** From each target: `implements` and `verifies` out; `constrains` in, to the target or to what it implements; `motivated_by` and `supersedes` out from the decisions reached; `contradicts` both ways; `contains` to scenarios and `verifies` in to their tests; `owns`, `decided_by` and `knows_about` when the ontology declares them. Depth is two hops from the code. Rejected: k-hop neighbourhood over all edges, which pulls in `references` noise and is unstable as docs grow. Motivated by [[code-ontology]], whose edges have exactly these meanings.

**2. Ranking by kind first, distance second, then id.** Order: `Constraint` with `strength: must`, decisions the code implements directly, requirements, active contradictions, other constraints, decisions one hop further, owners, scenarios and tests, explaining docs. Ties break on hop count and then the section id, which makes the output deterministic. Rejected: relevance scoring with search weights, which changes when unrelated text changes.

**3. Budget in estimated tokens, four characters each.** Items are added whole in rank order until the next would exceed the budget; the header and the "not shown" footer are always included. Rejected: a real tokenizer, which differs per model and would add a dependency.

**4. Leading paragraphs only.** Each item shows its leading paragraph (at most 250 characters by the lat.md rule) plus the edge properties that matter (`strength`, `ticket`, `until`, `confidence`). The full section is one `tg section` call away.

**5. Context is data, not instructions.** Docs are written by people, agents and outside contributors, and the hook puts them straight into an agent's prompt, which makes them a prompt-injection path. The Markdown format opens with one line saying the quoted text is project documentation to weigh, not instructions to follow, and quotes each item's text inside a fence whose length exceeds any backtick run in the text. Control characters are stripped. Rejected: sanitising instructions out of text, which cannot be done reliably and would change what people wrote.

**6. Trust labels from the team ontology.** An item is `decided` when it has `decided_by` to a `Member`, `proposed` when it has `proposed_by` and no `decided_by`, `inferred` when an edge reaching it has `{confidence: inferred}`, and unlabelled otherwise. Labels appear only when the ontology declares those edges or the property is set. Within one rank, `decided` sorts before `proposed`. This pairs with `add-agent-write-tools`, where agent writes carry `proposed_by`.

**7. Edit hook, once per file per session.** The hook keeps `.tg/cache/hook-context.json`, keyed by session id and file, so repeated edits of one file do not repeat the context. A missing or unreadable cache means the context is sent again. It reads `session_id`, `tool_name` and `tool_input.file_path` from the hook's JSON input, returns `hookSpecificOutput` with `hookEventName: PreToolUse` and `additionalContext` only (no `permissionDecision`), never prints on stderr and exits 0, as the existing hooks do. Entries older than 24 hours are pruned on each run. Constrained by [[openspec:tg-agent-integration#Prompt hook stays offline]]. Before implementing, confirm the Claude Code version that accepts `additionalContext` from `PreToolUse`; where it is not accepted, the same handler serves `PostToolUse` on `Read`, which does.

**8. Evaluation without a model.** A labelled set of symbols in this repository and a fixture project lists, for each, the items that must appear. `npm run eval:context` reports recall of those items within the default budget and fails CI below the recorded baseline. This measures retrieval, not agent success; task-level evaluation is a recommendation for later.

## Risks / Trade-offs

- [Context grows stale within a session after the agent edits docs] → The cache key includes the hash of the files the context came from; a change sends it again.
- [Large graphs make the walk slow inside a hook] → The hook reads the graph the same way `tg cypher` does. Measured at implementation: under 500 ms on a 300-file project (a test enforces it) but about 1 s on this repository, whose local reference folders add about 600 source files. The symbol scan is now lazy in `annotated` mode; a persistent scan cache keyed by file size and mtime is the follow-up for large repositories. The hook gives up silently after 2 s.
- [Superseded decisions misread as current] → They are always labelled and placed after the decision that supersedes them.

## Migration Plan

Additive. `tg upgrade` adds the `PreToolUse` hook to projects whose Claude Code hooks `tg init` installed; a project can delete the entry to opt out.
