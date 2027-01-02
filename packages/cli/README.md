# tg — your docs, specs and code as one typed graph

[![npm](https://img.shields.io/npm/v/@typedgraph/cli)](https://www.npmjs.com/package/@typedgraph/cli)
[![license](https://img.shields.io/npm/l/@typedgraph/cli)](https://github.com/Volland/typedgraph/blob/main/LICENSE)

**`tg` keeps the design docs of a codebase linked to the code, checked in CI, and queryable by you and by your coding agents.** It is a drop-in replacement for [lat.md](https://www.npmjs.com/package/lat.md): it reads the same `lat.md/` folder and gives the same `check` verdicts, and it adds typed links from code, an openCypher query language, requirement tracing for OpenSpec and a one-command setup for nine coding agents.

```bash
npm i -g @typedgraph/cli
cd your-project
tg init          # pick your coding agents, it writes the setup
tg check         # links, code references, index files, section structure
```

One bundled file, no runtime dependencies, Node 20 or newer. Website: **[typedgraph.org](https://typedgraph.org/)** · Docs: **[typedgraph.org/docs](https://typedgraph.org/docs.html)**

---

## Why: the three places the truth lives

A codebase built with coding agents grows three kinds of text. **Requirements** say what the system must do. **Design docs** say why and how. **Code** says what actually happens. Each is useful on its own; the trouble is the gaps between them. A requirement says one thing while the code does another. A design doc describes a feature that changed a month ago. An agent, asked to change the login flow, greps for "login", finds six files and a stale paragraph, and guesses.

lat.md closed the first gap: design docs live in a `lat.md/` folder of cross-linked Markdown sections, code points at them with `// @lat: [[auth#Login]]`, and `lat check` fails the build when a link rots. That alone makes a repository far easier for an agent to read.

`tg` keeps all of that and makes the links mean something. A comment no longer just says "this function relates to that section". It says how:

```ts
// @tg: implements:: [[openspec:auth#Token expiry]]
export function refreshToken() { … }

// @tg: verifies:: [[openspec:auth#Token expiry#Expired token rejected]]
it('rejects an expired token', () => { … });
```

Once links have types, the repository becomes a graph you can ask questions of. Which requirements have no implementation? Which have code but no test? Which design sections does nothing point at? What does this function touch, and which tests prove it still works? Each of those used to be an afternoon of grepping. Now each is one command, and your coding agent can run the same commands itself, through hooks and an MCP server that `tg init` sets up.

We used it on this repository: [239 OpenSpec requirements traced to the code that implements them, the tests that verify them and the docs that explain them](https://typedgraph.org/blog-specs-that-know-their-code.html), including what an honest audit found on the way.

## What you get

**Docs that stay true.** `tg check` validates every `[[wiki link]]`, every `@lat:` and `@tg:` reference from code (down to the function or class), the index file of each folder and the structure of each section. Run it in CI, in a pre-commit hook, or let the agent's stop hook run it before it says "done".

**Typed, signed links — in code and in docs.** `@tg: implements::`, `verifies::`, `-contradicts::` (negative), `depends_on::` with properties such as `{since: 2}` above a declaration; and the same line in a doc section, so decisions, constraints and requirements link to each other with names:

```markdown
## Short-lived access tokens

Access tokens expire after 15 minutes and refresh tokens rotate on every use.

- motivated_by:: [[constraints#Session limit]] {weight: primary}
- supersedes:: [[decisions#Long-lived sessions]] {since: "2.3", reason: "audit finding"}
```

Each line is still an ordinary wiki link for lat.md, and a named edge with properties for `tg cypher`. Plain `@lat:` comments keep working unchanged.

**A query language over docs and code.** Sections, files and code symbols are graph nodes, so questions become openCypher:

```bash
tg cypher "MATCH (c:CodeSymbol)-[:implements]->(s:Section)
           RETURN s.title, count(c) AS functions ORDER BY functions DESC"
```

**Requirement tracing for OpenSpec.** `tg trace --gaps` lists every requirement that has no implementing code, no verifying test or no explaining doc. `tg init` teaches OpenSpec to keep it that way: it adds rules to `openspec/config.yaml` so every task list OpenSpec generates includes the `implements` and `verifies` annotations and a final `tg check` and `tg trace`.

**Setup for the agent you actually use.** `tg init` asks which coding agents you use (the ones it detects come ticked) and what to set up, then writes it:

| Agent | Instructions | Skills folder |
| --- | --- | --- |
| Claude Code | `CLAUDE.md`, hooks, MCP server | `.claude/skills` |
| Codex | `AGENTS.md` | `.agents/skills` |
| Cursor | `.cursor/rules/tg.mdc` | `.cursor/skills` |
| GitHub Copilot | `AGENTS.md` | `.github/skills` |
| OpenCode | `AGENTS.md` | `.opencode/skills` |
| Kilo Code | `AGENTS.md` | `.kilocode/skills` |
| Pi | `AGENTS.md` | `.pi/skills` |
| Oh My Pi | `AGENTS.md` | `.omp/skills` |
| Any other agent | `AGENTS.md` | `.agents/skills` |

Seven skills come with it: `tg-docs` (keep the docs in sync), `tg-graph` (query the graph), `tg-trace` (link requirements to code and tests), `tg-impact` (what a change touches, before and after the edit), `tg-audit` (find where specs and code disagree), `tg-migrate` (finish a migration from lat.md) and `tg-team` (the team map: who owns, knows and decided what, and which agent acts for whom). The team map's ontology is opt-in: `tg gen team-types.md > Types/team-types.md`. Re-running `tg init` only replaces its own marked blocks, and `tg init --dry-run` shows the diff without writing.

**The change loop, for agents and pull requests.** Five commands read the graph from the side of a change, each with `--json` and an MCP tool:

```bash
tg context src/auth/token.ts#refresh   # before an edit: constraints, decisions, requirements, debt, owners, tests
tg impact --since main                 # after it: what the diff touches, coverage it removes, tests to run
tg impact --since main --tests | xargs npx vitest run
tg drift --since main                  # code that moved on without its intent, debt past its deadline
tg review --since main --approvers alice --format markdown   # the pull request comment
```

`tg drift` reports code changed after the decision it implements; once someone re-reads it, `{reviewed: "fp:…"}` on the annotation records the declaration's fingerprint and keeps it quiet until the code changes again. A `-contradicts:: [[…]] {until: "2026-Q4"}` edge past its deadline is an error. `tg review` puts it all in one report: intent touched, binding constraints, lost coverage, the typed doc edges the diff adds, drift and the trace gaps of the requirements it touches. A `decided_by` the diff adds must name someone who approved the pull request.

**Every pull request, on GitHub.** `tg init --integrations github-action` writes `.github/workflows/typed-graph.yml`, which runs [`Volland/typedgraph/action/check@v1`](https://github.com/Volland/typedgraph/tree/main/action/check). The action keeps one review comment on the pull request up to date, uploads drift findings to code scanning, reruns when someone approves, and fails only on blocking findings: expired debt, an unapproved `decided_by`, a requirement left without code, or `tg check` and `tg validate` errors. `tg upgrade` moves the CLI version the workflow pins.

**Dashboards without an editor.** `tg dashboard tg.md/why.excalidraw.md --query 'MATCH (a)-[r:motivated_by]->(b) RETURN a, r, b' --write` draws the result as an Excalidraw drawing; run it again without `--query` to refresh it, keeping the layout you gave it.

**Agents write docs, people decide.** `tg record Decision --title … --summary … --edge "motivated_by:: [[…]]"` adds a typed section, `tg link <section> supersedes <target>` one edge line (or, from `src/a.ts#Class#method`, an `@tg:` comment) and `tg unlink` takes an edge away. Each shows a diff first and writes with `--write --base <hash>`, after checking the project with the edit in place; only `unlink` removes anything. Through MCP (`tg_record`, `tg_link`) an agent can never write `decided_by`, and `tg mcp --proposed-by "[[agents#Claude]]"` stamps every section it records with `proposed_by`.

**Search that needs nothing.** `tg search "how are tokens refreshed"` ranks sections lexically with no model to download and no key. Point it at Ollama or an OpenAI-compatible endpoint and it becomes hybrid lexical plus vector search.

**An ontology agents can read.** `tg init` installs a small code ontology (Decision, Requirement, Scenario, Constraint, Concept, Change, and edge types such as `implements`, `motivated_by` and `constrains`, each with its properties) as a schema in `Types/`, with a template per type in `Templates/`. `tg ontology` prints it, including any types your project adds, so agents use your names instead of inventing synonyms; `tg ontology check` flags edges with an unknown name (and suggests the right one), a wrong direction or an undeclared property. The instructions, skills and OpenSpec rules `tg init` installs teach agents this loop. It exports to W3C SHACL with `tg ontology export` and imports SHACL with `tg ontology import`; `tg schema` is an alias of `tg ontology`. With no schema notes in `Types/`, `tg cypher` and `tg ontology export` stop with exit 2 and `tg validate` reports a `missing-ontology` error, so a missing ontology never passes CI silently.

**Your choice of folder.** Keep docs in `lat.md/` to stay compatible with the `lat` command, or in `tg.md/` if lat.md means nothing to your team. An existing `lat.md/` always wins.

## tg and lat.md

`tg` follows lat.md's format exactly and is tested against `lat check` 0.12.2 on real projects, so you can switch either way at any time. lat.md is a separate open-source project by Yury Selivanov; Typed Graph is not affiliated with it.

| | lat.md | tg |
| --- | --- | --- |
| Folder format, section ids, wiki links, `@lat:` comments | ✓ | Same |
| `check` verdicts | Reference | Same findings, checked by a parity suite in CI |
| Typed, signed links with properties | — | From code (`@tg: implements:: [[…]] {since: 2}`) and between doc sections (`- motivated_by:: [[…]]`) |
| Ontology | — | `tg ontology` lists types and edge types; `tg ontology files`, `types` and `edgeTypes` list the schema files, type names and edge type names (`--plain` for scripts); `tg ontology check` validates written edges |
| Query language | Locate, refs, search | All of those, plus openCypher over docs and code |
| OpenSpec requirement tracing | — | `tg trace`, gap reports, OpenSpec rules and skill patches |
| Agent setup | Claude Code, Cursor, Pi, OpenCode | Nine agents, chosen in a setup checklist |
| Change impact, drift and pull request review | — | `tg context`, `tg impact`, `tg drift`, `tg review` |
| Agent writes | — | `tg record`, `tg link`, `tg unlink`: validated, a diff first, never `decided_by` through MCP |
| Migration from the other | — | `tg migrate`: typed files, typed links with metadata, typed code edges |
| MCP tools | 6 | 16 (adds `tg_cypher`, `tg_edges`, `tg_trace`, `tg_ontology`, `tg_context`, `tg_impact`, `tg_drift`, `tg_review`, `tg_record`, `tg_link`) |
| Search | Semantic, local model or API key | Lexical with no setup; hybrid with embeddings |
| Obsidian | Folder opens as plain Markdown | Plugin resolves ids on click, shows findings, draws the graph |
| Install | npm package with native grammars and a database client | One bundled file, no runtime dependencies |
| Code symbol parsing | Tree-sitter grammars | Regex finders for TS/JS, Python, Go, Rust, C |

Where lat.md is stronger, honestly: it parses code with real grammars, so unusual syntax and macros are found more reliably; it has semantic search without running anything else; and it is the original, with far more real-world use. When the two disagree on the format, lat.md is right by definition. The full comparison is in **[tg and lat.md compared](https://typedgraph.org/blog-tg-vs-lat-md.html)**.

**Moving from lat.md** is one command, and it brings the typed graph with it:

```bash
tg migrate --dry-run   # see the diff and the links it will leave plain
tg migrate             # do it
```

`tg migrate` swaps the lat block, `lat hook` commands and `lat` MCP entry for tg's (leaving everything else in your files untouched), types docs files whose path names their kind (`decisions.md` → Decision, `constraints.md` → Constraint, `tests/` → Scenario, ...), turns each plain link whose sentence names the relation into a typed edge with metadata, and upgrades `@lat:` comments to `@tg: implements::` and `verifies::`:

```markdown
Access tokens live 15 minutes because of [[constraints#Session limit]]. This replaces [[decisions#Long sessions]].

- motivated_by:: [[constraints#Session limit]] {since: "2026-03-02"}
- supersedes:: [[decisions#Long sessions]] {since: "2026-03-02"}
```

The relations come from your ontology, the cue words from the sentence (`because` → `motivated_by`, `replaces` → `supersedes`, MUST → `constrains {strength: must}`), the dates from `git blame`. It never guesses: links it cannot decide are listed with their sentence and candidates, and the `tg-migrate` skill lets Claude Code resolve them by reading the text. It refuses files with uncommitted changes, and a second run changes nothing. `--keep-lat` keeps your `@lat:` lines if you still run `lat check`.

## Commands

| Command | What it does |
| --- | --- |
| `tg init` | Set up the docs folder, agent instructions, hooks, MCP, skills, OpenSpec rules, code ontology, default agent roles (`--roles reviewer,security,qa` or `none`) and, with `--integrations github-action`, the pull request workflow |
| `tg check` | Validate links, code references, index files and section structure |
| `tg search <query>` | Find sections, lexical by default, hybrid with embeddings |
| `tg section <id>` / `locate` / `refs` / `expand` | Read a section, or a whole requirement by its spec id; find one by name, find what points at it, resolve `[[refs]]` in text |
| `tg cypher <query>` | Read-only openCypher over sections, code files and symbols |
| `tg edges` | List `@lat:` and `@tg:` annotation edges with type, sign and properties |
| `tg migrate` | Migrate a lat.md project: setup swap, typed files, typed links with metadata, `@lat:` → `@tg:` |
| `tg ontology` / `ontology files` / `ontology types` / `ontology edgeTypes` / `ontology check` | List the project's types and edge types from the ontology; list its schema files with their counts, or just the type or edge type names; check written typed edges against them |
| `tg context <target>` | The intent that binds code before you edit it, ranked, cited and cut to a token budget |
| `tg role list` / `show <name>` / `resolve <marker>` | What each role of `.tg/config.json` sees; `show --content --subject <change>` prints the text for a reviewer, with hidden decisions as markers. Focuses a reader, is not access control |
| `tg role agent <name> [--write]` | A Claude Code agent that reads the project only through the role: its own server, and a guard that keeps its file tools off docs and the folders the role excludes. Needs Claude Code 2.1.271 or later and a trusted folder |
| `tg impact <target> \| --since <ref> \| --staged` | What code or a diff touches, the coverage it removes and the tests to run |
| `tg drift` | Code newer than its intent, symbols newer than their docs, expired contradictions, code on superseded decisions; SARIF |
| `tg review --since <ref>` | The pull request summary of a diff, as text, JSON or a Markdown comment; checks that decisions were approved |
| `tg record <Type>` / `tg link` / `tg unlink` | Add a typed section, or add or remove one typed edge in the docs or in a code comment: validated, a diff first, written with `--write` |
| `tg trace --html <dir>` | The same trace as a static site with links to the code (`--repo-url`, `--ref`), for example for GitHub Pages |
| `tg trace [<capability...>] --gaps` | Which code implements, which tests verify and which docs explain each OpenSpec requirement |
| `tg validate` | Check a notes vault against its schema notes, with JSON or SARIF for CI |
| `tg ontology export` / `import` | Exchange the ontology with RDF tools as SHACL, or as an OWL 2 ontology with `--format owl` (`tg schema` is an alias of `tg ontology`) |
| `tg export` / `import` | Move notes between an Obsidian vault and a `lat.md/` folder or an OKF bundle |
| `tg sessions` | Opt in to reading this project's Claude Code and Codex transcripts into a local, redacted cache; list, show and search them |
| `tg harvest` | Candidate decisions and constraints from cached sessions that the docs lack, each with a quote and a dry-run `tg record` |
| `tg mcp` | MCP server over stdio for any agent; `--role <name>` serves only what a role with a `select` sees, with read tools (a focus, not access control) |
| `tg hook` | Agent hook handler (installed by `tg init`) |

Every command that prints JSON takes `--json[=pretty|compact|minify]` (any other command rejects it): `--json` alone pretty-prints, except for `locate`, `section`, `refs`, `expand`, `search`, `cypher`, `edges`, `init` and `upgrade`, which print one line (`--json=compact` does too, for now). Commands with a `--format` that takes `json` (`validate`, `drift`, `review`, `context`, `harvest`) also take `--format json:pretty`, `json:compact` or `json:minify`, and reject `--json` beside any other `--format`. Exit code 0 means clean, 1 means findings, 2 means a usage error.

The ontology lives in `Types/` unless you say otherwise: commands that read or write it (`cypher`, `ontology`, `validate`, `schema`, `migrate`, `init`, `upgrade`) take `--schema-folder dir`, and without the flag read `schemaFolder` from `.tg/config.json`. `tg init --schema-folder Ontology` records it there for you.

## Roles: a reviewer with less to read

A role in `.tg/config.json` says which part of the graph one kind of reader works from. Cypher queries select it, and excluded folders and types cap it. `tg init` offers three to start with, `reviewer`, `security` and `qa`, or write your own:

```json
{
  "roles": {
    "security": {
      "purpose": "Check that a change respects every constraint",
      "select": ["MATCH (c:Constraint) RETURN c", "MATCH (:Constraint)-[:constrains]->(x) RETURN x"],
      "exclude": { "types": ["Decision"] },
      "budget": 4000
    }
  }
}
```

```bash
tg role show security                # check what it sees before an agent uses it
tg role agent security --write       # a Claude Code agent behind the role
tg mcp --role security               # an MCP server for any other client
tg role show security --content --subject add-login   # one prompt: the role's docs and the draft to review
tg role resolve hidden:security/3f9a2c1b              # the hidden section a review cites
```

In 27 test reviews, agents that saw only a selection found as many planted flaws as agents that read all the docs, from 5% of the text ([the experiment and its limits](https://github.com/Volland/typedgraph/blob/main/docs/research/roles-experiment.md)). A role focuses its reader and is not access control. All keys are in the [roles reference](https://typedgraph.org/docs/roles.html#roles).

## Agent sessions and privacy

Reading agent transcripts is off until you run `tg sessions enable` in a project.

- **What is read:** the Claude Code transcripts in `~/.claude/projects/` and the Codex rollouts in `~/.codex/sessions/` whose working folder is this project, and nothing else. This includes messages you send while Claude Code is working and your answers to its questions. `tg sessions status` counts records that may hold a message it could not read.
- **Where it is stored:** a redacted copy in `.tg/sessions/`, which `tg sessions enable` adds to `.tg/.gitignore`. Tokens, keys, passwords in URLs, reads of `.env` files and the output of commands that print them are removed before anything is written. Put `tg:no-index` in any message to keep a session out, or `tg:private` to keep only an episode's tool names and files.
- **What never leaves the machine:** the cache and the transcripts. No command uploads them, no export or embedding includes them, and the graph holds session nodes only when you ask with `tg cypher --sessions`. What reaches git is the quote a person chose to record in an evidence block.
- **Turning it off:** `tg sessions enable --off` removes the setting and the hooks. `rm -rf .tg/sessions` deletes the cache, and `tg sessions prune --older-than <days>` deletes the sessions that ended before then.

## The rest of Typed Graph

`tg` is the command-line part of [Typed Graph](https://typedgraph.org/). The same graph engine powers an [Obsidian plugin](https://typedgraph.org/docs.html) with typed edges, a graph view and Cypher query blocks, and a [VS Code extension](https://marketplace.visualstudio.com/items?itemName=pavlyshyn.typegraph-vscode) with typed backlinks for notes and code.

Read more:

- [Why a typed graph for code](https://typedgraph.org/blog-why-typed-graph-for-code.html)
- [Specs that know where their code is](https://typedgraph.org/blog-specs-that-know-their-code.html)
- [tg: docs and code as one graph](https://typedgraph.org/blog-tg-cli.html)
- [Give your reviewer less to read: roles for agents](https://typedgraph.org/blog-agent-roles.html)
- [Using the code ontology](https://typedgraph.org/blog-code-ontology.html)
- [Install for Claude Code, VS Code, Cursor or Obsidian](https://typedgraph.org/install.html)

Issues and ideas: [github.com/Volland/typedgraph](https://github.com/Volland/typedgraph/issues). MIT licensed.
