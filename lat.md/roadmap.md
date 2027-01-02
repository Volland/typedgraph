---
type: Change
---
# Roadmap

Delivery is phased as thin end-to-end slices. v0.1 to v0.34 are shipped; the Dec 8, 2026 plan below replaces the Oct 8 one: clean up, then let agents write to the graph.

## v0.1 usable core

Edge parser, graph model, a Cypher subset engine and `graph-query` blocks with table and graph rendering, plus the Graph view leaf.

Styling is a settings-level default per type; there are no schema notes yet. This phase carries most of the risk. Implemented and archived as five OpenSpec changes (edge-parsing, graph-model, cypher-query, graph-query-block, graph-view); the Obsidian shell still needs manual verification in a live vault.

## v0.2 typing and config

Done: add-schema-notes, add-visualization-config, add-edge-embeds, add-cypher-extensions. Schema notes, per-type visualization, `{{edge: ...}}` embeds, pinned IDs and warnings, and `WITH`, `OPTIONAL MATCH` and variable-length paths.

## v0.3 Ladybug

Done: add-sidecar-service, add-ladybug-mirror, add-ladybug-backend, add-engine-conformance, all inside the sidecar. The one-way [[ladybug-mirror|mirror]], the Ladybug backend behind the shared query interface, and the cross-engine conformance suite.

## v0.4 RAG

Done: add-embedding-provider, add-chunking-verbalization, add-vector-index, add-sidecar-mcp-graphrag. The embedding provider interface, chunking and edge verbalization, the vector index, and the [[sidecar]] with REST and MCP.

## v0.5 tg CLI

Built on branch `feat/tg-cli`, shipping as a single release: the `tg` CLI replacing lat.md, `@lat:` and `@tg:` annotations, an opt-in code layer in the graph, and lat.md vault integration with export. Designed in [[cli]].

Nine OpenSpec changes, built in dependency order (check-commands after annotations and the symbol provider, which it needs) but released together: add-tg-cli-core, add-tg-lat-resolver, add-tg-check-commands, add-tg-symbol-provider, add-tg-annotations, add-tg-search, add-tg-agent-integration, add-tg-code-layer and add-tg-vault-integration. All nine are implemented and archived; the sidecar mirror of code nodes, a task of add-tg-code-layer, is deferred. Gate: `tg check` matches `lat check` on this repository and on real lat.md projects. Because it ships as one release, the parity suite runs in CI throughout the build.

## v0.6 VS Code extension

A VS Code extension with typed backlinks for notes and code, a graph webview and a `tg init` setup funnel, published to the VS Code Marketplace and Open VSX; designed in [[vscode]] and implemented by the OpenSpec change vscode-extension.

It first extracts two shared packages, `node-vault` and `graph-ui`, with sidecar and plugin behavior unchanged. Deferred: a query panel and symbol-level cursor tracking. Publishing needs the maintainer's registry tokens and a published `@typedgraph/cli` 0.5.0.

## Releases 0.6 to 0.11

Shipped between Oct 6 and Oct 8, 2026, after the VS Code extension: the open schema spec, OKF and SHACL interop, the ontology gallery, typed note creation and OpenSpec traceability. Details are in `CHANGELOG.md`.

- 0.6: OKF compatibility, markdown link targets in edges, `tg export --format okf` and `tg okf check` ([[okf]]).
- 0.7: Typed Graph Schema 0.1, edge types, templates and SHACL export and import ([[shacl]]).
- 0.8: the code ontology in `tg init` and the ontology gallery.
- 0.9: TGS 0.2 with id rules and template tokens, the new typed note menu and the Zettelkasten ontology. It broke the gallery ontology for existing users.
- 0.10: `tg trace` from OpenSpec requirements to code, tests and docs.
- 0.11: the `tg-trace`, `tg-impact` and `tg-audit` skills, and tg-aware OpenSpec skills.

## Releases 0.12 to 0.34

Shipped between Oct 11 and Dec 8, 2026, mostly in response to outside issues and pull requests rather than the Oct 8 plan. Details are in `CHANGELOG.md`.

- 0.12 to 0.20: `tg validate` with SARIF, edge notes, frontmatter edges, edge settings, `tg migrate`, the docs folder choice and the full graph in VS Code.
- 0.21 and 0.22: AsciiDoc notes ([[asciidoc]]), spec frameworks beyond OpenSpec (Spec Kit, Kiro, BMAD, GSD) and the manuscript ontology.
- 0.23 to 0.28: exact-identifier search with an evaluation, `$activeFile`, linear indexing for large vaults, TGS 0.4 to 0.6 with descriptions and document elements, `tg upgrade`, identifiers on typedgraph.org.
- 0.29 to 0.31: the team ontology and `tg-team` skill, one owner per ontology name, OpenFlow.
- 0.32 to 0.34: TGS 0.7 type inheritance and inverse edges, the 0.8 draft with type aliases, typed CLI options and help, colored output, `unknown-type` and invalid frontmatter diagnostics.

## Oct 8 plan and outcome

The Oct 8 plan bet on a developer wedge (agent write tools, a GitHub Action, `tg init --infer`) and froze new formats. Users pulled elsewhere, and most of its Phase 1 and 2 did not ship.

It found five gaps: breadth ahead of adoption, no write path for agent memory, too many audiences, setup cost before value, and housekeeping debt in the name. Of its features only `tg validate` shipped. The MCP write tools, the `typedgraph/check` Action, `tg impact --since`, `tg init --infer`, `tg trace --html` and the Cypher gaps did not. The freeze on new formats was broken on request by AsciiDoc.

## Assessment

As of Dec 8, 2026 the project has outside users and contributors, and they pull toward ontology modelling and framework-neutral traceability. The agent write path is still missing.

| Metric | Oct 8, 2026 | Dec 8, 2026 | Source |
| --- | --- | --- | --- |
| npm downloads of `@typedgraph/cli` | about 423 a month | 2,556 a month (688 in the last week) | npm downloads API |
| GitHub stars and forks | 5 and 0 | 29 and 7 | GitHub |
| Issues opened by outside users | 0 | 7, all closed | GitHub |
| Outside contributors | 0 | 6, one with 101 commits | git history |
| Spec requirements traced | not measured | 520: 375 implemented, 354 verified | `tg trace` |

The pull came from two groups. Ontology modellers asked for type inheritance (#21), inverse edges (#20) and large-vault performance (#11). Spec-driven AI coders asked to decouple from OpenSpec (#7), which became seven spec frameworks. Both need the same core: graph, schema and checks.

Risks: TGS moved from 0.4 to a 0.8 draft in four weeks, which deters anyone building an ontology on it; releases came several a day against the weekly rule; search exists in three stacks (plugin, CLI, sidecar).

## Focus

The product is the intent layer that agents maintain and CI enforces: typed decisions, constraints and requirements in plain markdown, linked to code. Obsidian is its human editor.

- **Primary audience:** developers using Claude Code, Cursor or similar agents with a spec framework or lat.md, and the ontology modellers already contributing.
- **Frozen:** new hosts, note formats and spec framework adapters in core, until Phase A ships.

## Phase 0 clean up

Done Dec 8, 2026, as release 0.35. The project's own traceability is current, the package scope is one name, and the rules below hold from now on.

- **Archived shipped changes:** add-active-file-query-parameter, add-document-elements, add-inverse-edges, add-tg-upgrade, add-tg-validate, asciidoc-notes, move-tgs-identifiers and speed-up-vault-indexing, with their deltas merged into `openspec/specs/`.
- **One package scope:** the private workspace packages moved from `@obsigraph/*` to `@typedgraph/*`, and the root package is `typedgraph`. None was published, so no re-export is needed.
- **Identifiers kept on purpose:** the VS Code extension id `pavlyshyn.typegraph-vscode` and its `typegraph.*` settings, the Obsidian plugin id `typed-graph`, the `obsigraph-*` CSS classes users style, the `OBSIGRAPH_*` sidecar variables, the Ladybug `obsigraph_none` table and the former TGS namespace. Renaming them would break installs, settings, snippets or stored data.
- **Product name:** Typed Graph, decided Dec 8, 2026, in prose, the Obsidian listing and the VS Code display name and command titles; `typedgraph` in packages, domains and handles.

### TGS 1.0 plan

TGS stops adding keys at the 0.8 draft. 1.0 publishes the keys of 0.8 with a stability promise, and new keys wait in a `next` draft.

1. Publish 0.8 as is; no new key until 1.0.
2. Freeze 1.0 from 0.8 after a review of open diagnostics and the conformance examples, with no breaking change.
3. Publish the conformance suite as a kit other readers (lat.md, OKF tools) can run.
4. After 1.0, minor versions only add optional keys; a key moves from `next` to a release only with a conformance example and one outside user.

## Phase A agents write to the graph

Planned for 0.36 to 0.38, about four weeks. Agents read the intent that binds the code they edit and record decisions and edges back, reviewed in the pull request. Specified as four OpenSpec changes.

Status: all four changes shipped in 0.35.0 and are archived.

| Change | What it adds | Depends on |
| --- | --- | --- |
| add-tg-impact | `tg impact` from a diff or symbol to requirements, decisions, constraints, tests and docs; lost coverage; `--tests`; `tg_impact` | none |
| add-tg-context | `tg context`: the intent binding code, ranked, cited and cut to a token budget; `tg_context`; an edit hook for Claude Code | add-tg-impact |
| add-tg-drift | `tg drift`: stale intent, a `reviewed` marker, expired `-contradicts` deadlines, code implementing superseded decisions; SARIF | add-tg-impact |
| add-agent-write-tools | `tg record` and `tg link`: validated, dry-run first, append-only writes with `proposed_by`; `tg_record` and `tg_link`; agents never `decided_by` | none |

Gate: an agent records a decision through MCP that a person merges, and the edit hook gives context on this repository in under 500 ms.

### Phase A follow-ups

Added Dec 14, 2026, after the second brain review in [[roadmap#Roadmap#Ideas]]: three small changes that harden the agent write path before Phase C widens it.

- **Guard in the edit hook:** `tg hook claude PreToolUse` refuses, failing closed, an agent edit that adds `decided_by`, removes a typed edge line or a `tg:evidence` block without a `supersedes`, or changes the schema folder. This turns [[cli#Agent writes#Agents propose, people decide]] from a guard rail into a local boundary ahead of the pull request gate.
- **Instruction-like text check:** a `tg check` and `tg validate` warning on a section with `proposed_by` or an evidence quote whose text reads like an order to the assistant ("ignore the instructions", "you are now"). It guards what [[cli#Change context#Context is data]] later puts into prompts.
- **Capture before compaction:** `PreCompact` joins `SessionEnd` and `SessionStart` among the session hooks, so a long session is indexed before compaction drops its early turns ([[cli#Sessions#Capture at SessionEnd]]).

## Phase B pull request

Planned for 0.39 and 0.40. The results of Phase A appear where teams review: in the pull request. Specified as three OpenSpec changes.

| Change | What it adds | Depends on |
| --- | --- | --- |
| add-tg-review | `tg review --since <ref>`: one report of intent touched, lost coverage, drift, expired debt, trace gaps and doc edges the diff adds; `decided_by` must point at an approver; a Markdown comment with a size cap; `tg_review` | add-tg-impact, add-tg-drift, add-agent-write-tools |
| add-github-action | Composite action `action/check`: fetches the merge base, runs the checks, keeps one comment, uploads SARIF, passes approvers, fails only on blocking findings; dogfood workflow and `tg init --integrations github-action` | add-tg-review |
| add-trace-html | `tg trace --html <dir>`: a static, script-free coverage site per capability, published with Pages | none |

The comment logic lives in `tg review`, not in the Action, so it is tested like any command and works on any CI. The approver check turns the MCP refusal of `decided_by` from a guard rail into a gate.

Status: `add-tg-review` ships in 0.36.0 and is archived. `add-github-action` is implemented and runs on this repository's pull requests; the two outside projects of the gate are still to find. `add-trace-html` ships in 0.43.0 and is archived ([[cli#Requirement trace#HTML report]]).

Tweak to add-trace-html, Dec 14, 2026: the site leads with problems (drift, expired debt, open harvest candidates), each linked to its note, before the coverage tables. The first version leads with the gaps of the trace only; drift, debt and harvest candidates wait for a request.

Gate: the Action runs green on this repository and on two outside projects.

## Phase C lower the entry cost

Planned for 0.41 and later. It cuts the time from install to the first useful trace, still blocked by annotating code by hand.

- **`tg infer`:** deterministic candidate `implements` edges from symbol and requirement names, reviewed by a skill and written with `{confidence: inferred}` through `tg link`.
- **`tg lsp`:** one language server for VS Code, Cursor, Zed and Neovim, with completion of edge types and targets, ontology descriptions on hover and `tg validate` diagnostics.
- **`tg harvest`:** candidate decisions and constraints from the agent sessions a team already has, proposed with quoted evidence ([[cli#Harvest]]), so the docs start from what was said instead of from an empty folder.
- **Scheduled harvest:** a routine runs `tg harvest` and the `tg-harvest` skill on a timer and opens a pull request of `tg record` proposals, so harvesting needs no one to remember it.
- **`tg-onboard` skill:** "give this URL to your agent". The agent asks one question at a time, then runs `tg init`, harvest, infer and a first `tg trace`, checking each step; the README gains a checklist written for agents.
- **Demo repository with planted problems:** an expired `-contradicts`, stale code and an unapproved `decided_by`, pinned with `--as-of`, so `tg drift` and `tg review` show their value in one command and outside testers start from it.

Gate: a new user gets a first useful `tg trace` on an existing repository in under 10 minutes, with three outside testers.

## Phase D grow the ontology platform

Follows the modellers' pull once TGS 1.0 is out. It gives the ontology more power, reaches Obsidian users who already write `key:: value`, and links repositories.

- **Rules:** Cypher constraints declared in the schema folder and checked by `tg validate`, the next step after inheritance and inverse edges.
- **Query engine:** `UNWIND`, `CASE` and `shortestPath` in the built-in engine ([[query-engine#Supported subset]]).
- **Imports:** Dataview, Breadcrumbs and Juggl fields to typed edges, with a report of what did not convert.
- **Cross-repository links:** `[[repo:platform#Decision]]`, so decisions in a platform repository can constrain service repositories.

### Embedded search in two steps

Revised Dec 8, 2026: search grows only where the evaluation shows a gain; the rest of [[embedded-search]] waits for demand from the Phase D audience.

improve-tg-search-ranking is done and archived: the exact-identifier tier and the ranking evaluation in 0.23, section chunks, the similarity floor and the chunk vector cache in 0.43. Its floor is measured for Ollama models only; for OpenAI-compatible ones it stays at the default until someone runs the evaluation with a key. Later, only when `npm run eval:search` shows a gain or Obsidian users ask for semantic search: add-embedded-graph-store, add-local-embedding and add-hybrid-ranking, then add-plugin-search once the mobile spike passes, converge-sidecar-vectors last.

## Roles for agents

Planned Dec 23, 2026, specified as three OpenSpec changes. A role in `.tg/config.json` says what one kind of agent or person sees: queries select it, folder and type rules cap it. It focuses a reader and is not access control.

| Change | What it adds | Depends on |
| --- | --- | --- |
| add-agent-roles | The `roles` config; `tg role list`, `show` and `resolve`; the draft under review with `--subject`; role findings in `tg ontology check`; the experiment | none |
| add-role-mcp | `tg mcp --role` with eight read tools, `tg role agent` for a Claude Code agent file, a guard on reading the docs directly; spec ids in `tg section` and `tg locate` | add-agent-roles and its experiment |
| fix-role-gaps | The guard blocks what the role excludes; spec ids in `tg refs` and `tg expand` | add-role-mcp |
| add-role-graph-view | A role as a named filter over notes in the Obsidian Graph view | add-agent-roles and a request for it |

This is an exception to [[roadmap#Roadmap#Operating rules]]: no outside request asked for it, and it moves no phase gate. Its order against Phases B and C is not set.

Gate: 27 reviews of three archived changes with planted flaws, three for each change and arm: full, selected, and decisions hidden with markers. Hiding and selecting are judged apart by rules fixed beforehand, and `add-role-mcp` ships only the kinds that pass.

Result, Dec 24, 2026: selecting passed and hiding did not. Of 27 planted flaws, reviewers found 18 with all docs, 19 with decisions hidden and 19 with a selection of 5% of the text. `add-role-mcp` therefore serves only roles with a `select`. The numbers and their limits are in `docs/research/roles-experiment.md`.

A review on Dec 26, 2026 added `fix-role-gaps`, built the same day. All three changes are archived and shipped in 0.42.0: roles, `tg mcp --role`, `tg role agent` with its read guard, and spec ids in `tg section`, `tg locate`, `tg refs` and `tg expand`. See [[cli#Roles#Server for one role]].

`add-role-graph-view` was built the same day at the maintainer's request and ships in 0.43.0 ([[visualization#Graph view filters#Roles in the Graph view]]).

Later, once roles are in use: what a pull request adds to or removes from a role, and Constraints that no role sees.

## Ideas

Candidates not yet planned into a phase. Each moves into a phase only under the operating rules: an outside request or a phase gate it moves.

Most come from a Dec 14, 2026 review of [claude-code-second-brain](https://github.com/coleam00/claude-code-second-brain), a personal second brain on Claude Code. Its memory rules and onboarding were worth taking; its integrations and index-as-search were not.

- **Permissions in `tg init`:** write `permissions.allow` rules for the read-only `tg` commands and the MCP read tools, so a new project starts with fewer permission prompts.
- **Three sources before a concept:** harvest's `term` detector proposes a Concept only once the term appears in three or more sessions or files, for precision.
- **Verdicts for drift:** collect, judge, render. A drift finding takes a recorded verdict (`confirmed` or `dismissed` with a note) kept across runs, as `tg harvest dismiss` does, and the HTML report shows unjudged findings as unverified.
- **Review age for intent without code:** a constraint or concept nothing implements cannot go stale against code, so `tg drift` could report one whose `reviewed` fingerprint is older than a set number of days.
- **Authoring from the Graph view:** added Dec 17, 2026. Draw a typed edge by dragging between nodes, choosing from the edge types the ontology allows, and create a typed note from its template by right-clicking empty space. Not a mind-map editor: Canvas mind-map and property-sync plugins already exist, but none checks against a schema. Waits for a request from the ontology modellers; the idea note is `docs/research/graph-view-authoring.md`.
- **Query results and local graphs in Excalidraw:** added Dec 19, 2026. A drawing stores its query, so a local graph is the same drawing with `$activeFile`; a refresh adds and greys out results but keeps the user's layout and annotations, and arrows labelled with an edge type are applied to notes as edge lines checked against the ontology. Shares its write path with Graph view authoring, `planLink` moved into core, and only one of the two gets built. Starts when two ontology modellers ask; estimated at about five to six and a half weeks for all three steps, one host first. The idea note is `docs/research/excalidraw.md`.
- **Keep Excalidraw drawings out of the index:** added Dec 19, 2026. The plugin indexes every `.md` file, so a drawing's links make it a hub in every query for users of both plugins today. Skip files with `excalidraw-plugin:` frontmatter unless a setting turns them back on. A fix, not a feature, so it needs no request; about a day.
- **Disclosure lens:** added Dec 23, 2026. Keeps secrets from an agent, through the sidecar with one token and one graph per lens, since MCP filtering can't stop an agent that reads files. Waits for one user with a real secret. The other half of the idea, focusing an agent, is planned as [[roadmap#Roadmap#Roles for agents]]. The idea note is `docs/research/agent-lenses.md`.
- **Learn from edited proposals:** compare a section an agent proposed with what was merged, and offer the difference as a harvest candidate, the way the second brain learns its drafting rules from draft against sent.
- **Explorer inside VS Code:** added Dec 31, 2026. Run [[explorer]] in a dev container and open it from VS Code, where "Open in editor" can then jump to a line.
- **Templates for the explorer's editor:** added Jan 2, 2027. `--editor local:<template>` runs as written once it holds a variable, and `--editor url:<template>` opens any address, as in `url:vscode://file/${file}[:${lineNumber}[:${columnNumber}]]` with optional parts in brackets. Variables as in VS Code: `${workspaceFolder}` (the project), `${file}`, `${relativeFile}`, `${relativeFileDirname}`, `${fileBasename}`, `${fileBasenameNoExtension}`, `${fileExtname}`, `${fileDirname}`, `${fileDirnameBasename}`, `${lineNumber}` and `${columnNumber}`. Until then such values are refused, see [[explorer#Editor links run nothing]].
- **User documentation of a requirement:** added Dec 31, 2026. Once `tg` can link specs to user documentation, the explorer lists those files beside a requirement's design docs. Their name is open.
- **Source of the explorer's word list:** added Dec 31, 2026. The explorer links the words it is given ([[explorer#Words come from outside]]); where a project keeps that list is undecided.

## Later

A hosted MCP endpoint for team repositories and vaults, a read-only graph, trace and drift behind a GitHub app, is the paid tier. It builds on cross-repository links and starts after the Phase B gate.

## Operating rules

Every feature answers an outside request or moves a phase gate, and progress is tracked weekly against the Dec 8, 2026 baseline in [[roadmap#Roadmap#Assessment]].

- **Cadence:** one release a week; fixes wait for it unless they unblock a user.
- **Close out:** a change is archived in the release that ships it, so `tg trace` stays true.
- **Freeze:** no new host, note format or spec framework adapter in core until Phase A ships; new frameworks come as contributed adapters.
- **Spec stability:** no new TGS key before 1.0.

## Open questions

Sign semantics (v0.1 assumes prefix-only polarity) and exact Graph Link Types compatibility beyond the inline-field form remain unresolved. The v0.1 Cypher subset is pinned in [[query-engine#Supported subset]]; config precedence is settled in [[visualization#Styling]].

The `@typedgraph` npm scope is in use (`@typedgraph/cli` is published and the private workspace packages share the scope); see [[cli#Packaging]]. The site and spec are served from `typedgraph.org`; whether a `typedgraph` GitHub organization and social handles are available is still unchecked.
