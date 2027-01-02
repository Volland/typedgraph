# Changelog

All notable changes to the Typed Graph plugin, the `tg` CLI, the core library and the sidecar. The VS Code extension keeps its own [changelog](packages/vscode/CHANGELOG.md).

## 0.48.0 — 2027-01-02

You can now query your ontology as a graph and hide typed edges in Markdown comments, and checks are much faster on projects with many spec links. Most of this release is by [@cr7pt0gr4ph7](https://github.com/cr7pt0gr4ph7) (Lukas Waslowski).

### Added

- **`@typedgraph/explorer`**, a web page for exploring OpenSpec requirements. Run `npx @typedgraph/explorer` in a project with a `lat.md/` or `tg.md/` folder and open the link it prints.
  - Each requirement shows its scenarios with their tests, the code that implements it and the design docs that explain it, with the source beside it. Each capability has a page with its purpose and requirements. Docs sections show the same links from their side.
  - An overview with the gaps by capability and the pending changes, search from every page with `/`, and a switch from each page to its Markdown file.
  - Resting on a link shows what it leads to. Search takes a kind first, such as `function: login` or `design: token`, and the bar of the overview lists the requirements behind each figure.
  - Search also looks into the text of requirements and documents. `--full-text-search off`, or `fullTextSearch` in `.tg/explorer.json`, limits it to names. A static site searches names only.
  - A line below the results opens a help on the search operators. Click one to use it, or start with `?` to search the help.
  - Pages follow the files as they change. The explorer only reads, and listens on this machine only unless `--host` is given.
  - `build` writes the pages as a static site that works on GitHub Pages and other hosts, in any folder, and `preview` serves it to look at it first. `dev` is the live server and runs when no command is given. `.tg/explorer.json` holds a project's options, such as the output folder.
  - `--include-code`, `--include-tests` and `--include-design`, or `includeCode`, `includeTests` and `includeDesign` in `.tg/explorer.json`, set what the pages and a static site show of the code, the tests and the design docs: `full`, `stats` (only counts) or `off`.
  - The command's output is colored like that of `astro dev`; `NO_COLOR` and `FORCE_COLOR` work as in `tg`.
- **The ontology as a graph.** Every type, edge type, property, element, section and edge rule a schema note declares is now a node, typed by the new `schema` ontology in `ontologies/schema/` (`tgs:SchemaType`, `tgs:SchemaEdgeType`, `tgs:SchemaProperty`, ... with edges such as `tgs:subtype_of`, `tgs:has_property`, `tgs:allows_edge`, `tgs:edge_from`, `tgs:edge_to` and `tgs:inverse_of`). Each type and edge type points with `tgs:declared_by` (`rdfs:isDefinedBy`) at the `tgs:SchemaFile` that declares it.
  - The names start with `tgs:`, so your ontology can have its own `subtype_of` or `has_property`. Cypher writes them in backticks: `` MATCH (t:`tgs:SchemaType`)-[:`tgs:has_property`]->(p) RETURN t.name, p.name ``. The TGS 0.8 draft reserves `tgs:` names, and declaring one is not reported as `invalid-name`.
  - `tg ontology cypher '<query>'` queries the ontology alone; `tg cypher --ontology` joins it to docs and code with a `tgs:instance_of` edge from each typed node to its type (`inferred: true` for supertypes).
  - Both work behind a role, which gets the ontology `tg ontology` lists to it joined to the docs and code it may see.
  - MCP: `tg_cypher` takes `ontology: "only" | "join"`, also with `--role`; the sidecar's `cypher_query` and `POST /query` take `ontology: "off" | "join" | "only"`.
  - Obsidian: `graph-query` blocks take `ontology: off | join | only`, and the graph view has an Ontology selector.
  - VS Code: the graph panel has an Ontology scope and the command "Typed Graph: Open Ontology Graph".
- **Built-in ontology.** `ontologies/builtin/Types/builtin-types.md` declares `Section`, `CodeFile`, `CodeSymbol` and `Element` with the properties tg sets on them (required where tg always sets them), and the derived `contains` and `references` edge types. Copy it into `Types/` to see them in `tg ontology`, export them to SHACL or check notes typed with them by hand. Session nodes and edges such as `links_to` are not described. It is not part of the ontology gallery.
- **Edges in comments.** `<!-- @tg: motivated_by:: [[constraints#Session limit]] -->` in Markdown is an edge that readers of the page do not see. It works for every edge type, starts where a visible edge line in its place would, and `tg check` follows its link. `tg unlink` removes it with its comment.

### Changed

- **The GitHub Action finishes sooner.** After `tg check`, it runs `tg validate`, `tg drift` and both `tg review` reports at the same time, and no longer waits for code scanning to process its uploads.

### Fixed

- **`tg drift`, `tg review`, `tg ontology check` and `tg cypher` are fast on projects with many spec links.** They compared every `openspec:` or `adr:` link with every docs section to work out a spelling suggestion nobody saw. On a project with 732 sections and about 1,000 such links, `tg review` went from over 4 minutes to 2.4 s, with the same output.
- **`tg check` reads a source file once**, however many links point into it: 3.3 s to 0.6 s on the same project.
- **Code below a nested template string is found again.** After some template strings inside another one, or an escaped backtick, `tg` missed the declarations further down a TypeScript or JavaScript file. `@tg:` and `@lat:` comments there attached to the whole file, so `tg impact` and `tg review` reported false "Lost coverage" and `tg drift` compared the wrong fingerprint.
- **`Element` is a built-in type.** Like `Section`, `CodeFile` and `CodeSymbol`, the `Element` label tg gives element nodes no longer raises `unknown-type` when an ontology names it without declaring it.
- **Edges shown in code blocks.** An edge line or `@tg:` comment in a fenced block that is itself shown inside a longer fence (four backticks around three) is no longer read as an edge, and the edges after such a block are no longer skipped.

## 0.47.0 — 2026-12-26

`tg` can now create and refresh dashboard drawings without an editor.

### Added

- **`tg dashboard`.** Creates or refreshes an Excalidraw dashboard drawing from a query, the same drawing the Vaultdraw extension makes: a summary first, written with `--write`.

## 0.46.0 — 2026-12-26

`tg` can now write and remove edges in code comments, remove edges from docs, and read a project that holds Excalidraw drawings.

### Added

- **`tg unlink`.** Removes one typed edge line from a docs section, or one edge from a declaration's `@tg:` comment: a diff first, written with `--write`.
- **`tg link` writes code comments.** With `src/a.ts#Class#method` as the source it adds the `@tg:` comment above the declaration, checked before anything is written.
- **Excalidraw drawings.** A file with `excalidraw-plugin` frontmatter is one node: its links are checked, its text never makes an edge, and it needs no leading paragraph or index entry.

### Changed

- **The MCP tool `tg_link` can write code comments.** An agent may now name a declaration as the source, so the edge goes into a source file, checked the same way.

### Documentation

- A roles reference, and guides for agents and the Graph view, covering the roles `tg init` sets up since 0.45.0.
- The website has practical guides, audience paths and roles on the home page.

## 0.45.0 — 2026-12-26

`tg init` sets up roles for your agents, and its checklists fit small terminals.

### Added

- **Default roles in `tg init`.** A new project gets the roles `reviewer`, `security` and `qa` in `.tg/config.json`, each with a Claude Code agent such as `tg-reviewer`. In a terminal you tick the ones you want; `--roles qa` adds one by name and `--roles none` or `--skip roles` leaves them out. A project that already has roles gets none unasked, and your own are never changed.

### Changed

- **`tg ontology check` accepts a role that has nothing to see yet.** A role that sees nothing is reported only when the project has something of every type its queries name.

### Fixed

- **OpenSpec is visible again in the `tg init` checklist.** In a short or narrow terminal the spec framework list scrolled OpenSpec, its first option, off the top, and every key press left a copy of the list behind. The list now fits the terminal.
- **`tg init` says when a chosen spec framework is missing.** With no file to change, `tg init --only specs --spec openspec` said "already set up" and dropped the note with the command that installs OpenSpec.

## 0.44.0 — 2026-12-26

The manuscript and technical book ontologies answer an editor's questions: who read which version of a chapter, what is still unsettled, and what may be printed.

### Added

- **Reviews name what was read.** `reviews:: [[ch01]] {fingerprint: "…"}` links a review to each chapter it covers, so a review without findings counts too.
- **`BookReview` in `techbook`.** A review with the audience it was `reads_as`, by a person or an agent, and the `model` that wrote it.
- **`borrows_from` in `techbook`.** Text, code or a figure taken from a source, with its `permission` and `credit` line.
- **More about a finding.** Kinds `code` and `wording`, status `deferred`, and `finding` and `rule` to recognize it later. Severities and statuses now say what they mean.
- **More about the book.** `promise` on books and chapters, `origin` (author, ai-assisted, ai-generated) on chapters and figures, `expected` output and `tested_with` versions on listings, and `solution` on exercises. An `Idea` can list the words to `avoid` for it. A claim can be `supported_by` a listing or an example.

### Changed

- **An `Audience` is no longer `primary` by default.** Notes that state their priority are unaffected.

### Fixed

- **The README query for blocking comments misses nothing.** It now finds comments without a written status, and accepted or deferred ones that are not fixed yet.

## 0.43.0 — 2026-12-26

See your graph through a role in Obsidian, publish a trace report as a web page, and find text deep in long sections with `tg search` when embeddings are on.

### Added

- **Roles in the Graph view.** Pick a role from `.tg/config.json` as a filter in the Obsidian Graph view, to see the notes that role sees.
- **`tg trace --html <dir>`.** Writes the trace as a static site without scripts: the gaps first, then one page per capability with the code and tests behind each requirement. `--repo-url` and `--ref` turn code locations into links. This repository publishes its own at [typedgraph.org/trace](https://typedgraph.org/trace/).
- **`TG_SEARCH_MIN_SIMILARITY`.** The lowest similarity that counts as a hit in `tg search` with embeddings. The default is 0.55 with Ollama and 0.2 otherwise.

### Changed

- **`tg search` with embeddings reads whole sections.** Long sections are embedded in pieces, so text at the end of one is found, and an edit embeds only the pieces it changed. The first search after the upgrade embeds your docs once more. Search without embeddings ranks as before.

### Fixed

- **A search for nonsense no longer returns five sections** just because embeddings are on: sections too unlike the query are left out. With some models, such as `embeddinggemma-2`, this needs a higher `TG_SEARCH_MIN_SIMILARITY`.

## 0.42.0 — 2026-12-26

A role gives an agent the part of the graph its job needs: a reviewer sees constraints and pending requirements, not the whole docs folder. Declare roles in `.tg/config.json` and serve one with `tg mcp --role`.

### Added

- **Roles in `.tg/config.json`.** Each role has a `purpose`, optional Cypher queries (`select`) for what it sees, folders and types it never sees, and a token `budget`. `tg role list` shows what each role sees and what it costs, `tg role show <name>` prints it, and `tg role resolve <marker>` tells you what a hidden decision was. A role focuses a reader; it is not access control.
- **`tg mcp --role <name>`.** An MCP server with eight read tools that answer only from what the role sees. The role needs a `select`.
- **`tg role agent <name> --write`.** Writes a Claude Code agent that reads the project through its role: its own server, and a hook that keeps `Read`, `Grep` and `Glob` off the docs, specs, notes and the folders the role excludes. Needs Claude Code 2.1.271 or later and a trusted folder.
- **Requirement ids in `tg section`, `tg locate`, `tg refs` and `tg expand`.** `tg section "openspec:auth#Token refresh"` reads a requirement or scenario, and an id that does not exist gets the nearest one as a suggestion.
- **Reading order in Markdown books.** `includes::` lines of a Markdown note get an `order` from their position, as AsciiDoc includes do; an `order` you write wins. The manuscript ontology has Markdown templates for the manuscript, its parts and chapters.

### Changed

- **`tg ontology check` checks roles.** It reports a role whose query fails or that names an unknown type.

### Fixed

- **`tg expand` accepts requirement ids.** A prompt with `[[openspec:…]]` in it was sent back as a wrong reference, also by the prompt hook.

## 0.41.0 — 2026-12-26

`tg` reads Markdown notes outside the docs folder, so a book, a slip box or any folder of typed notes joins the graph that `tg cypher` and your agents query.

### Added

- **Markdown in `notes`.** The `notes` list of `.tg/config.json` now reads Markdown files as well as `.adoc` ones. Each is one node with its frontmatter as type and properties, so `MATCH (c:Chapter {status: "draft"}) RETURN c.title` works on `manuscript/`. `tg check`, `tg ontology check`, `tg locate`, `tg section`, `tg search` and `tg context` cover them too.
- **Folders in `notes`.** An entry may be a folder, and `!` takes files or folders back out: `{ "notes": ["manuscript", "resources", "!manuscript/drafts"] }`. The docs, schema and templates folders are never read as notes.
- **Links between notes and docs.** A note can link a `lat.md/` or `tg.md/` section, and a section can link a note. When both have the same name, the docs folder keeps it.
- **An ontology for technical books.** `ontologies/techbook` joins a Markdown book to the notes it grew from and the feedback on it: chapters with a stage, gate result and overrides, audiences, claims, examples, listings, figures, exercises, agent reviewers and lessons. It builds on the manuscript and zettelkasten ontologies and is on the website's gallery.
- **Warnings for silent mistakes.** `tg check` warns when `notes` matches no file and when a Markdown note links to nothing.

### Changed

- **Entries without an extension read Markdown.** `book/**` used to pick only the `.adoc` files; write `book/**/*.adoc` to keep that.
- **`tg ontology check` covers notes.** Typed edges and types in `.adoc` notes are checked as well, so a project with AsciiDoc notes may see new findings.

## 0.40.1 — 2026-12-15

Fixes for the Obsidian plugin review.

### Fixed

- **No lookbehind in session titles.** The title of a harvested session is cut with a plain regex, so the plugin loads on iOS before 16.4.
- **Lint clean-up.** An unused import, two unbound methods in the Turtle writer and several needless type assertions are gone.

## 0.40.0 — 2026-12-15

The ontology gets one name and more reach, and output becomes scriptable. `tg schema` folds into `tg ontology`, which now lists its schema files and declared names; Cypher accepts any name a backtick can hold; `--json` picks its layout, `--plain` promises a format that never changes, and `--[no-]color` and `--[no-]interactive` override what `tg` guesses from the terminal. `--json` is now refused where a command prints no JSON or another `--format` asks for different output: see *Changed*.

Every change in this release was contributed by Lukas Waslowski ([@cr7pt0gr4ph7](https://github.com/cr7pt0gr4ph7)). Thank you!

### Added

- **`--json=<layout>`.** ([#58](https://github.com/Volland/typedgraph/pull/58)) `--json` takes an optional layout: `pretty` (indented), `minify` (one line) or `compact` (for now the same as `minify`). `--json` alone keeps each command's layout from before, and every command now follows the layout asked for. The MCP server asks for compact JSON, so agents spend no tokens on indentation.
- **`--plain`.** ([#51](https://github.com/Volland/typedgraph/pull/51)) Output for scripts on `tg ontology files`, `types` and `edgeTypes`: a format promised never to change, never colored. `--plain` with `--json` is a usage error.
- **Escaped names everywhere in Cypher.** ([#57](https://github.com/Volland/typedgraph/pull/57)) A doubled backtick inside an escaped name stands for one backtick (`` `a``b` ``), function names and parameters may be escaped (`` `toUpper`(x) ``, `` $`my param` ``), an empty name (` `` `) is a syntax error, and an escaped name spanning lines no longer shifts the line numbers of later errors.
- **Any name for types, edge types and properties.** ([#57](https://github.com/Volland/typedgraph/pull/57)) A schema may declare names such as `Legal Entity` or `works for`, which queries write in backticks. `invalid-name` now covers type names too and shows the backtick form of the name, for example `` `Legal Entity` ``. TGS 0.8 gains section 2.2 *Names* (plain, edge line and quoted names) and the conformance example `13-names`.
- **Dataview keys on edge lines.** ([#57](https://github.com/Volland/typedgraph/pull/57)) Edge lines accept every key Dataview accepts for a full-line inline field: `Works for:: [[Acme]]`, `**knows**:: [[Bob]]` (read as `knows`), `a/b`, `due 📅`, and whitespace before `::`. One shared matcher replaces the edge-line regexes that the parser, the exporters, `tg record` and the inverse-edge writer each kept.
- **`--format json:<format>`.** ([#58](https://github.com/Volland/typedgraph/pull/58)) `tg validate`, `tg drift`, `tg review`, `tg context` and `tg harvest` take `--format json:pretty`, `json:compact` or `json:minify`, which pick JSON and lay it out as `--json=<format>` does. Beside a different `--json=<format>` (`--json=minify --format json:pretty`) they are a usage error; `--json` alone goes with any of them.
- **`--json=<Tab>` completes the layouts.** ([#58](https://github.com/Volland/typedgraph/pull/58)) The bash, zsh, fish and PowerShell completion scripts complete `--json` to `--json=` and then offer `pretty`, `compact` and `minify`; after `--json ` with a space, the next word still completes as a command or argument.
- **`tg ontology` lists its schema files.** ([#51](https://github.com/Volland/typedgraph/pull/51)) The header counts the schema notes read, and a new `Schema files` block lists each one with the types and edge types it declares, so you can see where a declaration comes from at a glance. `--json` and the `tg_ontology` MCP tool give the same list as `files`.
- **`tg ontology files`**. ([#51](https://github.com/Volland/typedgraph/pull/51)) Prints just the schema notes, one per line with their type and edge type counts.
  - `--plain` prints only their paths, one per line, for scripts. Like every `--plain` output it is never colored, and its format will never change.
  - `--json` prints an indented array of `{relativePath, types, edgeTypes}` with the names each note declares.
- **`tg ontology types` and `tg ontology edgeTypes`.** ([#51](https://github.com/Volland/typedgraph/pull/51)) Print the declared type or edge type names, one per line. `edgeTypes` is also `edgetypes`. `--plain` fixes that format for scripts, and `--json` prints the `types` or `edgeTypes` part of `tg ontology --json`.

### Changed

- **JSON drops `messageParts`.** ([#58](https://github.com/Volland/typedgraph/pull/58)) The internal markup used to color messages in text output is left out of every JSON document, as the commands that print findings already did.
- **`--json=<layout>` beside a different `--format json:<layout>` is a usage error.** ([#58](https://github.com/Volland/typedgraph/pull/58)) `--json=minify --format json:pretty` exits 2; before, the `--format` layout won.
- **`--json` only where there is JSON.** ([#58](https://github.com/Volland/typedgraph/pull/58)) A command that prints no JSON (`tg import`, `tg reindex`, `tg gen`, `tg mcp`, `tg completion`, `tg help` and the hooks) now rejects `--json` with `tg <command> does not print JSON; leave out --json` and exits 2, instead of ignoring it and printing text. Help and shell completion offer `--json` only on the commands that take it, and `tg --help` no longer lists it among the global options.
- **`--json` beside another `--format` is a usage error.** ([#58](https://github.com/Volland/typedgraph/pull/58)) `tg context`, `tg harvest`, `tg drift`, `tg review` and `tg validate` given `--json` with a `--format` that is not `json` or `json:<format>` (such as `--json --format md`) print `--json and --format md ask for different output; give one of them` and exit 2. Before, `context` and `harvest` printed JSON and the others printed the `--format`.
- **`--[no-]color` replaces `--no-color`.** ([#42](https://github.com/Volland/typedgraph/pull/42)) `--color` turns color on where it would otherwise be off, such as output piped to a file or with `NO_COLOR` or `FORCE_COLOR=0` set; `--no-color` still turns it off. With both, the last one written wins. Without either, `NO_COLOR`, `FORCE_COLOR` and the terminal check decide as before.
- **`--[no-]interactive` overrides the terminal check.** ([#42](https://github.com/Volland/typedgraph/pull/42)) `--no-interactive` keeps `tg init` and `tg upgrade` from asking even at a terminal, and `--interactive` lets them ask where `tg` would otherwise not; with both the last one written wins. Without either, `tg` still asks only when stdin and stdout are a terminal.
- **`tg schema` is `tg ontology`.** ([#59](https://github.com/Volland/typedgraph/pull/59)) SHACL and OWL export and import moved to `tg ontology export` and `tg ontology import` (`--format shacl|owl`), and `tg schema` is now an alias of `tg ontology`, since the ontology and the schema are the same declarations: `tg schema export` and `tg schema import` keep working, and `tg schema` and `tg schema check` list and check the ontology. `tg help ontology` lists the two under `Import and export:`, and `tg --help` lists `ontology` under `Manage the ontology:` (formerly `Manage the ontology and schema:`).

## 0.39.1 — 2026-12-15

Two fixes to CLI help, contributed by Lukas Waslowski ([@cr7pt0gr4ph7](https://github.com/cr7pt0gr4ph7)). Thank you!

### Changed

- **Full alias paths in help.** ([#55](https://github.com/Volland/typedgraph/pull/55)) The `Aliases:` line of a command's help names each alias by its full path, as it is typed: `tg sync --help` shows `Aliases: tg inverses`, and a sub-command's alias shows as `tg <parent> <alias>`.

### Fixed

- **`tg sync --heading` placeholder styled as a default.** ([#56](https://github.com/Volland/typedgraph/pull/56)) In colored help, the `Relations` placeholder of `--heading` now takes the default color like `--schema-folder Types`, and a test makes sure no raw placeholder of a real command leaves text unstyled.

## 0.39.0 — 2026-12-12

Agent sessions become evidence for team memory. `tg sessions` reads the project's Claude Code and Codex transcripts into a local, redacted cache that never leaves the machine, `tg harvest` lists the decisions made in them that no doc records yet, each with its quote, and `tg context` shows the recent episodes that touched a file. Everything is off until a project runs `tg sessions enable`.

### Added

- **Agent sessions as evidence.** `tg sessions enable` lets a project read its own Claude Code and Codex transcripts into a local, redacted cache in `.tg/sessions/` that git ignores. `tg sessions index`, `list`, `show`, `search`, `status` and `prune` work on the cache, and `SessionEnd` and `SessionStart` hooks keep it current before Claude Code deletes transcripts after 30 days. A section cites what was said in a `<!-- tg:evidence -->` block of `evidenced_by:: [[session:claude/5f1c2a9e#t11]] {quote: "...", at: 2026-12-10}` lines, which lat.md's validator does not see. `tg check` reports a session link outside the block and an anchor it cannot read here as info, and `tg record` and `tg link` refuse a quote the cited turn does not hold. `tg gen session-types.md` prints the opt-in session ontology, and `tg cypher --sessions` adds session and episode nodes. The MCP server lists `tg_sessions_search` and `tg_sessions_show` when sessions are enabled.
- **`tg harvest`.** Lists candidate decisions, constraints and concepts from cached sessions that no section records yet: corrections after an edit, refused edits with a reason, `tg_record` dry runs never applied, reverted approaches, decision phrases and definitions. Each comes with its quote, the files it touched, whether that code survives, the intent that already binds it and a dry-run `tg record` or `tg link` to run. `tg harvest dismiss` hides a candidate. The `tg-harvest` skill and the `tg_harvest` MCP tool use it, and `npm run eval:harvest` measures it on synthetic transcripts.
- **Episodes in `tg context`.** With sessions enabled, the agent episodes that edited a target file in the last 90 days follow the intent, newest first, with their quoted opening prompt; `--episodes <n>` sets how many, `0` none.

## 0.38.0 — 2026-12-12

Every change in this release was contributed by Lukas Waslowski ([@cr7pt0gr4ph7](https://github.com/cr7pt0gr4ph7)). Thank you!

Schemas export to and import from OWL 2, `.tg/config.json` sets how notes are parsed and synced for the CLI, Obsidian and VS Code alike, frontmatter edges carry properties, and the CLI gets colored, restructured help with shell completion. `tg inverses` is now `tg sync` (the old name still works), and commands that need the ontology fail when there is none. The TGS 0.8 draft gains the OWL mapping; TGS 0.7 stays the latest published specification.

### Added

- **Additional help topics.** ([#40](https://github.com/Volland/typedgraph/pull/40)) `tg help <topic>` prints a help topic, a text about something other than one command, and `tg help` lists the topics under `Additional help topics:`. The topics:
  - `tg help topics` lists the help topics.
  - `tg help commands` lists every command and sub-command in one alphabetical list.
  - `tg help aliases` lists the aliases of commands and help topics.
  - `tg help diagnostics` lists the finding codes of `tg check`, `tg ontology check`, `tg okf check`, `tg validate`, `tg drift`, `tg review`, `tg record` and `tg link`, and what each means. The SARIF output of `tg validate` now describes all of its codes, including the 14 its rule table lacked (type inheritance, type names, edge notes, annotations and document structure).
  - `tg help config-file` describes the config file and the keys it supports.
- **Shell completion.** ([#40](https://github.com/Volland/typedgraph/pull/40)) `tg completion bash|zsh|fish|powershell` prints a completion script for command and sub-command names, options and their values: choices, comma-separated values, files and folders, and section ids. The script holds the whole command tree, so Tab is instant. Only section ids come from the project, through `tg completion sections`. Regenerate the script after upgrading `tg`.
- **OWL export of schemas.** ([#43](https://github.com/Volland/typedgraph/pull/43)) `tg schema export ontology.ttl --format owl [--ontology-iri iri] [--ontology-version-iri iri]` and the plugin command *Export schemas as OWL* write the schema folder as one OWL 2 DL ontology in Turtle, with the same IRIs as the SHACL export. Reasoners, Protégé and other ontology tools can load it. The ontology IRI is the base IRI without a trailing `#` or `:` (`--base https://example.org/people#` gives `<https://example.org/people>`), unless `--ontology-iri` names another, and `--ontology-version-iri` adds an `owl:versionIRI`; a SHACL export ignores both options. In the plugin, the settings *OWL ontology IRI* and *OWL ontology version IRI* do the same.
  - Types become `owl:Class`es. A frontmatter property becomes one datatype or object property with a union domain, and its `required`, single-value and `values` constraints become restrictions on the declaring class. A property with different kinds on different types has no range, and each type restricts it to its own datatype.
  - Edge types become object properties with `rdfs:domain` and `rdfs:range`. The edges of a type become `allValuesFrom`, `someValuesFrom` and cardinality restrictions. Edge properties become annotation properties tied to their edge with the new term `tgs:edgeType`.
  - A loss report names what OWL cannot express: allowed-edge lists, defaults, constraints on edge properties, terms of other vocabularies and conflicting roles. The CLI prints it, `--json` returns it as `losses`, and the plugin shows it in a dialog.
  - Inheritance and inverse edges carry over: `is` becomes `rdfs:subClassOf` and each type's own restrictions stay on its class, an inverse name becomes an object property with `owl:inverseOf`, and a symmetric edge type is an `owl:SymmetricProperty`. `abstract` is kept as `tgs:abstract` and reported, because OWL cannot forbid direct instances of a class.
  - OWL describes meaning and does not validate notes: use `tg validate` or the plugin for that.
- **OWL import of schemas.** ([#43](https://github.com/Volland/typedgraph/pull/43)) `tg schema import ontology.ttl --format owl` and the plugin command *Import OWL ontology* read an OWL 2 ontology in Turtle into schema notes, placed like a SHACL import (`--layout`, `--into`, which defaults to `Ontology`, and `--force`).
  - An exported ontology reads back into the schema it came from, except what the export reported as lost, and exports again byte for byte. To make that hold, the export marks link properties with `tgs:kind "link"` and writes an edge entry that constrains nothing as `owl:allValuesFrom owl:Thing`.
  - Ontologies from Protégé and other tools import too: every class becomes a type named by its plain label or local name, `rdfs:domain` and `rdfs:range` place properties and give edge types their ends, and `owl:FunctionalProperty`, `owl:SymmetricProperty`, `owl:inverseOf`, `owl:cardinality 1` and `owl:someValuesFrom` are read.
  - A loss report names what TGS cannot express, such as `owl:equivalentClass`, disjointness, transitive properties, qualified cardinalities, individuals and `owl:imports`, and what the import had to guess, such as edge restrictions that close a class's allowed edges. The CLI prints it, `--json` returns it as `losses`, and the plugin shows it after the import.
- **Built-in `owl` prefix.** ([#43](https://github.com/Volland/typedgraph/pull/43)) A schema note can write `uri: owl:Thing` without declaring `owl` under `prefixes:`, like `rdf`, `rdfs`, `xsd`, `sh`, `schema`, `foaf` and `tgs`.
- **Specification (TGS 0.8 draft).** ([#43](https://github.com/Volland/typedgraph/pull/43)) The draft adds the built-in prefix `owl` (section 7), the OWL mapping (section 14) with its import and round trip (sections 14.8 and 14.9), OWL exporter and OWL importer conformance levels (section 15), the value `link` of `tgs:kind`, the term `tgs:edgeType` and conformance example `12-owl`, with an expected `ontology.ttl` for examples 05, 09, 10 and 12. It adds no key.
- **Frontmatter edges from `.tg/config.json`.** ([#47](https://github.com/Volland/typedgraph/pull/47)) `"parser": {"frontmatterEdges": true}` makes `tg validate` and `tg sync` read frontmatter links as edges by default. `--frontmatter-edges` and the new `--no-frontmatter-edges` override it either way. The Obsidian plugin's "Sync settings with .tg/config.json" now also syncs "Frontmatter links as edges" with that key; it writes the key only when the file already names it or the setting is on.
- **Inverse edge options from `.tg/config.json`.** ([#47](https://github.com/Volland/typedgraph/pull/47)) `"sync": {"inverseEdges": {"placement", "heading", "propertyWinner", "deletionWinner"}}` sets the defaults of `tg sync --placement`, `--heading`, `--property-winner` and `--deletion-winner`. The Obsidian plugin syncs its inverse edge settings with those keys. "Write inverse edges on save" stays a per-vault setting. `parser` holds options for how notes are read, `sync` options for commands that rewrite notes to keep them consistent.
- **Edge properties in frontmatter.** ([#52](https://github.com/Volland/typedgraph/pull/52)) With frontmatter edges on, a mapping in a property is one edge with properties. Its target goes under the edge type's own key, and every other key is an edge property:

  ```yaml
  extends:
    - extends: "[[Typed Links in Practice]]"
      adds: ["[[Graph Databases]]", "[[Information Retrieval]]"]
  ```

  This reads as `extends:: [[Typed Links in Practice]] {adds: ["[[Graph Databases]]", "[[Information Retrieval]]"]}`.
  - `_:` also names the target and wins over the type-named key, which then becomes an ordinary property.
  - A single mapping can stand in for the list.
  - A target listing several links gives one edge per link.
  - A target without a link, or a property whose value is a mapping, gives an `edge-syntax` finding.
  - Mappings with neither key are left alone, as before.
  - The example vault declares `extends` between papers.

### Changed

- **`tg inverses` is now `tg sync`.** ([#40](https://github.com/Volland/typedgraph/pull/40)) The command that writes the missing end of inverse and symmetric edges is renamed `tg sync`, with the same options, output and exit codes. `tg inverses` keeps working as an alias.
- **Improve `tg help` output.** ([#40](https://github.com/Volland/typedgraph/pull/40)) The layout and output of `tg help` and `tg help <command>` has been improved in multiple aspects:
  - **Colored help.** `tg --help`, `tg <command> --help` and `tg help <command>` are colored like the rest of tg's output, and stylable through themes.
  - **Layout & wrapping.**
    - **Wrap lines at 80 characters.** Usage lines wider than 80 columns wrap between their arguments and options.
    - **Restrict label column to 22 characters.** The label column of options, commands, arguments etc. is at most 22 characters wide instead of 30 to improve readability.
    - **Larger indent.** Options, commands, sub-commands, arguments and exit codes are indented by three spaces instead of two, mirroring e.g. `git`.
  - **New help sections.**
    - **Section ordering.** The ordering of the help sections has been changed: usage, summary, sub-commands, options, exit codes, related topics.
    - **New `Aliases:` section.** A command (or sub-command) can declare `aliases`, other names it can be invoked by. These are included in shell completion, and shown by `tg help <command>` in a new `Aliases:` section.
    - **New `Exit codes:` section.** A command can declare its exit codes in `Command.exitCodes`, which is shown by `tg help <command>` under a new `Exit codes:` section.
    - **New `See also:` section.** A command or help topic can name related commands and help topics in `Command.seeAlso`, which is shown by `tg help <command>` under a new `See also:` section.
  - **Small tweaks.** A few small things have been changed in the output of `tg help`.
    - **Reference subcommands by full path.** Subcommands are listed by the path you type (`ontology check`), and a command that also runs on its own lists that main command first (`ontology`).
    - **Optional arguments now read `[<name>]` instead of `[name]`.** Examples: `tg [<options>] <command> [<args>]`, `tg okf check [<dir>]`, `tg trace [<capability...>]`. A raw placeholder or bare choices keep their plain brackets (`tg check [md|code-refs|index|sections]`).
- **Error handling in the CLI.** ([#40](https://github.com/Volland/typedgraph/pull/40))
  - **Similar commands.** An unknown command is reported as `tg: unknown command "xx"; run tg --help`, followed by the most similar commands (that is, `tg chek` suggests `check`, `tg help ontology chek` suggests `ontology check`).
- **Colored names in `tg validate`.** ([#40](https://github.com/Volland/typedgraph/pull/40)) The messages of `tg validate` color the names they mention, as `tg ontology check` does. The plain text and `--json` output are unchanged.
- **`tg sync --placement frontmatter` keeps edge properties.** ([#52](https://github.com/Volland/typedgraph/pull/52)) The missing end is written as a mapping:

  ```yaml
  hasEmployee:
    - hasEmployee: "[[Ada]]"
      role: engineer
  ```

  Before, it was written as a plain link and its properties were dropped.
  - The edge goes into whatever the property already holds: nothing, a link, a block or flow list, or a single mapping.
  - The target goes under `_` when a property has the edge's name.
  - The Obsidian and VS Code "Write missing inverse edges" commands and on-save sync do the same.
  - When the end that loses a property mismatch is in frontmatter, its entry is rewritten in place, so plain links written by earlier versions get their properties. An entry that lists several links is reported as a `skip`.
  - YAML comments in frontmatter are kept, including those on the keys of a rewritten entry.
- **SHACL and OWL exports declare only the prefixes they use.** ([#43](https://github.com/Volland/typedgraph/pull/43)) The Turtle header lists the base prefix and the prefixes of the terms the document writes, instead of every built-in and vault prefix. A prefix declared in the vault that no `uri` uses is no longer exported. The expected `shapes.ttl` and `ontology.ttl` of the conformance examples changed accordingly.
- `examples/10-inverse-edges/ontology.ttl` is now the exporter's output. A named inverse uses its own `uri` as its IRI, as in the SHACL export (`schema:employee`, not `:hasEmployee`), and carries `owl:inverseOf` itself. ([#43](https://github.com/Volland/typedgraph/pull/43))

### Fixed

- **No schema notes is an error.** ([#50](https://github.com/Volland/typedgraph/pull/50)) When the schema folder (`Types/`, `--schema-folder` or `schemaFolder` in `.tg/config.json`) is missing, is not a directory or holds no schema note (a `*.md` note directly inside it whose frontmatter parses as a YAML mapping), the commands that need the ontology now fail instead of carrying on with an empty one. They use the message `tg ontology` already prints: `No ontology declared: Types/ has no schema notes. Run tg init to install one of the packaged ontologies, or add schema notes to Types/.` Before, a typo in `--schema-folder`, the wrong working directory or a project without `tg init` looked like a clean result, in CI too. When the folder holds markdown notes that are no schema notes, the message says so instead and names them with the reason, for example `No ontology declared: Types/ has one markdown note, but it is not a schema note: README.md has no frontmatter. A schema note declares its types in YAML frontmatter: fix the notes meant as schema notes, or run tg init to install one of the packaged ontologies.`
  - `tg validate` reports a `missing-ontology` finding with severity error on the folder, so it exits 1 even without `--strict`; `--ignore missing-ontology` validates a vault that has no schemas on purpose. The finding is in text, JSON and SARIF output, and `--schema-only` reports it too.
  - `tg schema export` and `tg cypher` (and the MCP tool `tg_cypher`) print the message to stderr, write nothing to stdout even with `--json`, and exit 2. `tg schema export` then writes no file. `tg cypher` takes `--ignore missing-ontology` to query a graph without types, as before; `tg schema export` has no such option, since without schema notes there is nothing to export.
  - The check is in the core library: `validateVault` puts the `missing-ontology` error first when no parsed note is a schema note directly in the schema folder, and `MISSING_ONTOLOGY` and `noOntologyMessage` are exported for other hosts.
  - `tg ontology` prints the message to stderr, writes nothing to stdout even with `--json`, and exits 2, so the MCP tool `tg_ontology` reports an error. `--ignore missing-ontology` lists an empty ontology and exits 0.
  - `tg ontology check` reports a `missing-ontology` finding first and exits 1. It now takes `--only` and `--ignore` with comma-separated finding codes, as `tg validate` does; when `--only` hides `missing-ontology`, a warning on stderr says how to report or skip it.
  - `tg schema import` is unchanged, since it creates the folder, and so are `tg check` and the other commands that do not read `Types/`.
- **`tag` and `barrel` node shapes.** ([#41](https://github.com/Volland/typedgraph/pull/41)) The bundled ontologies draw **Change** (code ontology) as a `tag` and **Capability** (spec ontology) as a `barrel`, but neither was an accepted shape, so those nodes fell back to ellipses and `tg validate` warned about `Types/code-types.md` and `Types/spec-types.md`. Both are now valid shapes in schema notes, settings and style blocks, the VS Code PDF export draws them as vector paths, and the docs list all nine shapes.

### Docs
- New article, *The change loop*: `tg context`, `impact`, `drift`, `record`, `link`, `review` and the GitHub Action, with real output, why each exists and how to use it.

## 0.37.1 — 2026-12-09
### Changed
- **Bool options accept `on`/`off` and `yes`/`no`.** `--flag=on` and `--flag=yes` work like `--flag=true`, and `--flag=off` and `--flag=no` like `--flag=false`.

## 0.37.0 — 2026-12-09
### Added
- **GitHub Action `Volland/typedgraph/action/check@v1`.** It runs `tg check`, `tg validate`, `tg drift` and `tg review` on every pull request:
  - keeps one comment with the review, edited on later pushes and left alone when unchanged;
  - uploads drift and validate findings to code scanning under the categories `tg-drift` and `tg-validate`;
  - passes the users who approved the pull request to `tg review`, and approving reruns the check (other reviews do not);
  - fails only on blocking findings, or on any warning with `strict: true`.

  Shallow checkouts work: the action fetches the history itself. Pull requests from forks get the report in the job summary. Inputs reach the scripts only through environment variables, and the scripts are plain Node with no dependencies. `tg init --integrations github-action` writes `.github/workflows/typed-graph.yml`, and `tg upgrade` moves its pinned version. This repository runs the action on its own pull requests.

### Fixed
- `tg drift` no longer reports `stale-intent` for code whose `implements` line was written with it, or after it: new code linked as it is written is not drift.

### Docs
- The root and CLI READMEs show how to add the GitHub Action, with a complete workflow. A new `CONTRIBUTING.md` covers setup, the checks every pull request must pass, how intent is kept in `lat.md/` and OpenSpec, and the release steps, the manual npm publish included.

## 0.36.0 — 2026-12-09
### Added
- **`tg review --since <ref>`.** One report for a pull request, built on the same engines as `tg impact`, `tg drift` and `tg trace`:
  - requirements and decisions the diff touches, with their tests;
  - binding constraints, the coverage the diff removes, and the test files to run;
  - typed doc edges the diff adds and removes, found by parsing both versions of each changed file;
  - drift, expired debt, and trace gaps of the requirements the diff touches.

  A `decided_by` the diff adds must name a person whose `@login` (the first one in their section's leading paragraph) is among `--approvers`; otherwise it is `decided-by-unapproved`. `--format markdown` writes a pull request comment that starts with `<!-- tg:review v1 -->`, links to files at `--head` under `--repo-url`, escapes doc text so it never pings anyone, and stays under `--max-bytes` (default 60,000) by cutting the lowest-ranked parts first. It exits 1 on expired debt, an unapproved decision or a requirement left without code, and on warnings with `--strict`. The MCP server serves it as `tg_review`.

### Fixed
- `tg impact --since` no longer reports lost coverage when a doc that quotes an annotation in its prose changes.
- `tg drift` no longer misses `stale-intent` when a section added right after a decision brings a new blank line into its range: blank lines no longer count when dating a requirement or section.

### Docs
- The CLI reference on the website covers `tg context`, `tg impact`, `tg drift`, `tg review`, `tg trace`, `tg record` and `tg link`, every MCP tool, and a pull request job for CI. The Agents page shows the loop on a real branch: context before the edit, impact after it, a decision an agent proposes and the review that waits for a person. The CLI and root READMEs list the new commands.
- The OpenSpec changes add-tg-impact, add-tg-context, add-tg-drift, add-agent-write-tools and add-tg-review are archived; their requirements are in `openspec/specs/`.

## 0.35.0 — 2026-12-08

### Changed

- **The product name is Typed Graph everywhere.** The VS Code extension's display name, its command titles (`Typed Graph: Open Graph`, ...), panel, export and PDF titles, the site, READMEs and docs now say Typed Graph instead of TypeGraph. Command ids, the extension id `pavlyshyn.typegraph-vscode` and the `typegraph.*` settings are unchanged, so keybindings and settings keep working.
- **For contributors:** the private workspace packages moved from `@obsigraph/*` to `@typedgraph/*` (`@typedgraph/core`, `@typedgraph/node-vault`, `@typedgraph/graph-ui`, `@typedgraph/plugin`, `@typedgraph/sidecar`), and the root package is `typedgraph`. None was published, so nothing changes for users. Run `npm install` after pulling to relink the workspaces. Extension and plugin ids, `typegraph.*` settings, `obsigraph-*` CSS classes and `OBSIGRAPH_*` variables are unchanged.
- **Roadmap:** rewritten for Dec 8, 2026 in `lat.md/roadmap.md`. Eight shipped OpenSpec changes are archived, and Phase A (agent write path) is specified as `add-tg-impact`, `add-tg-context`, `add-tg-drift` and `add-agent-write-tools`.

### Added

- **`tg impact`.** `tg impact <file|path#symbol>`, `--since <ref>` or `--staged` shows what code or a diff touches: the requirements and decisions each changed declaration implements, their scenarios and tests, binding constraints, contradictions and the docs that explain them. It also lists changed docs sections and requirements with the code that points at them, the coverage the diff removes, and the test files to run (`--tests`). `--json` output is versioned, and `tg_impact` serves the same result over MCP with an output schema.
- **`tg context`.** `tg context <targets>` or `--since <ref>` returns the intent that binds code before you edit it: must-constraints first, then decisions and their reasons, requirements, known debt with tickets and deadlines, owners, scenarios and tests. Every item is cited with its file and line, ranked and cut to a token budget (`--budget`, default 1500). Quoted docs are marked as data, not instructions. `tg init` and `tg upgrade` install a Claude Code `PreToolUse` hook that adds this context to the first edit of a bound file in a session. The MCP tool is `tg_context`.
- **`tg drift`.** It reports typed relations that may no longer hold:
  - code changed after the requirement or decision it implements (`stale-intent`);
  - a symbol changed after the lat.md section that describes it (`stale-doc`);
  - a contradiction whose `until` date, month or quarter has passed (`contradiction-expired`, an error);
  - code that implements a superseded decision.

  Once someone has re-read the code, `{reviewed: "fp:…"}` on the annotation records the declaration's fingerprint, and the finding stays quiet until the code changes again. This works in shallow clones and survives rebases. `--since` limits warnings to recent changes, `--as-of` fixes the date, `--strict` fails on warnings, and `--format sarif` gives code scanning stable fingerprints. The MCP tool is `tg_drift`.
  - **Ontology:** `implements` declares `reviewed`, and `contradicts` documents the `until` forms. `tg upgrade` adds `reviewed` to an existing `Types/code-types.md`.
- **`tg record` and `tg link`: agents can write to the graph.**
  - `tg record <Type> --title … --summary … [--edge "type:: [[target]]"]…` adds a typed section to the lat.md file of that type, shaped by the type's template. A type with no file gets a new file, listed in the docs index.
  - `tg link <section> <edge-type> <target> [--props …]` adds one typed edge line to an existing section.
  - Both are checked like `tg check` and `tg ontology check` before anything is written, including edges written inside the summary or body.
  - Both only insert lines. Without `--write` they print a diff and a base hash; with `--write --base <hash>` they refuse a file that changed in the meantime.
  - Through MCP they are `tg_record` and `tg_link`, the first tools that write. They run one at a time and refuse `decided_by`. `tg mcp --proposed-by "[[agents#Claude]]"` adds `proposed_by` to every recorded section; `tg init` sets this when the team ontology has exactly one `TeamAgent`.

### Fixed

- **`tg check` accepts doc links to spec requirements and scenarios** ([#36](https://github.com/Volland/typedgraph/issues/36)). `[[openspec:cap#Requirement]]` and `[[openspec:cap#Requirement#Scenario]]` in lat.md files, plain or as typed edge lines, were reported as broken links even though `tg cypher` resolved them. They are now checked against the spec index like `@tg:` targets, so only a misspelled one is reported, with a did-you-mean suggestion. A plain spec link is now also a `references` edge in the graph; before, it was dropped.

## 0.34.0 — 2026-12-08

`tg` speaks in color, a misspelled type name no longer goes unnoticed, and a Markdown note with broken frontmatter says so instead of silently losing its type. The TGS 0.8 draft gains the `unknown-type` and `frontmatter-yaml` diagnostics; TGS 0.7 stays the latest published specification.

All three pull requests in this release come from [@cr7pt0gr4ph7](https://github.com/cr7pt0gr4ph7) (Lukas Waslowski), with their specs, tests and docs. Thank you, Lukas, for reporting invalid frontmatter ([#33](https://github.com/Volland/typedgraph/pull/33)), for colored output with themes and the tools to preview them ([#34](https://github.com/Volland/typedgraph/pull/34)), and for the `unknown-type` diagnostic with built-in node types ([#35](https://github.com/Volland/typedgraph/pull/35)).

### Added

- **Colored `tg` output.** ([#34](https://github.com/Volland/typedgraph/pull/34)) In a terminal, `tg ontology`, `tg check`, `tg ontology check`, `tg okf check`, `tg validate`, `tg trace`, the diffs of `tg init --dry-run`, `tg upgrade` and `tg migrate --dry-run`, and the interactive pickers color names, locations, links, severities and results. Without color the text is exactly what it was, and `--json` does not change.
  - Color follows Node's `styleText`: off with `--no-color`, `NO_COLOR` (any value, empty included), `FORCE_COLOR=0`, `TERM=dumb` or when piped; on with `FORCE_COLOR`, even when piped. The MCP server always runs commands without color.
  - **Themes.** `--theme <name>` picks `signal` (default), `monochrome`, `bright`, `nocturne`, `pastel` or `daylight`, or a JSON file of your own styles, checked before the command runs.
  - **For contributors:** `npm run cli-color-preview` renders every command's colored output into one HTML page, and `npm run cli-color-schemes` builds a playground to edit and compare themes.
- **`unknown-type` warning (TGS 0.8 draft).** ([#35](https://github.com/Volland/typedgraph/pull/35)) A type name that no schema declares is reported wherever it is named: an edge type's `from` or `to`, a type's edge rule targets, an element's `type` and a note's `type`. The name is kept, so a misspelled endpoint still rejects the nodes it should have accepted. Nothing is reported while the ontology declares no type, so the shared core of edge types stays quiet on its own. `tg validate` and the plugin's diagnostics show it, and `tg ontology check` reports both the declarations and lat.md files typed with an undeclared type, with the closest declared name.
  - **Built-in types.** tg treats `Section`, `CodeFile` and `CodeSymbol`, the labels of the nodes it makes itself, as declared types that never raise `unknown-type`.
  - **Specification.** The 0.8 draft adds the `unknown-type` diagnostic and conformance example `11-unknown-type`; example `01-single-type` now expects one `unknown-type`.
  - **Upgrading:** schema notes that name a type they never declare now get warnings. Fix the name or declare the type; only `tg validate --strict` fails on them.

### Fixed

- **Invalid frontmatter in Markdown notes is reported.** ([#33](https://github.com/Volland/typedgraph/pull/33)) A Markdown note whose frontmatter is not valid YAML, or not a mapping, used to lose its properties and type without a word. It is now a `frontmatter-yaml` warning in `tg validate`, VS Code and the sidecar, as it already was for an AsciiDoc note's leading `////` block, and each error is reported exactly once. The message says `not valid YAML` only when the YAML does not parse, and `not a YAML mapping` when it parses to a list or a scalar; `tg okf check` uses the same messages. The Obsidian plugin reads frontmatter through Obsidian's parser, which reports no error, so it does not show this warning yet.
- **`NO_COLOR` set to an empty string turns color off on Node 26 too**, where Node's own color detection ignores an empty value.
- **For library users:** ([#33](https://github.com/Volland/typedgraph/pull/33)) `NoteInput.frontmatterError` carries a host's frontmatter error to the graph, which reports it unless the AsciiDoc parser already did. `@obsigraph/node-vault` adds `parseNote(path, text, format)`, which `readNote` and the OKF commands use; `ReadNote.frontmatterError` moved to `ReadNote.note.frontmatterError`. `NoteFormat` and `noteFormat` moved to `packages/core/src/notes.ts`, still exported from `@obsigraph/core`.

## 0.33.2 — 2026-12-08

Fixes what Obsidian's community review reported for 0.33.1. Nothing changes for users.

### Fixed

- **Setting descriptions are parsed without `innerHTML`.** `htmlToFragment()` reads the HTML with `DOMParser`, which runs no scripts, instead of assigning it to a template's `innerHTML`, which the review reports as an error.
- **No disabled lint rule in the settings tab.** The legacy controls validate a value without an `eslint-disable` comment for `no-explicit-any`, which the review does not allow.
- **Timers work in popout windows.** The status bar's diagnostics count and the graph's layout animation use `window.setTimeout` and `window.requestAnimationFrame`. `OnSaveSync` takes its timers from the host, so the plugin passes `window`'s and Node hosts their own.
- **For contributors:** unnecessary type assertions and comma expressions flagged by the review are gone from `core`, `graph-ui` and the plugin. The review's remaining warnings are Node built-in imports and `document.createElement` in `node-vault` and the VS Code extension, which the plugin does not bundle.

## 0.33.1 — 2026-12-08

One settings layout for every Obsidian version, with code shown as code, and a tidier `tg help`. The rest is cleanup that makes the plugin's settings and the CLI's options each defined once.

Both pull requests in this release come from [@cr7pt0gr4ph7](https://github.com/cr7pt0gr4ph7) (Lukas Waslowski), with their specs, tests and docs. Thank you, Lukas, for building the old settings tab from the same definitions as the new one ([#31](https://github.com/Volland/typedgraph/pull/31)) and for finishing the option handling started in 0.33.0 ([#32](https://github.com/Volland/typedgraph/pull/32)).

### Changed

- **One settings layout for every Obsidian version.** ([#31](https://github.com/Volland/typedgraph/pull/31)) The settings tab used before Obsidian 1.13 is now built from the 1.13+ setting definitions, so it has the same headings, settings, order, descriptions and control types. Numbers are entered in number boxes, and the schema folder suggests vault folders. The style settings show their JSON examples in both. The schema folder and sidecar URL are trimmed in both, as the old tab did. "Maximum graph elements" is capped at 100,000 in the old tab too.
- **Setting descriptions show code as code.** ([#31](https://github.com/Volland/typedgraph/pull/31)) Names such as `inverseEdge`, `@lat`, `@tg`, the style keys and line styles appear in code font instead of with backticks, and the style examples are code blocks.
- **`tg help` layout.** ([#32](https://github.com/Volland/typedgraph/pull/32)) Command summaries wrap at 80 columns like option descriptions, and options and commands share one description column. The `--schema-folder` and `--templates-folder` descriptions name their last fallback (`else Types/`, `else Templates/`), and `tg validate --schema-folder` says it reads the vault's `.tg/config.json`.
- **For contributors:** ([#32](https://github.com/Volland/typedgraph/pull/32)) each option is described once, in its declaration.
  - The parser applies an option's `default`, so `flags.get` returns it, and bool options read as `false` when not given; `flags.has` only tells whether an option was given.
  - Options with a fixed set of values use the new `choice` kind; `choices` on any other kind, or a `choice` without them, is a declaration error. The `--format` checks in `tg export`, `tg validate` and `tg schema export` moved from `run` into their declarations, keeping their error messages through `errorMessage`.
  - `placeholderRaw` shows a value in help without making it a default, so `--schema-folder` and `--templates-folder` keep their `.tg/config.json` fallback.
  - A shared `VAULT_FLAG` replaces four copies of `--vault`, `tg validate` uses `SCHEMA_FOLDER_FLAG` and lets the parser split `--only` and `--ignore`, and `tg migrate` is declared with `command(...)`.
- **For contributors:** ([#31](https://github.com/Volland/typedgraph/pull/31)) the plugin's settings are defined once in `getSettingDefinitions()`; `display()` renders them for older Obsidian, and both tabs save through `setControlValue()`. `htmlToFragment()` turns HTML descriptions into fragments. `jsdom` is a new devDependency of the plugin's tests.

### Fixed

- **Invalid frontmatter in Markdown notes is reported.** A Markdown note whose frontmatter is not valid YAML, or not a mapping, used to lose its properties and type without a word. It is now a `frontmatter-yaml` warning in `tg validate`, VS Code and the sidecar, as it already was for an AsciiDoc note's leading `////` block, and each error is reported exactly once. The message says `not valid YAML` only when the YAML does not parse, and `not a YAML mapping` when it parses to a list or a scalar; `tg okf check` uses the same messages.
- **For library users:** `NoteInput.frontmatterError` carries a host's frontmatter error to the graph, which reports it unless the AsciiDoc parser already did. `@obsigraph/node-vault` adds `parseNote(path, text, format)`, which `readNote` and the OKF commands use; `ReadNote.frontmatterError` moved to `ReadNote.note.frontmatterError`. `NoteFormat` and `noteFormat` moved to `packages/core/src/notes.ts`, still exported from `@obsigraph/core`.

## 0.33.0 — 2026-12-07

Types can have aliases, specified in a draft of TGS 0.8, and every `tg` command explains itself with `--help`. TGS 0.7 stays the latest published specification.

Both pull requests in this release come from [@cr7pt0gr4ph7](https://github.com/cr7pt0gr4ph7) (Lukas Waslowski), with their specs, tests and docs. Thank you, Lukas, for type aliases ([#29](https://github.com/Volland/typedgraph/pull/29)) and for rebuilding the CLI's option handling so the help can never drift from what a command accepts ([#30](https://github.com/Volland/typedgraph/pull/30)).

### Added

- **Help for every `tg` command and sub-command.** ([#30](https://github.com/Volland/typedgraph/pull/30))
  - `tg <command> --help` and `tg help <command> [sub-command...]` print the summary, a usage line, then `Commands`, `Arguments`, `Options`, `Deprecated options`, `Global options` and `Deprecated global options`, each only when it has entries. For example, `tg help schema export` shows the export's argument and every option.
  - **Usage lines are generated** from each command's declared options, arguments and sub-commands, one line per sub-command. The help and a command's usage errors print the same lines, so they cannot drift from what the command accepts.
  - An option shows its placeholder, else its choices (`text|json|sarif`), else its default (`--schema-folder Types`), else `<value>`; aliases share a line (`-h, --help`). Descriptions wrap at 80 columns.
  - **Deprecated options** are still accepted but listed in their own section and left out of usage lines. `tg init` marks `--write`, `--no-ontology`, `--no-openspec` and `--skills-only` this way, and their descriptions name the option that replaces them.
  - An unknown command or sub-command exits with code 2, and `tg help` rejects a word that names no sub-command.
- **Type aliases (TGS 0.8 draft).** ([#29](https://github.com/Volland/typedgraph/pull/29)) A type declaration may list other names, `aliases: ADR` or `aliases: [ADR, Choice]`, and a note may name its type by any of them in `type:`. Such a note is the primary type in every respect:
  - **Graph.** Its label, and its `type` and `types` properties, name the primary type (a string stays a string, a list a list), so `MATCH (d:Decision)` also finds notes typed `ADR`. Its supertypes follow from the primary type, so `MATCH (r:Record)` finds it when `Decision` is a `Record`. Schema validation, document checks, `tg ontology check`, styles and new-note commands all see the primary type, in vaults (plugin, VS Code, sidecar, `tg validate`) and in `lat.md/` files alike. Editing an alias in a schema note relabels the affected notes at once.
  - **Conflicts.** Type names and aliases share one namespace, and declared type names win: an alias that names a declared type is dropped, wherever either is declared, and of two types declaring the same alias the first by note path keeps it. Each dropped alias is reported as `duplicate-declaration` naming both notes.
  - **Declarations.** An alias used where a declaration names a type (`is`, an edge's targets, an edge type's `from` and `to`, an element's `type`) is resolved before inheritance, and reported as the new `type-alias` warning recommending the primary name.
  - **Listing and pickers.** `tg ontology` lists each type's aliases (text and `--json`); the plugin's details pane shows them; the plugin and VS Code type pickers show them and find a type by any of them.
  - **For library users:** `SchemaSet.aliases` maps each alias to its primary name, and `primaryType`/`primaryTypes` apply it. `Graph.setTypeAliases` (or the `typeAliases` option) applies the map to a graph; hosts call it beside `setTypeHierarchy`, or use `trackTypeAliases`. `Graph.writtenLabels` now gives primary names.
  - **SHACL.** Each alias is exported as a `tgs:alias` literal on the type's node shape and imported back, keeping export, import and export byte-identical.
  - **Specification.** The TGS 0.8 draft adds `aliases` (section 4.11), the shared namespace (section 3.1), `type-alias` and `tgs:alias`; the JSON Schema accepts `aliases`, and the new conformance example `11-type-aliases` covers them. TGS 0.7 is archived unchanged and remains the latest published version; every 0.7 note is a valid 0.8 note. The site renders the draft at `spec/tgs/v0.8/` with a draft notice, and `spec/tgs/` still redirects to 0.7.

### Changed

- **Options are parsed and checked in one place.** ([#30](https://github.com/Volland/typedgraph/pull/30)) Before a command runs, the CLI parses `int` options as numbers, enforces each option's allowed values, and splits comma-separated values and checks each one. It also accepts `--flag=true|false|1|0`. An unknown option, a missing value or a rejected value prints the error and exits with code 2. Sub-commands of `schema`, `okf`, `ontology` and `hook` are dispatched from their declarations.
- **For contributors:** commands are declared with `command({...})` and their option tables with `flags({...})`, so `run` receives typed option values: numbers for `int` options, a union of the allowed values for options with `choices`, and arrays for options with a `separator`. The CLI code lives in `packages/cli/src/cli/`. `lat.md/cli.md` explains how to declare a command. Positional arguments are declared but still reach `run` as strings. ([#30](https://github.com/Volland/typedgraph/pull/30))

### Fixed

- `tg help mcp` no longer crashes. ([#30](https://github.com/Volland/typedgraph/pull/30))
- `--limit x` and other non-numeric values for number options are now errors, where before they silently became `NaN`. ([#30](https://github.com/Volland/typedgraph/pull/30))
- `--flag=false` no longer turns the option on. ([#30](https://github.com/Volland/typedgraph/pull/30))

## 0.32.0 — 2026-12-02

Types inherit from types, edges can be written from either end, and the ontology can live in any folder. TGS 0.7 is the current specification.

Every change in this release comes from [@cr7pt0gr4ph7](https://github.com/cr7pt0gr4ph7) (Lukas Waslowski): seven pull requests, with their specs, tests and docs. Thank you, Lukas, for the careful design notes and for proposing inverse edges and type inheritance in [#20](https://github.com/Volland/typedgraph/issues/20) and [#21](https://github.com/Volland/typedgraph/issues/21), then building both.

### Added

- **Type inheritance via `is` and `abstract` in schema notes (TGS 0.7).** ([#27](https://github.com/Volland/typedgraph/pull/27), closes [#21](https://github.com/Volland/typedgraph/issues/21))
  - **Schema:** `Person: {is: [LegalEntity]}` inherits `LegalEntity`'s properties, edges, elements and sections. It also inherits the template, look and ids when it has none of its own. Any type can be a supertype: `Employee: {is: Person}` extends a `Person` type that has notes of its own. `LegalEntity: {abstract: true}` marks a type that exists only to be inherited from and named, which no note may be written with.
  - **Queries and edges on a base type reach the subtypes.** A note's labels now include the supertypes of its types. So `MATCH (a:LegalEntity)` finds people and companies, `MATCH (p:Person)` also finds employees, and `owns: {from: LegalEntity}` or an edge rule `heldBy: LegalEntity` accepts any of them. Filter on the written type (`WHERE p.type = 'Person'`) for the notes of a concrete supertype alone. This holds in the plugin, the sidecar's Ladybug mirror, `tg graph` and `tg ontology check`. `labels(n)` lists the supertypes too.
  - **SHACL Export:** A node shape lists only the type's own declarations, plus `rdfs:subClassOf` for each supertype and `tgs:abstract true`. A SHACL engine then checks inherited properties too, and the import reads both back.
  - **`tg ontology`** shows `abstract` and `is` on each type and marks where each inherited property comes from. `--json` adds `abstract`, `is`, `supertypes` and `inheritedFrom`.
  - **Pickers skip abstract types.** *New typed note* (Obsidian and VS Code) and the Luhmann commands do not offer abstract types.
  - **New errors:**
    - `unknown-base-type` and `inheritance-cycle` for a supertype that cannot be used. It is ignored.
    - `property-conflict` when a property is inherited, or redeclared, with another kind.
    - `abstract-type` for a note written with an abstract type. `tg ontology check` reports a lat.md file typed with one.
- **Demo vault.** The abstract `Work` is the supertype of `Paper` and `Project`, and `Engineer` is a `Person`.
- **Gallery.** The zettelkasten's books, articles and papers share an abstract `ReadingSource`. The OKF catalog types share `CatalogEntry`.
- **Inverse and symmetric edge types via `inverseEdge` in schema notes (TGS 0.7).** ([#26](https://github.com/Volland/typedgraph/pull/26), closes [#20](https://github.com/Volland/typedgraph/issues/20))
  - **Schema:** An edge type can name its reverse direction with `inverseEdge`. With `worksAt: {from: Person, to: Company, inverseEdge: hasEmployee}`, writing `Acme hasEmployee:: [[Ada]]` means `Ada worksAt Acme`, with the same properties. `friendsWith: {inverseEdge: friendsWith}` makes an edge type symmetric. The mapping form `inverseEdge: {name: has_employee, uri: "schema:employee", visualization: {...}, description: ...}` gives the inverse direction its own IRI for export, its own look (attributes it leaves out come from the edge type) and its own description. An inverse name that two edge types share, or that is also declared as a different edge type, is an `inverse-conflict` error. An edge type that only repeats the inverse (ends swapped, same properties) is an `inverse-duplicate` warning and is ignored. TGS 0.6 is archived unchanged. There is a new conformance example `10-inverse-edges`.
  - **Canonical edge view.** `canonicalView(graph, schemas)` turns edges written with an inverse name around and merges the two written ends of one edge. When the two ends disagree on a property, or one denies what the other asserts, it reports `inverse-mismatch`. The graph built from markdown is unchanged.
  - **Validation** checks endpoints, edge properties and edge counts in the declared direction. An edge written from the other end satisfies a required edge. `tg validate` and the plugin's diagnostics report an edge written at one end only as `missing-inverse`. `tg ontology` lists inverse names and symmetric edge types, and `tg ontology check` accepts inverse names and reports `inverse-mismatch`.
  - **Cypher.** In `tg cypher`, the Obsidian plugin and the sidecar's built-in engine, a pattern with an inverse name matches the declared edge the other way round. A symmetric edge type matches in both directions. A directed pattern on a symmetric type, such as `(a)-[:friendsWith]->(b)`, is treated as undirected: it matches friendships written either way, exactly like `(a)-[:friendsWith]-(b)`. The result also carries a notice that says so and suggests writing the undirected `-[:friendsWith]-`.
  - **Keeping both ends written.** `tg inverses [--write]` writes the missing end of each inverse or symmetric edge into the note at its other end, with its properties. It can go under a heading (`--heading`, default `Relations`), at the end of the note, or into frontmatter (`--placement`). It also rewrites the end that loses a property mismatch. Two separate options each pick a source of truth, `declared` (the end written with the declared name) or `last-edited` (the more recently modified note):
    - `--property-winner declared|last-edited` decides whose properties are kept when the ends differ.
    - `--deletion-winner keep|declared|last-edited` decides what happens to a lone end. `keep`, the default, always writes its other end. `declared` and `last-edited` mirror deletions: that source of truth decides whether a lone end is new (its other end is added) or left over from a deleted edge (it is removed).

    In Obsidian and in VS Code, two commands ("Write missing inverse edges in the vault" and "… of the current note") and a "Write inverse edges on save" setting do the same, with the same choices as settings.
  - **SHACL.** The inverse is exported and imported as a `tgs:inverseEdge` blank node on the edge shape, with its `sh:path` IRI, `sh:name`, `sh:description` and `tgs:visualization`. A type rule for the inverse name uses the inverse's IRI as its `sh:path`.
  - **Displays.** VS Code backlinks group an incoming edge under its name at the open note, so an incoming `worksAt` shows as `hasEmployee`. The plugin's type details list inverse names among a type's edges.
- **`--schema-folder` on every command that touches the ontology** ([#25](https://github.com/Volland/typedgraph/pull/25)). `tg cypher`, `tg migrate`, `tg init` and `tg upgrade` join `tg ontology`, `tg validate` and `tg schema`. A value outside the project (absolute, `..`, the root) exits 2.
- **`schemaFolder` in `.tg/config.json`.** Without the flag, those commands read the folder from the committed config, then fall back to `Types/`. A broken value is reported and keeps the `notes` globs.
- **Init and upgrade use the folder.** `tg init --schema-folder Ontology` writes `code-types.md`, `core-types.md` and `spec-types.md` to `Ontology/`. The instructions, skills, Cursor rules, ontology guide and spec ontology name the folder, and it is recorded in `.tg/config.json`. `tg upgrade` refreshes the ontology where the config says it lives. Without the flag, nothing changes for existing projects.
- **Obsidian plugin: "Sync settings with .tg/config.json".** Keeps the plugin's schema folder and the config's `schemaFolder` the same, both ways: a change in the settings is written to the file, and an edit of the file is picked up as soon as Obsidian reports it. It is on for a new configuration when the vault already has `.tg/config.json`.
- **VS Code extension follows `.tg/config.json`.** The New Typed Note commands read the config's `schemaFolder`, re-read on every use. `typegraph.schemaFolder` now defaults to empty and overrides the config only when you set it.
- **`--templates-folder`** on `tg init`, `tg upgrade`, `tg migrate` and `tg gen`, and `templatesFolder` in `.tg/config.json`, for type templates outside `Templates/`. A templates folder equal to the schema folder is refused. ([#25](https://github.com/Volland/typedgraph/pull/25))
- **`tg init --integrations lat`.** Projects that also run lat.md's own validator can have the generated instructions, skills, OpenSpec rules, spec framework steps, Kiro steering file and Claude Code hook messages ask for `lat check` wherever they ask for `tg check`. It is off by default; an interactive `tg init` offers it after the spec frameworks, and `tg upgrade`, `tg gen` and the hooks keep the choice. ([#23](https://github.com/Volland/typedgraph/pull/23))

### Changed

- **TGS 0.7 is now the current specification.** It adds `is` and `abstract` (section 4.10) and `inverseEdge` (section 6.1); 0.6 is archived unchanged, and every 0.6 note is a valid 0.7 note. The conformance examples are `09-type-inheritance` and `10-inverse-edges`.
- **An unquoted `[[link]]` in an edge property is a link.** `met_with:: [[Person A]] {location: [[Location B]]}` now gives `location` the string `"[[Location B]]"`, as if it were quoted and as Obsidian highlights it. Before, it was the nested list `[["Location B"]]`. A value counts as a link when it is `[[`, then no bracket or line break, then `]]`. To write a nested list holding one item, use `[[X],]` or `[ [X] ]`. `[[1, 2], [3]]` is still a list of lists. ([#22](https://github.com/Volland/typedgraph/pull/22))
- **For library users:** `SchemaSet.schemas` now holds each type's effective declaration (i.e. including properties from supertypes). `SchemaSet.declared` keeps the types as written, and `SchemaSet.supertypes` lists each type's supertypes. `Graph.setTypeHierarchy` applies a hierarchy, and `Graph.writtenLabels` returns a note's labels without supertypes.
- **Edge type names are checked.** An edge type name (a key under `edgeTypes:`) or an inverse name that an edge line cannot carry is now reported as the new `invalid-name` warning. Such names don't follow the rule of a letter or `_`, then letters, digits, `_` or `-`; examples are `schema:worksFor`, `has.part`, `a/b` or `-knows`. The declaration is still read, because edge notes and frontmatter edges can use such a name, but no `name:: [[...]]` line can. Before, such names were accepted without a warning. Use `uri` to give an edge type a CURIE such as `schema:worksFor`. ([#26](https://github.com/Volland/typedgraph/pull/26))

### Fixed

- **Mod+Enter runs the graph view's query even when a global hotkey uses it.** The view registers the key in its own keymap scope, which Obsidian checks before global hotkeys. ([#28](https://github.com/Volland/typedgraph/pull/28))

## 0.31.0 — 2026-11-24

OpenFlow joins the spec frameworks `tg` traces.

### Added

- **OpenFlow as a spec framework.** [OpenFlow](https://github.com/fastknifes/openflow) is the OpenCode governance plugin. `tg` now reads its specs:
  - `docs/current/<capability>/spec.md`: each frontmatter scenario is a `BehaviorScenario` with its criticality and given/when/then, addressed as `openflow:<capability>#SC-001`.
  - `requirements.md`: each id row (`R1`, `US-001`, `FR-001`) becomes a requirement with its priority and acceptance, addressed as `openflow:<capability>#R1`.
  - Folders under `docs/changes/` count as pending; `docs/archive/` is never read.
  - OpenFlow's `docs/decisions/ADR-NNN-*.md` records were already read as ADRs.
- **Setup.** `tg init` detects OpenFlow from `.openflow/` or `openflow.jsonc`, and `--spec openflow` chooses it. The wizard offers `npm install --save-dev @fastknife/openflow`.
- **tg steps in OpenFlow's skills.** Project copies of `openflow-feature`, `openflow-brainstorm`, `openflow-writing-plan`, `openflow-tdd` and `openflow-quality-gate`, and the `openflow-feature` and `openflow-implement` commands, get the tg block for their stage. The instruction block gives the rules for each phase: stable `SC-` ids, `tg trace --gaps` as quality-gate evidence, and links re-pointed when a change is archived.
- **`BehaviorScenario`** in `Types/spec-types.md` when OpenFlow is chosen. `Capability` is now described for both OpenSpec and OpenFlow.

## 0.30.0 — 2026-11-18

Every ontology composes with every other, and with what `tg init` writes.

### Changed

- **One owner per name.** Putting the gallery ontologies in one folder with the schemas `tg init` writes found clashes: the requirements ontology declared the code ontology's six types and nine of its edges again, the code ontology declared `contradicts` a second time, and the 0.29 team map declared `Person` and `Agent`, which OKF and the agents ontology already declare. Each name now has exactly one owner, and two tests keep it that way: one composes all eight gallery ontologies with notes labelled from two at once, and one composes the core, code, every spec framework's ontology and the team map with every gallery schema note. Both report no diagnostic.
- **Shared core in tg projects.** `tg init` writes `Types/core-types.md` (`contradicts`, `derived_from`, `cites`), byte-identical to the gallery's core, and the code ontology no longer declares `contradicts`. `tg init` and `tg upgrade` move an unchanged `contradicts` out of an existing `Types/code-types.md`. One you changed is kept, with a note, and the core is then not written, so nothing is declared twice. The core's `contradicts` takes `reason`, `until` and `ticket`; the gallery core's former `why` is now `reason`.
- **Code types are open to other ontologies.** The six code types no longer close their outgoing edges with an `edges` list, so other ontologies can add edges to them (`ships_in` from a Requirement, `decided_by` from a Decision). Each edge type's `from` and `to` still say where it may start and end; `introduced_by` now starts only at a Requirement, and `changed_by` only at a Decision or Requirement. The code ontology also gains a MoSCoW `priority` on Requirement. The agents ontology's `Agent` is open in the same way.
- **Team map types are `Member`, `Team` and `TeamAgent`** (they were `Person`, `Team` and `Agent` in 0.29). A note that belongs to both ontologies takes both labels: `type: [Person, Member]` with OKF, `type: [Agent, TeamAgent]` with the agents ontology. The `tg-team` skill and `tg gen team-types.md` use the new names. If you saved the 0.29 team ontology, run `tg gen team-types.md > Types/team-types.md` again and rename `type: Person` to `Member` and `type: Agent` to `TeamAgent` in your docs.

### Added

- **`code` and `team` in the ontology gallery**, as the same files `tg init` and `tg gen team-types.md` write, with payment-team examples. `requirements` is now only the product layer (stakeholders, releases, risks) built on `code`. `ontologies/requires.json` lists what each ontology builds on, and its download includes it. The gallery page has tabs and cards for both, and the [team map article](https://typedgraph.org/blog-team-map.html) and [composable ontologies](https://typedgraph.org/blog-composable-ontologies.html) explain the rules.

## 0.29.0 — 2026-11-18

The team map: who owns, knows and decided what, and which agent acts for whom.

### Added

- **`tg-team` skill.** `tg init` installs a seventh skill for every agent, and `tg upgrade` adds it to projects set up earlier. It keeps the team's who-knows-what map (transactive memory) in the typed graph and routes people to each other: ask people "why" and agents "how". Given a "why", the agent quotes the decision and its reasons and names who decided it and who knows it. Before a change, it finds the owners of the decisions the code implements. When it drafts a decision, it records itself with `proposed_by` and leaves `decided_by` to a person. It also stays inside its own `acts_for` scope and offers the queries that keep the map alive (topics only one person knows, a handover list). Read [Who knows, who decides, what the agent may do](https://typedgraph.org/blog-team-map.html) for the whole approach.
- **Team ontology, opt-in.** `tg gen team-types.md > Types/team-types.md` adds `Person`, `Team` and `Agent` and the edges `member_of`, `owns`, `knows_about` (with `depth`), `decided_by` (with `role`, `date` and `assisted_by`, so AI help is disclosed as data), `proposed_by`, `acts_for` (with `scope` and `autonomy`) and `hands_off_to`. `decided_by` ends only at a `Person`, so `tg ontology check` reports an agent recorded as the decider. `tg init` never writes this file; the project chooses to add it, and owns it afterwards.

## 0.28.1 — 2026-11-18

Two fixes from [@Zpankz](https://github.com/Zpankz) (Hani Mikhail): relative links resolve outside Obsidian ([#16](https://github.com/Volland/typedgraph/pull/16)), and frontmatter is read to its real end ([#18](https://github.com/Volland/typedgraph/pull/18)). Thank you for the careful reports and reproductions in #15 and #17.

### Fixed

- **`./` and `../` links resolve outside Obsidian.** In the CLI, the sidecar, the VS Code extension and lat.md export, a link such as `[[../../objectives/P1.i]]` used to become a stub, so `tg validate` silently skipped `wrong-target-type` and every other target check on it. A link starting with `./` or `../` is now joined to the source note's folder and matches that exact path, case-insensitively. A link that climbs above the vault root, or ends in a folder, resolves to nothing. Bare and vault-path links resolve as before. The Obsidian plugin uses Obsidian's own resolver and was not affected. ([#16](https://github.com/Volland/typedgraph/pull/16), fixes [#15](https://github.com/Volland/typedgraph/issues/15), by @Zpankz)
- **An indented `---` no longer ends the frontmatter.** A `---` or `...` inside a block scalar (`rationale: |`) closed the frontmatter, so every key after it was dropped and the rest became body text, with no diagnostic. The closing fence must now start at column 0; trailing spaces and tabs are still allowed. A fence written with leading spaces no longer closes the frontmatter, which YAML does not treat as a document marker either. ([#18](https://github.com/Volland/typedgraph/pull/18), fixes [#17](https://github.com/Volland/typedgraph/issues/17), by @Zpankz)
- **Body edges, headings and elements use the same frontmatter end.** The body edge parser, the heading and element scanners, lat.md export, SHACL import into an existing schema note and AsciiDoc `////` property blocks each had their own copy of the old fence rule. They now share one, so the lines after an indented `---` are no longer also read as body text, which produced duplicate `links_to` edges and stray inline edges from frontmatter.

## 0.28.0 — 2026-11-11

The specification's addresses resolve again.

### Changed

- **TGS 0.6 moves every identifier to typedgraph.org.** That covers the version addresses (`https://typedgraph.org/spec/tgs/v0.6/`), the JSON Schema `$id` and the `tgs:` namespace (`https://typedgraph.org/ns/tgs#`). The old `volland.github.io/obsigraph` addresses have answered 404 since the repository was renamed. 0.6 adds no key and changes no rule. 0.5 is archived unchanged, and the site shows each archived version with a notice that its addresses moved.
- **SHACL export writes the new `tgs:` namespace.** Import reads terms in the former namespace as the same terms and does not keep a former `tgs` prefix, so exports made with earlier versions import unchanged. Exported Turtle now names `tgs:` terms with the new IRI.

## 0.27.0 — 2026-11-11

One way to declare, read and show document elements.

### Added

- **TGS 0.5.** Adds no key and gives the element rules of 0.4 a precise meaning. The spec now has separate sections for elements, attributes, nesting and scope, sections, reading, element nodes, validation and the normal form. Attributes have four keys with a meaning (`kind`, `required`, `values`, `description`), and `id` is reserved on every element. A nested declaration is in scope inside its parent, and a type's own elements are in scope at any depth. `required` and `many` count per container. Every shorthand has one normal form. 0.4 is archived, and every 0.4 note is a valid 0.5 note. Conformance example 08 covers the scope rule.

### Changed

- **`tg ontology` shows elements in the shape of their YAML.** Each element is followed by `attributes:`, listed the way properties are (`risk (text, safe|disruptive, required) — description`), and then by its nested `elements:`. Rules read as words: `required`, `at most one`, `exactly one`, `type Requirement`. Attribute descriptions, dropped by the old `<step risk=safe|disruptive!>` form, are shown.
- **Element scope.** Validation and element nodes resolve a tag by the same chain. A required element inside an undeclared wrapper such as `<details>`, or inside another element, now counts, so it is no longer reported as missing. A type's own elements are now checked inside elements that declare nested ones.
- A list under `elements` or `sections` holds names only; an entry written as a mapping is reported and skipped.
- The `tg-docs` skill teaches nesting and how to declare a new tag.

## 0.26.0 — 2026-11-11

The ontology explains itself, and the typed graph reaches inside documents.

### Added

- **Descriptions in the schema (TGS 0.4).** Types, properties, edges and edge types take a `description`. `tg ontology` prints it, `--json` includes it and the SHACL export writes it as `sh:description`. The bundled code ontology and the spec framework ontology describe every name they declare.
- **Document elements.** A type can declare the XML tags its documents hold (`elements`: a description, attributes, nesting, `required`, `many`, a `type` and a `node` switch) and its headings (`sections`). For example, a Decision declares `<option id="redis" outcome="rejected">`, a Requirement `<rule>`, and an ADR MADR's headings.
- **Element nodes and `#^id` links.** In the `tg` graph, an element with an `id`, or one whose tag the ontology gives a `type`, becomes an `Element` node that its section, spec requirement or ADR `contains`. Typed edge lines inside it start at the element. Link to it as `[[decisions#^redis]]`, `[[adr:3#^redis]]` or `[[openspec:auth#^lockout]]`, from docs and from `@tg:` comments, and `tg check` resolves the link. Other elements stay text.
- **Document shape checks.** `tg ontology check`, `tg validate` and the Obsidian plugin's diagnostics report missing required elements and headings, repeated single elements, attribute values outside the declared ones and unclosed declared tags.
- **`tg upgrade`.** It refreshes what an earlier `tg init` set up in a project: the tg block in the instruction files, the tg skills (including ones added since), the hooks, the steps in spec framework skills and the spec ontology. It lists every file first, asks before writing in a terminal, and `--dry-run` prints the diff. Your `Types/code-types.md` is never overwritten. It only gains the descriptions, elements and sections it lacks, and your own values, comments and types stay.
- **Update check in `tg init` and `tg upgrade`.** In a terminal they check npm for a newer `tg` and offer to install it and run again with it, or to continue with the running version. Scripts, `--yes`, `--json`, CI, `--no-update-check` and `TG_NO_UPDATE_CHECK=1` never reach the network.
- **Guidance.** The ADR template marks options and consequences as elements. The spec authoring guidance, the code ontology guide and the `tg-docs` and `tg-graph` skills explain when to use prose, an element, a heading or a separate section.

### Changed

- **TGS 0.4 is the current specification**, and 0.3 is archived unchanged. Every 0.3 note is a valid 0.4 note.

## 0.25.0 — 2026-11-09

Large vaults index in seconds, not minutes (#11).

### Fixed

- **Indexing was quadratic in the number of notes.** Every new note re-resolved the links of every note that linked to any missing note, so a vault of 5,600 long notes with plain links as edges took about 20 minutes to index at each start, and Obsidian lagged meanwhile. A new note now re-resolves only the links to its own name. A synthetic vault of that shape (5,600 notes, 224,000 edges) builds in about 1.2 s in core, down from roughly 12 minutes.
- **Sidecar Docker image builds again.** The Dockerfile now copies the `node-vault` package the sidecar depends on. The fix sat unmerged on the `release/0.5.1` branch since October.

### Added

- **Indexed folders, excluded folders and Obsidian's excluded files.** New settings under Indexing choose which notes enter the graph: "Indexed folders" (one per line, empty means the whole vault), "Excluded folders", and "Follow Obsidian's excluded files" (off by default). Links into a left-out folder end at stub nodes, as links to missing notes do, and add no diagnostics. The schema folder is always indexed. Changing a folder setting re-indexes the vault once you stop typing.
- **Re-index vault command**, for example after changing Obsidian's own excluded files.

### Changed

- Startup indexing and re-indexing yield to the editor every ~12 ms of work instead of every 100 notes, read a few files ahead, and show progress in the status bar.
- The status bar's issue count is computed once changes settle instead of after every change; node and edge counts still update at once.

## 0.24.0 — 2026-11-09

A contribution from @djanjanin: the Graph view's query can follow the active note (#13).

### Added

- **`$activeFile` in Graph view queries.** A Cypher query in the full-pane Graph view can use `$activeFile`, bound to the vault-relative path of the active Markdown note, so `MATCH p = (n {path: $activeFile})-[:KNOWS*1..2]->(y) RETURN p` draws paths from whichever note you are on. Opening another Markdown note reruns the query with its path; moving focus to a non-Markdown file or the query box keeps the last note. Before any note has been active the parameter is `null` and the query returns an empty graph. The path is passed as a query parameter, never spliced into the query text.

## 0.23.0 — 2026-11-03

### Changed

- **`tg search` ranks exact identifiers first.** When the query is one identifier — a camelCase symbol, a path, a variable such as `TG_EMBED_PROVIDER` — every section containing it ranks above all other results, in lexical and hybrid mode and in the prompt hook, and is labeled `exact match`. Symbols inside links and bare file names count: `LexicalIndex` and `search.ts` find a section linking `packages/core/src/latmd/search.ts#LexicalIndex`. Plain-word queries rank as before.
- `tg search --json` hits gain `tier` (`exact` or `fused`), `ranks` (the 1-based rank in each list) and `similarity` for vector hits. `score` is now the fused rank score in lexical mode too.

### Added

- **Search evaluation.** `npm run eval:search` scores 44 labeled queries over this repository's `lat.md/` (MRR@10, nDCG@10, recall@5 per query kind) for the previous and current ranking, hybrid when a provider is configured and against `lat search` with `--lat`. CI fails when held-out lexical MRR@10 drops below the recorded baseline.

## 0.22.0 — 2026-10-27

### Added

- **Manuscript ontology.** A new gallery ontology for writing a book in AsciiDoc:
  - Chapters, parts and the master file are typed `.adoc` notes, ordered by their `include::` lines.
  - Chapters introduce and rely on ideas, and cite sources with a CiTO `intent`.
  - Research notes, outlines and editorial reviews are Markdown notes. Each review comment is a `comments_on` edge with a `kind`, `severity` and `status`, so a review doubles as a checklist.
  - Types carry FaBiO, DoCO, SKOS and Dublin Core IRIs.
  - `cites` moves into `core`, since Zettelkasten uses it too.
- **Spec frameworks beyond OpenSpec.** `tg` now reads requirements from:
  - GitHub Spec Kit (`speckit:001-auth#FR-001`, `#US1#Scenario 1`).
  - Kiro-format specs from Kiro, cc-sdd and spec-workflow-mcp (`kiro:auth#Requirement 1#1.2`, with each criterion's EARS pattern).
  - BMAD PRDs and stories (`bmad:prd#FR-1`, `bmad:epic-1#Story 1.2#AC1`).
  - GSD (`gsd:requirements#AUTH-01`).
  - Architecture decision records in MADR, Nygard or log4brains format (`adr:0003`).

  These ids work everywhere `openspec:` ids do: in annotations, typed doc edges, `tg check`, `tg trace`, `tg edges` and `tg cypher`. Spec nodes keep the `Requirement`, `Scenario` or `Decision` label and gain their framework's own (`UserStory`, `AcceptanceCriterion`, `ADR`, ...). ADR `Supersedes` lines become `supersedes` edges. A new `specs:` frontmatter key names ids of any framework.
- **`tg init` chooses and installs your spec framework.** A new wizard step lists the frameworks. The ones it detects are ticked; if it detects none, it recommends one after looking at the project. For each framework you pick that is not set up yet, `tg init` offers to run its installer: the tool already on PATH, a one-off `npx` or `uvx` run, or a global install. Scripts use `--spec <ids>|none` and run installers only with `--install-spec`.

  ADRs need no installer: `tg init` writes a first record and a template itself. Kiro gets an always-included steering file.

  Spec Kit, cc-sdd, BMAD and GSD skills and commands get tg steps for their stage. The skills and the instruction block describe only the frameworks you chose.
- **Spec ontology.** `Types/spec-types.md` declares the types and edges of the chosen frameworks, merged so that shared names are declared once. `tg init` rewrites it on every run. Print it with `tg gen spec-ontology.md`.

### Changed

- The `tg init` part `openspec` is now `specs` (`openspec` is still accepted). The parts checklist ticks every part.
- `tg trace` counts decision records as verified. It lists retired records (superseded, deprecated, rejected or out of scope) but never reports them as gaps.

## 0.21.0 — 2026-10-27

Three contributions from @ma-be: forces, pinning, controls and editable details in graphs (#9), note variables in `graph-query` blocks (#8), and the edge settings for Obsidian 1.13+ (#10).

### Added

- **Forces, pinning and controls for graphs.** Inline blocks and the Graph view now use a live force simulation with Obsidian's forces (centre, repel, link force, link distance) plus node-edge repulsion (a node lying across an edge is pushed off it) and label repulsion. Drag a node to pin it, shift-click toggles a pin, and the note holding a block (or followed by the Graph view) is pinned at the canvas centre. A gear button opens Display, Edge types (show or hide each type), Forces and Pins controls, and right-click opens a menu with pin, unpin, open, expand and re-center. Block headers take `forces:`, `display:`, `pin:` and `controls:` for initial values; "Copy as block options" turns the panel into those lines.
- **Hiding an edge type hides orphaned nodes.** In the graph controls, unchecking an edge type now also hides the nodes that were connected only by hidden types. Nodes without edges and pinned nodes stay; the layout is unchanged.
- **Graph view: remove and collapse.** The node menu has "Collapse neighbors", which drops the neighbors that hang off the node alone, and "Remove from view", which drops the node and those same neighbors. They stay out across refreshes until the followed note or query changes; expanding a node, or Restore removed in the controls, brings them back.
- **Graph view: filters.** A Node types section in the controls hides node types and, per type, keeps only nodes with checked property values: values of one property are alternatives, every filtered property has to match. A filter button next to a property in the details pane opens the same values as a menu.
- **Details pane.** An "Open note" button opens the note in a background tab without leaving the graph, "Only with values" hides empty properties, and "Edit" makes the properties editable in place (written to the frontmatter), with a dropdown for properties that list allowed values in the type's schema.
- **Note variables in `graph-query` blocks.** `{{path}}`, `{{title}}`, `{{name}}`, `{{folder}}`, `{{extension}}` and frontmatter values such as `{{fm.status}}` in the query are replaced by Cypher literals of the note holding the block, so `MATCH (w {path: {{path}}})` works in any note. Plain lookup only, nothing is evaluated; a name that resolves to nothing becomes `null`.
- **Plugin setting "Plain links as links_to edges".** Turns on the existing `linkEdges` option from the settings tab, so ordinary links in note text become untyped `links_to` edges. Off by default; changing it re-indexes the vault, like "Frontmatter links as edges".
- Graph view: the graph is re-centred in the visible area whenever the details pane is shown, hidden or resized (until you pan or zoom by hand), and a double-click on a read-only field switches the pane to edit mode.
- Graph view details: typing `[[` in a text or list property in edit mode suggests notes by the typed characters, limited to the types the schema allows.
- Graph view: the note's `type` is always the first property, schema info sections fold and have accent-coloured headings, and the mouse wheel over the controls panel scrolls it instead of the graph.
- Graph view details: one-line `type` field with the info icon inside, schema info as read-only fields (note properties with allowed values and default, outgoing and incoming edges from rules and `edgeTypes`), tags without `#`, a dimmed border on editable fields, and the pane keeps showing the followed note when the selected one is filtered out. Controls: visible scrollbars, filled funnel for filtered properties, Clear links only while property filters are set, links shown without brackets.
- Graph view: schema info behind an info icon on `type`, a button beside the gear that shows or hides the details pane, resizable text boxes, tag and dimmed missing-link styling, dropdown suggestions for links, tags and enum values, dotted read-only fields, a scrollable controls panel.
- Graph view details pane: compact form fields as wide as the pane, read-only look-alike in read mode, pen and link icons next to the note title, dropdown chevrons, clickable link chips with note suggestions in edit mode, locked `type`; `aliases`, `tags` and `path` are note properties.
- Graph view: Option/Alt-click on a node expands or collapses its neighbors; opening a note switches to its tab when it is already open.
- Graph UI: `Simulation`, `parseForces`, `parseDisplay`, `parsePin`, `formatLayoutOptions` and the default settings are exported; `GraphRenderer` gains `layout`, `onContextMenu` and `onSettingsChange` options and pin, settings and edge-type methods; `buildStylesheet` takes optional display settings.

### Changed

- Graphs are no longer laid out once with `cose`: nodes keep moving until the layout cools, and default node size, link thickness and label fade are smaller. Right-click in the plugin opens the menu instead of expanding a node (use the menu or long-press); the VS Code webview still expands on right-click.
- Node-edge repulsion uses a spatial grid instead of checking every node for every edge, so a 2000-node graph settles in about 2.5 s instead of 4 s and drags at about 27 ms per frame instead of 70.

### Fixed

- The graph controls panel disconnects its resize observer when its block re-renders.
- **Settings missing in Obsidian 1.13+.** The settings page Obsidian 1.13+ builds from `getSettingDefinitions()` lacked "Code in the graph", "Code folder", "Schema base IRI", "AsciiDoc notes" and the two link-edge toggles; all are there now with the same effects as in the legacy tab (the code layer refreshes, the vault re-indexes).

## 0.20.0 — 2026-10-16

### Added

- **Node subtitles.** A note's frontmatter `subtitle` is drawn after its title, as `spec — billing`, in the Graph view, inline graph blocks and the details panel, so many `spec.md` or `design.md` notes no longer show up as identical `spec` nodes. Unlike `title`, which replaces the file name everywhere including queries, `subtitle` only changes what the graph shows. A type's `visualization.label` property still wins.

## 0.19.1 — 2026-10-14

### Fixed

- The exported graph page opens its details panel with a CSS class instead of assigning styles, which the Obsidian community review reported as an error; an unused import was removed.

## 0.19.0 — 2026-10-14

### Added

- **AsciiDoc notes.** `.adoc` files are typed notes in every host. Properties come from a leading `////` comment block (YAML, as frontmatter) and `:tg-*:` header attributes, with the block winning; typed edges are written only in comments, as `// @tg: cites:: [[Source]] {page: 12}` lines or in `////` blocks that start with `@tg`, so Asciidoctor renders each file exactly as before. A comment above a heading belongs to that section and the edge records it as `section`. `xref:` and `<<…>>` become `links_to` edges when link edges are on, `include::` becomes an ordered `includes` edge (with `leveloffset`, `tags` and `lines`; a source file include ends at its code node), and sections get heading-path ids with the explicit and generated AsciiDoc ids as aliases. A test-only oracle (`@asciidoctor/core`) pins render safety, ids and section trees.
- **Hosts.** Obsidian, the VS Code extension and the sidecar index `.adoc` files by default, with a setting (`typegraph.asciidoc`, the plugin's *AsciiDoc notes*, `OBSIGRAPH_ASCIIDOC=0`) to turn it off; the plugin reads them through the vault and does not register itself as their editor. `tg` reads the files matched by `notes` in the new committed `.tg/config.json`: `tg check` reports broken includes, cross references and source links, ambiguous links and unreadable property blocks, warns about edge syntax that would render and about `.adoc` files in `lat.md/`; `tg locate`, `section`, `search` and `cypher` reach them. `tg init` proposes the globs when it finds `.adoc` files and writes a `.tg/.gitignore` that ignores only the vector cache.
- A bare link now matches `.md` and `.adoc` notes; when both exist it is reported as ambiguous and resolves to neither, and a link with an extension names that file. New typed notes take the format of their type's template, so an `.adoc` template creates an `.adoc` note.
- **TGS 0.3** defines a note as a Markdown or AsciiDoc file and documents the AsciiDoc forms; it adds no schema key. TGS 0.2 is archived unchanged.

### Changed

- `.adoc` files are no longer scanned as source code by `tg`. Only `@tg:` comments in them were read before; with a `notes` glob those comments now make edges with section anchoring, and without one they are ignored.
- The OKF export skips `.adoc` notes, lists each in the report and writes links to them as plain text. Schema notes stay Markdown and `{{edge:}}` embeds are not expanded in `.adoc`.
- The vector cache's `.tg/.gitignore` now ignores `vectors.json` and `vectors.f32` instead of everything, so `.tg/config.json` can be committed.
- `listMarkdown` in `node-vault` is deprecated in favor of `listNotes`, which also lists `.adoc` files.

## 0.18.1 — 2026-10-14

### Fixed

- `tg migrate` read cue words from the whole sentence around a link, so in a long sentence a "because" about something else could turn an unrelated link into `motivated_by`. Cues now count only in the clause that holds the link: its parenthesized group, or the part between colons.
- `tg init --migrate` and `tg migrate` left the lat block in `CLAUDE.md` or `AGENTS.md` when an earlier `tg init` without `--migrate` had already added a tg block next to it. They now remove the stale lat block and keep one tg block.

## 0.18.0 — 2026-10-14

### Added

- **`tg migrate`** turns a lat.md project into an ontology-aware tg project in one pass. It swaps the agent setup like `tg init --migrate`, types docs files whose path names their kind (`decisions.md` → Decision, `constraints.md` → Constraint, `tests/` → Scenario, ...) or whose sections are SHALL statements, and turns each plain link whose sentence names the relation into a typed edge line: the candidates come from the project ontology, the choice from cue words in the sentence (`because` → `motivated_by`, `replaces` → `supersedes`, MUST → `constrains`). Edges get the metadata their type declares: `since` from `git blame`, `strength` from MUST or should, `level` from test paths. `@lat:` comments become `@tg: implements::` or `verifies::` by the target's type (`--keep-lat` keeps them). It never guesses: links it cannot decide are reported with their sentence and candidates (`--infer` applies single candidates without a cue). It writes by default, `--dry-run` previews, files with uncommitted changes are refused unless `--force`, and a second run changes nothing.
- **`tg-migrate` skill**, installed by `tg init` for every agent: runs the deterministic pass, then has the agent type the remaining files and resolve each leftover link by reading its sentence, choosing the relation and its properties from the text, and finishing with `tg check`, `tg ontology check` and `tg trace`.

## 0.17.0 — 2026-10-14

### Added

- **Typed edges in docs.** A line `- motivated_by:: [[constraints#GDPR]] {since: 2}` after a section's leading paragraph is now a named edge with its sign and properties in `tg cypher`, from that section to a section, an OpenSpec requirement or scenario, or code. Before, it was reduced to a plain `references` link. The line is still an ordinary wiki link, so `tg check` and lat.md see no difference.
- **`tg ontology`** lists the project's ontology from `Types/`: types with their properties and allowed edges, edge types with endpoints and properties. **`tg ontology check`** reports typed edges in docs and code with an undeclared name (suggesting the closest one), a disallowed source or target type, or an undeclared or out-of-range property. Both are also the MCP tool `tg_ontology`.
- The bundled code ontology declares properties on every edge type: `since`, `confidence` and `note` on `implements`, `level` on `verifies`, `reason` on `contradicts` and `supersedes`, `weight` on `motivated_by`, `strength` and `source` on `constrains`, `strength` on `depends_on`, `date` on provenance edges. Projects set up earlier keep their own `Types/code-types.md`; copy the new properties from `tg gen ontology-schema.md` if you want them.

### Changed

- **Agents now write the docs as a typed graph.** The instruction block in `CLAUDE.md`/`AGENTS.md`, the Cursor rules, all five skills, the ontology guide and the OpenSpec skill patches teach one loop: run `tg ontology` to learn the project's types and edge names (including ones the project added), type each docs file, write relations as typed edge lines with properties, record decisions and constraints as `Decision` and `Constraint` sections, and finish with `tg check` and `tg ontology check`. The OpenSpec config rules ask for the same in every proposal, design and task list.

## 0.16.2 — 2026-10-14

### Changed

- **The `tg` package has a README on npm.** It explains what `tg` does and why, compares it with lat.md (including where lat.md is stronger), lists the nine coding agents `tg init` sets up and every command, and links to the website and articles. The package now links its homepage, repository and issues.
- The website and articles describe the current `tg init`: it asks which agents to set up and writes the files, with `--dry-run` to print the diff, and they link to the npm package. The tg and lat.md comparison is updated for the agent list and the nine MCP tools.

## 0.16.1 — 2026-10-14

### Changed

- **`tg init` writes by default.** It writes its files and lists each one it created or updated; `--dry-run` prints the diff instead and writes nothing. In a terminal the checklists are the review, so there is no extra "Write N files?" question. `--write` is still accepted and changes nothing, so existing scripts and the VS Code setup button keep working, and `--migrate` no longer needs it.

### Fixed

- **`tg init` wrote into a parent folder.** It looked upward for an existing project and set that one up instead of the folder you ran it in, so a `lat.md/` anywhere above (for example a clone of the lat.md tool's own repository next to your projects) received `CLAUDE.md`, `.claude/`, `Types/` and `Templates/`. `tg init` now always sets up the folder it runs in, or the folder you pass.
- A `lat.md/` or `tg.md/` folder that is its own git repository no longer counts as a project's docs folder for any command.

### Added

- `tg init` sets up three more coding agents: Kilo Code (`--agent kilocode`, skills in `.kilocode/skills`), Pi (`pi`, `.pi/skills`) and Oh My Pi (`oh-my-pi`, `.omp/skills`), each detected from its folder and given the `AGENTS.md` block.

## 0.16.0 — 2026-10-14

### Added

- **`tg init` setup for any coding agent.** In a terminal, `tg init` is now a short setup: tick your coding agents (Claude Code, Codex, Cursor, GitHub Copilot, OpenCode, or any `AGENTS.md` agent; the ones it detects, including those OpenSpec set up, come ticked), tick what to set up or update (agent instructions in `CLAUDE.md`/`AGENTS.md`/Cursor rules, Claude Code hooks and MCP, skills, OpenSpec, code ontology), review the files and confirm. `--agent claude,codex`, `--only`, `--skip` and `--yes` give scripts the same choices; outside a terminal nothing is asked and `--write` is still required.
- **Skills for every agent.** The five tg skills are installed into each selected agent's skills folder (`.claude/skills`, `.agents/skills`, `.cursor/skills`, `.github/skills`, `.opencode/skills`), and OpenSpec skills in those folders get the tg block.
- **`tg.md/` as the docs folder.** Teams that don't use lat.md can keep their docs in `tg.md/`. An existing `lat.md/` always wins, so lat.md projects are unchanged; otherwise every command, hook and the MCP server read `tg.md/` (root index `tg.md/tg.md`, ids like `tg.md/auth#Auth#Login`). `tg init` asks which folder to create when there is none, or takes `--docs lat.md|tg.md`, and writes instructions and skills that name it. The Obsidian plugin reads `tg.md/` folders in place, and the VS Code extension treats either folder as set up.
- **OpenSpec annotates what it generates.** When `openspec/config.yaml` exists, `tg init` adds `tg:` rules for proposals, specs, designs and tasks, so every task list OpenSpec writes includes `implements` annotations on code, `verifies` annotations on tests, the capability in the lat.md docs' `openspec:` frontmatter, and a closing `tg check` and `tg trace`. Your own rules and comments are kept, and re-runs replace only the `tg:` rules.

### Changed

- **Code ontology in `Types/` with templates.** `tg init` writes the code ontology's schema to `Types/code-types.md`, the schema folder the Obsidian plugin, VS Code's New Typed Note and `tg validate` read, instead of `ontology/code-types.md`, and adds a template note per type in `Templates/` (Decision, Requirement, Scenario, Constraint, Concept, Change). An old `ontology/code-types.md` is left alone with a note.

## 0.15.1 — 2026-10-13

### Changed

- The plugin now requires Obsidian 1.8.7 or later. The Graph view details panel remembers its width and toggles with `App.loadLocalStorage` and `saveLocalStorage`, which Obsidian added in 1.8.7, so the declared minimum was too low and the community plugin check flagged it.

## 0.15.0 — 2026-10-13

Thanks again to [@ma-be](https://github.com/ma-be) (Martin Bergner), who contributed both changes in this release: [#5](https://github.com/Volland/typedgraph/pull/5) and [#4](https://github.com/Volland/typedgraph/pull/4).

### Added

- **Frontmatter links as edges.** With the new `frontmatterEdges` graph option, a wikilink or markdown link in a frontmatter property becomes an edge typed by the property name, so `requirement: "[[Login]]"` reads as `requirement:: [[Login]]` and schema `edgeTypes` check it. Text, numbers, `[[]]` placeholders and `tags`, `aliases`, `cssclasses`, `type` and `types` give no edges. Off by default; the plugin has a "Frontmatter links as edges" setting that re-indexes the vault, and `tg validate --frontmatter-edges` applies it to validation. ([#5](https://github.com/Volland/typedgraph/pull/5), by @ma-be)
- Core: `frontmatterEdges()`, `FRONTMATTER_EDGE_SKIP`, `ParseOptions.frontmatterEdges` and `ValidateOptions.frontmatterEdges` are exported.

### Fixed

- **`view: graph` blocks crashed on every render** with "Cannot read properties of undefined" (#3). The block rendered before its container was attached and sized, so Cytoscape ran its default layout on an empty graph in a zero-width container. The renderer now starts with the `null` layout and the block's first render waits one animation frame, cancelled if the block unloads first. ([#4](https://github.com/Volland/typedgraph/pull/4), by @ma-be)

## 0.14.0 — 2026-10-13

Thanks to [@ma-be](https://github.com/ma-be) (Martin Bergner) for the details panel work in [#6](https://github.com/Volland/typedgraph/pull/6), the first outside contribution.

### Added

- **Graph view details panel.** Drag the handle between the graph and the panel to set its width (remembered per device); long values wrap. Rows are split into the note's own properties, listed first, and technical rows (labels, stub, path, style, edge sign, id and heading, and properties the schema does not declare), which a Technical toggle shows. Wikilinks and markdown links in values are clickable and open the note, one list item per line, with a Links toggle for the old plain text. ([#6](https://github.com/Volland/typedgraph/pull/6), by @ma-be)
- Graph UI: `Details` gains `technical`, `values` and `source`, `nodeDetails` and `edgeDetails` accept the declared property names, and `valueLines` splits a value into text and link parts.

## 0.13.0 — 2026-10-11

### Added

- **Edge notes.** A note with frontmatter `type: edge`, `from`, `to` and `edgeType` declares one edge instead of a node, so a relationship can have a body, Properties panel fields and a row in Bases. Its other frontmatter fields are edge properties, a `-` prefix on `edgeType` makes it negative, and its id is the note's path unless `id` pins one. Every graph view draws it as an edge between its endpoints, and opening an edge note shows that edge. Schema findings, edge details and VS Code backlinks point at the edge note. A missing field, or a link to an edge note (which is not a node), gives an `edge-note` finding.
- Core: `GraphEdge.file` names the edge note that declared an edge; `Graph.declaredEdges` and `isEdgeNote` are exported.

## 0.12.0 — 2026-10-11

### Added

- **`tg validate`.** Validates a vault against its schema notes without Obsidian, with the same findings as the plugin's diagnostics list: edge syntax, TGS declaration diagnostics, schema validation, style values and edge embeds. Every finding has a stable code and a severity (declaration problems are errors, the rest warnings); `--strict` fails on warnings, `--only` and `--ignore` filter by code, `--schema-only` checks just the schema notes, and `--json` or `--format sarif` (SARIF 2.1.0) feed scripts and GitHub code scanning.
- Core: `Diagnostic` gains an optional `code`, and `validateVault`, `vaultDiagnostics`, `toFindings` and `severityOf` are exported. The plugin's diagnostics list now comes from the same function.

### Changed

- The Graph view's ribbon button and tab use a custom "TG" icon instead of Lucide's `git-fork`, so they don't look like the core Graph view.

## 0.11.0 — 2026-10-08

### Added

- **Three advanced skills (`tg init`).** `tg-trace` links OpenSpec requirements to code, tests and docs and runs the trace; `tg-impact` finds the requirements, scenarios, tests and docs a code change touches, before and after the edit; `tg-audit` audits specs against code and turns drift into an OpenSpec change and annotations. `tg-graph` now covers `Requirement` and `Scenario` nodes.
- **OpenSpec skills become tg-aware.** When OpenSpec's propose, apply, archive or explore skills (`.claude/skills/openspec-*`) or `/opsx` commands exist, `tg init` appends a `<!-- tg:begin -->` block with the tg steps for that stage: stable requirement names when proposing, `implements` and `verifies` while applying, `tg trace --gaps` and `tg check` around archiving. Re-running after `openspec update` restores the block; `--no-openspec` skips it.
- `tg init --skills-only` writes only the skills and OpenSpec blocks, for projects that keep their own instruction files and hooks. `tg gen` prints every skill and block.

## 0.10.0 — 2026-10-08

### Added

- **OpenSpec traceability (`tg`).** `tg` reads `openspec/specs/` and open changes, and code and tests point at requirements and scenarios with `@tg: implements:: [[openspec:<capability>#<Requirement>]]` and `@tg: verifies:: [[openspec:<capability>#<Requirement>#<Scenario>]]`. A `@tg:` comment above `it(...)` attaches to that test and records its name. lat.md files list the capabilities they explain as `openspec: [...]` in frontmatter.
- **`tg trace [capability...] [--gaps] [--strict] [--json]`** reports, per requirement, the implementing code, the tests that verify each scenario and the explaining docs; `--strict` exits 1 on gaps, for CI. `tg cypher` gains `Requirement` and `Scenario` nodes, and the MCP server a `tg_trace` tool.
- `tg check` rejects `openspec:` targets and frontmatter entries that do not resolve, with a did-you-mean suggestion. Missing traceability is never a check finding.
- Sidecar MCP `vector_search` accepts the `then` follow-up query, `mode` and `backend`, as REST does.
- Specs for typed note creation, the ontology gallery, the plugin install check and the example vault; the requirements of every capability were audited against the code and realigned.

### Fixed

- **Embedding dimension change.** Search and retrieve refuse with a rebuild message when the active model's vector size differs from the index, instead of scoring with NaN; `cosine` throws on vectors of different length. Retrieve flags a stale index like search does.
- **Unresponsive embedding provider.** Requests time out after 30 seconds (`OBSIGRAPH_EMBED_TIMEOUT_MS`), so `tg search` falls back to lexical results instead of hanging. Empty or uneven-length vectors are rejected as a bad response.
- **Key precedence.** `TG_EMBED_KEY`, `TG_EMBED_KEY_FILE` and `TG_EMBED_KEY_HELPER` now win over the `LAT_LLM_KEY*` aliases.
- **SHACL import** warns when a template body cannot be written to an existing note instead of dropping it.
- **Ladybug mirror.** A corrupt database is discarded and rebuilt instead of stopping the sidecar, and a failed sync is reported instead of serving the old snapshot.
- **Cypher.** List and pattern comprehensions, map projections, pattern predicates and `EXISTS`/`COUNT`/`COLLECT {}` subqueries are reported as unsupported by name, not as syntax errors, and pass through to Ladybug. A variable-length relationship variable is a list column.
- `retrieve` caps its total returned text and sets `truncated`; the sidecar MCP server reports its real version.
- `tg section`, `refs` and `expand` print one JSON document under `--json` when nothing matches.

## 0.9.1 — 2026-10-08

### Fixed

- **Community review findings (plugin).** `main.js` no longer contains dynamic code: the build replaces the `Function('return this')()` fallback that cytoscape inlines from lodash, and the Cypher evaluator's `eval` method is renamed `evaluate`. Three lint warnings in the core library are fixed (an unneeded non-null assertion, `globalThis.crypto`, an untyped `Map`).

### Added

- **Install check.** `npm run check:install` (`scripts/check-plugin-install.mjs`) repeats Obsidian's installer downloads against the latest release. It runs as the last release step and every six hours in `.github/workflows/install-check.yml`.
- OpenSpec proposal for AsciiDoc notes (`openspec/changes/asciidoc-notes`).

## 0.9.0 — 2026-10-08

### Added

- **Typed Graph Schema 0.2: ids and template tokens.** A type can declare `id` rules (`uuid`, time-ordered `uuid7`, `timestamp`, `luhmann`), each stored in its own property, with `auto` and `filename` options. Templates may use `{{title}}`, `{{date}}`, `{{time}}`, `{{id}}`, `{{<id property>}}`, `{{parent}}`, `{{parent-id}}` and `{{parent-link}}`. TGS 0.1 stays published; every 0.1 schema note is valid 0.2.
- **New typed note menu (plugin).** The command *New typed note*, a ribbon menu with one entry per type, and *New typed note here* in the folder menu replace *Create note from type*. *New child note*, *New sibling note* and *New top-level note* create Luhmann ids from the active note.
- **Zettelkasten ontology.** Fleeting, literature, permanent, structure and project notes, book and article sources with writers, highlights and topics, a `uid` for every type, optional Luhmann ids on permanent notes, one template per note type and new examples. *Breaking for existing users of the gallery ontology:* `Zettel` and `stage` are replaced by the note types, and `Source` by `BookSource` and `ArticleSource`.
- **Website.** New home page, Agents, Obsidian, Teams, Install and Compare pages, launch articles, demo clips, and on the ontology page a Zettelkasten walkthrough and schema maps of every ontology.

### Changed

- The core library, `tg` and the sidecar read TGS 0.2; `tg` itself has no new commands.

## 0.8.0 — 2026-10-07

### Added

- **Code ontology in `tg init`.** `tg init --write` now also writes `lat.md/code-ontology.md`, a guide to six intent types (Decision, Requirement, Scenario, Constraint, Concept, Change) and eleven edge types (`implements`, `verifies`, `-contradicts`, `supersedes`, `motivated_by`, `constrains`, `refines`, `depends_on`, `defines`, `introduced_by`, `changed_by`), and `ontology/code-types.md`, the same vocabulary as a TGS schema that exports to SHACL (`tg schema export shapes.ttl --schema-folder ontology`). The note is appended to the lat.md index; neither file is overwritten on a later run. `--no-ontology` skips both, and `tg gen ontology.md` / `ontology-schema.md` print them.
- **File types label sections.** A `type:` in a lat.md file's frontmatter (scalar, inline list or block list) labels every section below the title, so `tg cypher` can match `(s:Requirement)` or `(s:Decision)`.
- **Ontology gallery.** `ontologies/` holds four downloadable ontologies as plain Markdown vaults (Zettelkasten, book management, requirements and coding, prompts and agents) plus a shared `core` that declares edge types several of them use, so they can be combined. The website has a gallery page with downloads and usage (`ontologies.html`; zips built by `npm run site:ontologies`) and an article on composing ontologies with a shared core, multi-label notes and mixins.
- Articles: the coding-ontology article is extended and a new one covers using the ontology by role.

### Changed

- The agent instruction block and the `tg-graph` skill mention the ontology vocabulary.
- `.gitignore` skips the rendered `articles/*.html`, whose code samples contain `@tg:` examples that `tg check` read as real annotations.

## 0.7.1 — 2026-10-06

Fixes for the community review of 0.7.0.

### Changed

- Release assets `main.js` and `styles.css` carry GitHub build-provenance attestations.
- Lint cleanups: unnecessary regex escapes, a control character in the SHACL exporter's IRI escaping, redundant type assertions, and an inline style in the VS Code graph webview.

## 0.7.0 — 2026-10-06

Typed Graph Schema (TGS) 0.1 and SHACL interop. See [An ontology you can edit by hand](https://typedgraph.org/blog-typed-graph-schema.html) and the [specification](https://typedgraph.org/spec/tgs/v0.1/).

### Added

- **Several types in one schema note.** `schemas:` declares any number of types, so one note can describe a whole subsystem; `schema:` (the type named by the note title) still works and both can be combined. A type declared twice uses the first by path and reports both notes.
- **Edge types.** `edgeTypes:` declares an edge type with `from`, `to`, its own `properties`, `uri` and `visualization`. Edge properties, required edge properties and edge endpoint types are validated.
- **Richer edges and properties.** `edges` accepts a map (`worksAt: Company`, or `{target, many, required}`); properties gain `many`, `values` and `uri`, and the kinds `datetime` and `list`. IRIs and CURIEs with built-in and declared prefixes, and a `tgs:` version key.
- **Templates.** A type can link a template note with `template:`; a type with no template gets one generated from its schema.
- **SHACL.** `tg schema export <out.ttl>` and `tg schema import <file.ttl>`, and the plugin commands *Export schemas as SHACL* and *Import SHACL shapes*. Export is deterministic and round-trips losslessly; import reports every construct outside the supported subset and never deletes notes. New setting: Schema base IRI.
- **An open specification.** [TGS 0.1](https://typedgraph.org/spec/tgs/v0.1/) with a JSON Schema, conformance examples and the `tgs:` namespace page.

### Changed

- An `edgeTypes` entry's `visualization` styles that edge type and wins per attribute over a type's `visualization.edges`.
- Schema `edges` are now rules internally; code that used `TypeSchema.edges` as a string list should use `edgeNames()`.

## 0.6.0 — 2026-10-06

Open Knowledge Format (OKF v0.2) compatibility. See [Getting your vault OKF-ready](https://typedgraph.org/blog-okf-ready.html).

### Added

- **Markdown link targets in edges.** `knows:: [Bob](/people/bob.md) {since: 2020}` is a typed edge, alone or mixed with wikilinks. Paths from the vault root (`/x.md`) and relative paths (`./x.md`, `../x.md`) resolve, percent escapes are decoded, and links to web pages are never edges. Works in the plugin, the sidecar and the CLI.
- **`tg export <out> --format okf`.** Writes a conformant OKF bundle. Wikilinks become markdown links from the bundle root, and typed edge lines keep their type, sign and properties, so tg reads the bundle back into the same graph. Every concept gets a string `type` (`--default-type`, default `Note`), plus a `title` and `description` when missing. Notes named `index.md` or `log.md` are renamed, embedded attachments are copied, and every folder gets an `index.md` (only the root one declares `okf_version: "0.2"`). The command prints a change report and verifies the output.
- **`tg okf check [dir]`.** Checks any folder against OKF conformance. It exits 1 only on conformance errors; broken links, wikilinks and missing descriptions are warnings. Supports `--json`.
- **Plain link edges (opt-in).** With `OBSIGRAPH_LINK_EDGES=1`, the sidecar turns every plain link in prose into an untyped `links_to` edge, which is how OKF reads links, so third-party bundles load as connected graphs. It is off by default.

### Changed

- A non-empty frontmatter `title` now becomes the node's `title`; before, the file name always overwrote it.
- A frontmatter `types` list adds node labels after those from `type`.
- The CLI bundle now loads bundled CommonJS dependencies through `createRequire`.

## 0.5.0 — 2026-10-04

- The `tg` CLI: a drop-in replacement for lat.md with typed `@tg:` code annotations, openCypher over docs and code, lexical search, agent setup, and `export` / `import`.
- The code layer: annotated source symbols as graph nodes in the plugin and the CLI.
- lat.md folders read in place inside an Obsidian vault.
