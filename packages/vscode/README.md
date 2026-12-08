# Typed Graph for VS Code

Typed backlinks and a graph view for the markdown and code in your workspace, with no Obsidian required.

## What you get

- **Backlinks panel.** Open a note and see every note that links to it, grouped by edge type (`knows::`, `blocks::`, ...), with the sign (`-distrusts::` shows as a minus) and edge properties. Click to jump to the line.
- **Code and spec together.** Open a source file and see the `lat.md` sections its `// @lat: [[...]]` annotations point at. Open a section and see the source files that point back at it.
- **Graph view.** `Typed Graph: Open Graph` shows the active file's neighborhood; right-click or long-press a node to expand it, double-click to open it.
- **Whole project.** `Typed Graph: Open Full Graph` (or the *Whole project* toggle at the top of the graph panel) draws every node and edge of the index. Past `typegraph.fullGraphLimit` nodes it keeps the most connected ones and says how many it left out. *Active file* switches back.
- **Export.** `Typed Graph: Export Graph as HTML` saves one self-contained page (pan, zoom, click a node for its properties, same layout as the panel, nothing loaded from the network). `Typed Graph: Export Graph as PDF` saves a one-page vector PDF: sharp at any zoom, labels you can select and search, black on white whatever your theme, with the scope and the node and edge counts in its caption and metadata. Both are also buttons in the panel toolbar. An export writes only the file you choose in the save dialog, and the HTML contains the labels and properties of every node it draws, so check it before sharing. Labels outside Latin-1 (for example Cyrillic) show as `?` in the PDF; the HTML keeps them.

The Backlinks view title bar has buttons for Open Graph, Open Full Graph, Export HTML and Export PDF.
- **New typed notes.** `Typed Graph: New Typed Note` creates a note from a type in your schema folder with its template and generated ids (UUID, time-ordered UUID, timestamp or Luhmann). `New Child Note` and `New Sibling Note` branch a Luhmann id from the active note. Nothing is written until you run a command, and nothing is overwritten.
- **Inverse edges.** When an edge type declares `inverseEdge` (for example `works_at` with `inverseEdge: has_employee`), `Typed Graph: Write missing inverse edges in the vault` writes the missing end of each edge into the note at its other end, and `… of the current note` does it for the open note. Turn on `typegraph.inverseEdges.onSave` to do it whenever you save a note. Where the line goes, which end wins when the two disagree, and whether deletions are mirrored are settings, the same as in the Obsidian plugin.
- **Set up Typed Graph.** For projects without `lat.md/` or `tg` agent setup, one button runs `tg init` (a global `tg` if you have one, otherwise `npx @typedgraph/cli init`) in a visible terminal, after listing the files it will create or change and asking you to confirm.

## The `tg` CLI: lat.md, plus types

The extension reads the same files as [`tg`](https://www.npmjs.com/package/@typedgraph/cli) (`npm i -g @typedgraph/cli`), the command line that keeps a project's knowledge graph checked in CI and available to agents.

- **Drop-in for lat.md.** `tg locate`, `section`, `refs`, `expand` and `check` read the same `lat.md/` folder, section ids, `[[wiki]]` links and `@lat:` comments as [lat.md](https://www.npmjs.com/package/lat.md). A parity suite checks that `tg check` reports the same findings as `lat check`.
- **Typed links from code.** `// @tg: implements:: [[auth#Login]]` uses the same edge syntax as notes, so code, docs and specs form one typed graph.
- **Queries.** `tg cypher` runs openCypher over the section graph; `tg edges` lists annotations; `tg search` ranks sections lexically, or hybrid with embeddings.
- **Specs to code.** `tg trace` links OpenSpec requirements to the code that implements them, the tests that verify them and the docs that explain them, and reports the gaps.
- **Vault checks.** `tg validate` checks notes against their schema notes, with JSON or SARIF output for CI.

## Built for agentic flows

`tg init` (or the **Set up Typed Graph** button) prepares a project for coding agents: Claude Code, Codex, Cursor, GitHub Copilot, OpenCode, Kilo Code, Pi, Oh My Pi or any `AGENTS.md`-based agent. In a terminal it asks which agents you use and what to set up or update (`CLAUDE.md`/`AGENTS.md`/Cursor rules, hooks and MCP, skills, OpenSpec, code ontology), then writes and lists the files. `tg init --dry-run` only prints the diff.

- **Instructions and hooks.** A managed block in `CLAUDE.md` or `AGENTS.md`, plus prompt and stop hooks that point the agent at relevant sections and flag docs left stale by code changes.
- **MCP server.** `tg mcp` gives agents the same commands as tools: locate, section, search, refs, check, Cypher, edges and trace.
- **Skills in every agent's folder.** `tg-docs` keeps `lat.md/` in sync, `tg-graph` queries the section graph, `tg-trace` links requirements to code and tests, `tg-impact` finds what a change touches before and after the edit, and `tg-audit` turns spec drift into an OpenSpec change.
- **OpenSpec that annotates its own output.** tg rules in `openspec/config.yaml` make every generated task list annotate code with `implements`, tests with `verifies`, link the lat.md docs and end with `tg check` and `tg trace`.
- **Shared vocabulary.** A small code ontology (Decision, Requirement, Constraint, `implements`, `verifies`, ...) in `Types/`, with templates in `Templates/`, so **New Typed Note** creates a ready-to-fill Decision or Requirement.

The backlinks panel and graph view in this extension show what the agent sees.

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| `typegraph.schemaFolder` | empty | Folder whose notes declare types, used by the New Typed Note commands. Empty follows `schemaFolder` in the workspace's `.tg/config.json` (the `tg` CLI's config, re-read on every use), else `Types/`; a value here overrides it. |
| `typegraph.roots` | `["."]` | Folders, relative to the workspace folder, that form the graph. |
| `typegraph.ignore` | `["node_modules"]` | Folder names skipped at any depth. Dot folders are always skipped. |
| `typegraph.fullGraphLimit` | `2000` | Most nodes the Whole project graph draws. |
| `typegraph.inverseEdges.onSave` | `false` | Write the missing end of a saved note's inverse and symmetric edges into the notes they point at. |
| `typegraph.inverseEdges.placement` | `heading` | Where a missing end goes: `heading`, `end` of the note, or `frontmatter`. |
| `typegraph.inverseEdges.heading` | `Relations` | Heading the missing ends are written under. |
| `typegraph.inverseEdges.propertyWinner` | `declared` | Whose properties are kept when the two ends differ: the `declared` end or the `last-edited` note. |
| `typegraph.inverseEdges.deletionWinner` | `keep` | What happens to a lone end: `keep` always writes its other end; `declared` or `last-edited` mirror deletions, judged by that end. |

## Privacy

The extension reads files in your workspace and writes to them only when you run a command that does (New Typed Note, the inverse-edge commands) or turn on `typegraph.inverseEdges.onSave`. It collects no telemetry and makes no network requests; only the setup button, when you confirm it, runs a command that may download the CLI.

## Edge syntax

Typed edges look like `knows:: [[Bob]] {since: 2020}`; a leading `-` makes an edge negative. A note with `type: edge`, `from`, `to` and `edgeType` frontmatter is an edge note: it shows as an edge between its endpoints, not as a node. See the [project README](https://github.com/Volland/typedgraph) for the full syntax, the `tg` CLI and the Obsidian plugin.
