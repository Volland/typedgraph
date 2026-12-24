# Design

## Context

See proposal.md for the motivation, and `docs/research/agent-lenses.md` for the idea behind it. What shapes the approach today:

- `intentGraph` (`packages/cli/src/intent.mts`) already builds the graph roles select from: sections, requirements, scenarios, elements and annotated code, with typed edges.
- The built-in engine is read-only and has no `UNION`, `EXISTS` or pattern predicates.
- `checkConfig` drops a broken key and carries on. For a role that would be unsafe: losing a misspelt `exclude` would show more, not less.
- A section's `endLine` is the line before the next heading, so its text never holds its child sections.
- Only sections below the title carry a file's type. The 84 title sections in this repository are untyped.
- 193 of this repository's 196 Decisions have no `status` (Dec 23, 2026).
- The spec index keeps a requirement's first paragraph and, for OpenSpec, a scenario's name and line but not its steps. A role for testers would see 2,717 names and nothing to test.
- A change's `proposal.md`, `design.md` and `tasks.md` are not in the graph. Only its pending requirements are.
- All sections and requirement paragraphs of this repository are about 196,000 tokens; "Constraints and what they constrain" is about 1,950.

## Goals / Non-Goals

**Goals:**
- One pure function decides visibility, for the CLI now and for MCP and the Graph view later.
- A mistake in a role shows less or fails; it never shows more.

**Non-Goals:**
- Protecting secrets. The folder rules here can be reused by a Disclosure lens, but that needs a graph of its own per lens and a server without file access.
- Serving a role over MCP (`add-role-mcp`) or in the Graph view (`add-role-graph-view`).
- Showing what a pull request changes in a role, and finding Constraints that no role sees. Both need roles in use first.

## Decisions

**1. Visible means selected by the queries and not excluded by the rules.** Queries say what a role is about; rules are the ceiling.
- Supersedes decision 1 of the idea note ("not Cypher"). Its objection was that a query is hard to review and one changed edge can expose a note. That holds for secrets. Here a wrong result costs a worse review, `tg role show` makes it visible, and `exclude` still wins.
- Rejected: folder and type lists alone. They cannot say "Constraints and what they constrain", which is the point of having a typed graph.
- Rejected: queries alone. Leaving out one folder would need a condition in every query.

**2. There is no property rule in `exclude`.** A rule such as `status: superseded` silently misses nodes without the property. In `select`, a comparison with an unset property is not true, so the node stays hidden: `d.status <> 'superseded'` finds 3 of 196 Decisions here. The docs give the form that works, `coalesce(d.status, '') <> 'superseded'`.

**3. A broken role is dropped whole.** `checkConfig` reports it and leaves it out of `config.roles`, and commands read the reason from a separate `roleErrors` map. An unknown key counts as broken, unlike elsewhere in the config.
- Rejected: dropping only the broken key, as for `sessions`. A lost `exclude` would widen the role.

**4. Elements follow their section.** An `<option>` is part of its section's text, so hiding one but not the other would be a contradiction. Exclusion passes down `contains`, because the id of a scenario or child section holds the name above it. Selecting a requirement selects its scenarios, because a SHALL sentence cannot be reviewed without its cases.

**5. Code is always visible.** The agent reads code with its own tools, so hiding code nodes would only remove useful links. A `@tg:` comment in source can still name a hidden Decision. That is accepted for a Focus lens and stated in the docs.

**6. Markers are the first 8 hex digits of SHA-256 over role name and node id.** They are stable without being stored. Someone who can list all ids could work one out, which is acceptable because a role is not a security boundary.
- Rejected: numbering hidden nodes. Numbers shift when a section is added.
- Rejected: a stored table. It would be a second source of truth, against [[architecture#Source of truth]].

**7. Redaction works on link targets as resolved, not as written.** `[[decisions#Token rotation]]`, its short id and its alias form all resolve to one node. The redactor uses `LatIndex.resolve` and the spec index, and leaves links to code alone.

**8. `role` is the word users see.** `CONTEXT.md` reserves "view" for the Graph view and says a Grant is not a role; "lens" stays the concept behind both kinds. A role is a Focus lens with a purpose and a budget.

**9. The draft under review is a subject, apart from the role.** A role says what a reviewer knows; the subject is what it judges. The subject is shown whole, links to hidden Decisions included, because what the draft says is the thing under review.
- Rejected: putting change files in the graph. They are drafts without stable ids, and every query and `tg check` would have to deal with them.
- Rejected: leaving it to the caller to paste. The prompt of each review would differ, and `add-role-mcp` blocks the spec folders the files are in.
- Only OpenSpec changes for now. Other frameworks have no folder that means "one draft".

**10. The experiment tests every kind of role it can approve.** Hiding (by type) and selecting (by query) are separate claims: hiding should find more flaws, selecting should find as many for fewer tokens. Each gets its own arm and its own rule, written down before the first run.
- Rejected: nine reviews, one per change and arm. One lucky run could decide the result, and selecting roles would ship untested.
- Rejected: the whole repository as the full arm. At 196,000 tokens it would test context size, not hiding.

## Parts

- `packages/core/src/roles/role.ts`: `RoleConfig` and its checks, used by `checkConfig`.
- `packages/core/src/roles/visibility.ts`: `roleVisibility(graph, role, schemas)` returns `visible`, `title`, `marker` or `silent` per node id. It takes any `Graph`, including the plugin's graph of notes.
- `packages/core/src/roles/redact.ts`: `markerOf` and `redactLinks`.
- `packages/core/src/roles/names.ts`: the labels and edge types a parsed query names, from its AST.
- `packages/core/src/openspec/index.ts`: a function that gives the full source text of a requirement or scenario, without its place in the graph changing.
- `packages/cli/src/commands/role.mts`: `list`, `show` and `resolve`.

Size is estimated at four characters a token, as `tg context` does.

## Risks / Trade-offs

- [Someone takes a role for access control] → The docs, `tg role show` and the config schema's description each say it is not one.
- [Ids carry ancestor headings, so a visible child names a hidden parent section] → Accepted for parents the role did not select, and stated in [[openspec:tg-roles#Ids of visible nodes]]. It cannot happen for excluded ones.
- [A role's own text describes a hidden decision in prose] → No tool can detect this. The experiment shows how often it matters.
- [Queries are slow on a large graph] → They share `tg cypher`'s 10-second limit. Building the graph takes about 1.9 s here, which is fine for a preview; `add-role-mcp` deals with repeated calls.

- [36 reviews are still a small sample] → The result is a signal, not proof. The protocol says so, and the thresholds ask for a clear difference.
- [`tg role` needs a docs folder, so it does not run in a plain vault] → It exits 2 saying so, as other commands do. `add-role-graph-view` evaluates roles in the plugin.

## Migration Plan

Nothing to migrate. Removing the `roles` key removes the feature.
