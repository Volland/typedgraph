# Changelog

## 0.23.0

- **Ontology graph.** The graph panel has a third scope, Ontology, also opened by `Typed Graph: Open Ontology Graph`: it draws the workspace's ontology as a graph (types, edge types, properties, elements, sections and edge rules), capped and exported like the whole-project scope.
- **Edges in comments.** `<!-- @tg: motivated_by:: [[constraints#Session limit]] -->` in Markdown is an edge that readers of the page do not see.
- **Edges shown in code blocks.** An edge line in a fenced block that is itself shown inside a longer fence is no longer read as an edge.

## 0.22.0

- **Set up Typed Graph lists the default roles.** With CLI 0.45.0 or later setup also writes `.tg/config.json` with the roles `reviewer`, `security` and `qa`, and a Claude Code agent for each. The confirmation names these files.

## 0.21.0

- **Roles in `.tg/config.json`.** The file's `roles` get completion, descriptions and checks as you type. A role says which part of the graph an agent sees; `tg mcp --role` serves it.
- **Reading order in Markdown books.** `includes::` lines of a Markdown note get an `order` property from their position; an `order` you write wins.
- **Set up Typed Graph runs the latest CLI.** The setup flow runs the newest `@typedgraph/cli` on npm, 0.42.0 once it is published there.

## 0.20.0

Thanks to [@cr7pt0gr4ph7](https://github.com/cr7pt0gr4ph7) (Lukas Waslowski), who contributed every change in this release.

- **Dataview keys on edge lines.** Edge lines accept every key Dataview accepts for a full-line inline field, such as `Works for:: [[Acme]]` or `**knows**:: [[Bob]]` (read as `knows`), so the graph and the inverse edges written on save see them.
- **Set up Typed Graph runs the latest CLI.** The setup flow runs `@typedgraph/cli` 0.40.0 once it is on npm, where `tg schema` is an alias of `tg ontology`.

## 0.19.0

Thanks to [@cr7pt0gr4ph7](https://github.com/cr7pt0gr4ph7) (Lukas Waslowski) for the `.tg/config.json` support in this release.

- **Set up Typed Graph installs the harvest skill.** The setup flow runs Typed Graph 0.39.0, so it adds the `tg-harvest` skill, which proposes decisions and constraints from past agent sessions with quoted evidence. The confirmation lists the file.
- **Options from `.tg/config.json`.** A new `typegraph.frontmatterEdges` setting reads links in frontmatter properties as edges. It and the inverse edge placement, heading, property winner and deletion winner follow `parser.frontmatterEdges` and `sync.inverseEdges` in the workspace's `.tg/config.json` unless you set them, the same as `tg validate` and `tg inverses`. The extension never writes the file. Writing inverse edges on save stays a VS Code setting.
- **`.tg/config.json` is checked as you type.** The extension registers a JSON Schema for every `.tg/config.json`, so its keys get completion and descriptions, and an unknown key or a schema or templates folder outside the project is underlined.
- **Renamed to Typed Graph.** The extension's display name, activity bar, command titles (`Typed Graph: Open Graph`, ...) and graph export and PDF titles say Typed Graph instead of TypeGraph. Command ids and `typegraph.*` settings are unchanged, so keybindings and settings keep working.

## 0.18.0

Thanks to [@cr7pt0gr4ph7](https://github.com/cr7pt0gr4ph7) (Lukas Waslowski) for this release.

- **Invalid frontmatter is reported.** Picks up Typed Graph 0.34.0: a Markdown note whose frontmatter is not valid YAML, or not a mapping, gets a `frontmatter-yaml` warning instead of silently losing its type and properties. ([#33](https://github.com/Volland/typedgraph/pull/33))
- **Misspelled type names are reported.** A type name that no schema declares, in an edge type's `from` or `to`, a type's edges, an element's `type` or a note's `type`, gets an `unknown-type` warning (TGS 0.8 draft). ([#35](https://github.com/Volland/typedgraph/pull/35))

## 0.17.1

- Picks up Typed Graph 0.33.2. Inverse edges on save still wait for saves to pause and now use Node's timers directly. Nothing changes for users.

## 0.17.0

Thanks to [@cr7pt0gr4ph7](https://github.com/cr7pt0gr4ph7) (Lukas Waslowski) for this release.

- **Type aliases.** Picks up Typed Graph 0.33.0 and the TGS 0.8 draft. A schema type can declare other names (`aliases: [ADR, Choice]`), and a note typed with an alias counts as the primary type. New Typed Note, New Child Note and New Sibling Note show each type's aliases and find a type by any of them. ([#29](https://github.com/Volland/typedgraph/pull/29))

## 0.16.0

Every change in this release is by [@cr7pt0gr4ph7](https://github.com/cr7pt0gr4ph7) (Lukas Waslowski). Thank you, Lukas!

- **The schema folder follows `.tg/config.json`.** New Typed Note, New Child Note and New Sibling Note read types from `schemaFolder` in the workspace's `.tg/config.json`, the same folder the `tg` CLI and the Obsidian plugin use. The file is read again each time, so an edit applies at once. `typegraph.schemaFolder` now defaults to empty; set it to override the config. Without either, the folder is `Types/` as before. A value outside the workspace is refused with a warning. ([#25](https://github.com/Volland/typedgraph/pull/25))
- **Inverse edges.** Typed Graph Schema 0.7 lets an edge type name its reverse direction (`inverseEdge: has_employee` on `works_at`), so each note can write a relation from its own side. Backlinks list an incoming edge under its name at the open note, and two commands, `TypeGraph: Write missing inverse edges in the vault` and `… of the current note`, write the missing end of each edge into the note at its other end. `typegraph.inverseEdges.onSave` does that whenever you save a note. Placement (heading, end of note or frontmatter), heading, which end wins when the ends disagree, and whether deletions are mirrored (and judged by which end) are settings with the same names and defaults as in the Obsidian plugin. ([#26](https://github.com/Volland/typedgraph/pull/26))
- **Type inheritance.** Picks up Typed Graph 0.32.0 and TGS 0.7: a type declared with `is` inherits its supertypes' properties, edges and template, and New Typed Note, New Child Note and New Sibling Note do not offer abstract types. ([#27](https://github.com/Volland/typedgraph/pull/27))

## 0.15.0

- **Set up TypeGraph installs the team map skill and the shared core.** The setup flow runs Typed Graph 0.30.0, so it adds the `tg-team` skill (who owns, knows and decided what, and which agent acts for whom) and `Types/core-types.md`, the edge types the code ontology shares with the ontology gallery. The confirmation lists both files.
- Picks up the shared core of Typed Graph 0.30.0: the code ontology's types are open to other ontologies, and every gallery ontology composes with it without a duplicate declaration.

## 0.14.0

- **Type descriptions in New Typed Note.** The type picker shows what each type means, from the `description` a schema note declares (Typed Graph Schema 0.4), and still matches on it as you type. Types without a description show their properties as before.
- Picks up the shared core of Typed Graph 0.26.0: schema notes with `elements`, `sections` and descriptions read without warnings, and the `tg` setup flow installs the code ontology that describes every type and edge, with the new `tg upgrade` to refresh projects set up earlier.

## 0.13.1

- **Faster indexing of large workspaces.** Building the graph is now linear in notes and links. Before, every new note re-resolved the links of every note that pointed at any missing note, so a workspace of thousands of linked notes took minutes to index. The fix is in the shared core (Typed Graph 0.25.0, #11).

## 0.13.0

- **Live force layout.** The graph panel lays nodes out with a force simulation instead of a one-shot layout: nodes keep settling, a node lying across an edge is pushed off it and overlapping labels move apart. Drag a node to pin it where you drop it and shift-click to toggle a pin; pinned nodes get an accent border. Right-click still expands a node. Default node size, link thickness and label fade are smaller.
- The HTML export starts at the saved layout and settles under the same forces when you drag a node.

## 0.12.0

- **Node subtitles.** A note's frontmatter `subtitle` is drawn after its title, as `spec — billing`, in the graph panel, the details panel and the HTML and PDF exports, so notes that share a file name such as `spec.md` stay apart.

## 0.11.0

- **AsciiDoc notes.** `.adoc` files are indexed as notes beside markdown: properties from a leading `////` block and `:tg-*:` attributes, edges from `// @tg:` comments, with backlinks and the graph for `.adoc` editors. The setting `typegraph.asciidoc` (default on) turns it off, and the file watcher and activation cover `.adoc`.
- **New typed notes** keep the format of the type's template: an `.adoc` template creates an `.adoc` note with its properties filled in.

## 0.10.1

- **Fixed an empty graph on first open.** The new panel takes focus before it reports ready, so no file was active and the *Active file* graph stayed empty until you switched editors. It now starts from the file you had open, and an empty graph says why in the toolbar.

## 0.10.0

- **Whole project graph.** The new command `TypeGraph: Open Full Graph`, a button in the Backlinks title bar and a *Whole project* toggle in the graph panel draw every node and edge. The setting `typegraph.fullGraphLimit` (default 2000) caps it, keeping the most connected nodes and saying how many were left out.
- **Export as HTML.** `TypeGraph: Export Graph as HTML` saves a single self-contained page with the panel's layout, pan, zoom and a details panel; it loads nothing from the network.
- **Export as PDF.** `TypeGraph: Export Graph as PDF` saves a one-page vector PDF with selectable labels, a white background, and the scope and node and edge counts in its caption and metadata.
- The graph panel has a toolbar with the scope toggle and Export HTML and Export PDF buttons.

## 0.9.2

- **Set up TypeGraph** lists the new `tg-migrate` skill among the files `tg init` installs. With `tg` 0.18 or later, `tg migrate` turns a lat.md project into a typed graph: typed files, typed links with metadata, and `@tg:` code edges.

## 0.9.1

- The README describes the current `tg init`: it sets up Claude Code, Codex, Cursor, GitHub Copilot, OpenCode, Kilo Code, Pi, Oh My Pi or any `AGENTS.md` agent, writes the files, and prints only the diff with `--dry-run`.

## 0.9.0

- **Set up TypeGraph** now opens the new `tg init` setup in the terminal: pick your coding agents (Claude Code, Codex, Cursor, GitHub Copilot, OpenCode or any `AGENTS.md` agent), what to set up or update, and whether docs live in `lat.md/` or `tg.md/`. The confirmation lists the default files, including the code ontology's `Types/code-types.md` and its templates in `Templates/`.
- A workspace whose docs are in `tg.md/` counts as set up, like one with `lat.md/`.
- The README covers the setup, skills for every agent, and the OpenSpec rules that make generated tasks annotate code and tests.

## 0.8.5

- The graph no longer runs a layout on an empty, not yet sized canvas, which could throw on first render (from #4 by @ma-be).

## 0.8.4

- The README describes the `tg` CLI (lat.md compatible checks, typed code annotations, Cypher, trace and validate) and the agent setup: hooks, MCP server and skills.

## 0.8.3

- Edge notes: a note with `type: edge`, `from`, `to` and `edgeType` frontmatter shows as an edge between its endpoints in the graph, and opening it shows that edge. Backlinks for such an edge open the edge note.

## 0.8.2

- Setup now lists the three new `tg` skills (`tg-trace`, `tg-impact`, `tg-audit`) among the files `tg init` will create.

## 0.8.1

- The graph clears expanded nodes when you switch to another file, as in Obsidian; expansions still survive refreshes of the same file, and the last file stays shown while focus is in the graph.
- The Backlinks view says when the active file is outside `typegraph.roots`, and shows the "Set up TypeGraph" offer as the welcome view or as a row below the backlinks.

## 0.8.0

- **New typed notes.** `TypeGraph: New Typed Note` (command palette, the Explorer folder menu and the Backlinks title bar) creates a note from a type declared in your schema folder (`typegraph.schemaFolder`, default `Types/`), using the type's template and never overwriting a file.
- **Generated ids.** Types can ask for ids with the new `id` key of TGS 0.2: a random UUID, a time-ordered UUID v7, a timestamp, or a Luhmann id.
- **Luhmann branching.** `TypeGraph: New Child Note` and `New Sibling Note` create the next free id (`1` to `1a` to `1a1`, `1b`, `2`) next to the active note, with a link back through the template.
- Templates may use `{{title}}`, `{{date}}`, `{{id}}`, `{{parent-link}}` and more.
- The extension now writes files, but only the notes you create with these commands.

## 0.7.0

- Setup now installs `tg` 0.7.0, which adds `tg schema export` and `tg schema import` for exchanging Typed Graph Schema notes with SHACL. The extension itself does not read schema notes, so nothing else changes in the editor.

## 0.6.0

- Typed edges written with markdown links (`knows:: [Bob](/people/bob.md)`) show up in backlinks and the graph, so Open Knowledge Format bundles work.
- A frontmatter `title` is used as the node title in the graph.
- Published on Open VSX as `pavlyshyn.typegraph-vscode`; the manifest's publisher now matches.

## 0.5.0

- Typed backlinks panel for the active markdown note or source file, grouped by edge type with sign and properties.
- Source files show the `lat.md` sections their `@lat` annotations point at, and sections show the code that points back.
- Graph view of the active file's neighborhood, with click-to-expand, using VS Code theme colors.
- "Set up TypeGraph" runs `tg init` in a visible terminal after you confirm the files it will touch.
- `typegraph.roots` and `typegraph.ignore` settings. No telemetry.
