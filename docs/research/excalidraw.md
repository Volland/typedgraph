# Query results and local graphs in Excalidraw

Idea note, Dec 19, 2026. Can Typed Graph draw query results and a note's local graph in Excalidraw, and can a person model the graph there and write the result back to notes? It looks at what Excalidraw and its Obsidian ecosystem offer, what Typed Graph already has, and where the idea fits the roadmap. Status: an idea in the roadmap's Ideas list (`lat.md/roadmap.md`), not planned into a phase, apart from step 0, a fix that stands on its own.

Revised Dec 19, 2026, after checking the note against the code. Edge placement already exists in core, so step 3 costs less than first thought and refresh costs more. Step 0, the success gate, the ownership rules for refresh and a third experiment were added, and the estimates were redone.

## TL;DR

- **A local graph is a query.** The Graph view already binds `$activeFile`, so `MATCH p = (n {path: $activeFile})-[*1..2]-() RETURN p` is the active note's local graph. Drawing query results in Excalidraw gives local graphs for free; there is no second feature.
- **Build a drawing the query keeps up to date, not a one-off export.** The drawing stores its query. A refresh adds new results, greys out ones that went away, and keeps every position the user moved and every annotation they drew. Neither Typed Graph's Cytoscape views, which lay out again, nor a plain Excalidraw drawing, which never changes, does that. Refresh is the part that sets it apart, so it is the part to get right.
- **Modelling comes as a third step.** An arrow drawn between two Typed Graph shapes, labelled with an edge type, becomes a `- type:: [[target]]` line in the source note, checked against the ontology and shown as a diff first. The graph still reads only Markdown, so the drawing is an editor, not a new note format.
- **Most of the pieces exist.** The VS Code PDF export already reads a host-neutral scene from the renderer, and the code that places an edge line in a section is already in core and used by `tg link`.
- **Fix drawings in the index now.** The plugin indexes Excalidraw drawings as notes today, whether or not this idea is built (step 0).
- **Not for pull requests.** GitHub does not display `.excalidraw` files. A diagram in a pull request is better served by Mermaid output, which is a separate and smaller idea.

## What the market has

A scan on Dec 19, 2026. These are the projects' own claims, not tested.

| Project | What it does | Typed or schema-aware |
| --- | --- | --- |
| Excalidraw (Obsidian plugin) | Drawings stored as `.excalidraw.md`. A scripting API, ExcalidrawAutomate, adds shapes, text and arrows bound to shapes (`addElementsToView`, `connectObjects`). Markdown notes can be embedded in a drawing. | No |
| ExcaliBrain | Draws the active note's neighbourhood in Excalidraw. Reads Dataview inline fields as relationships and sorts them into parents, children, friends and siblings; plain links count as inferred. | Partly: field names map to five fixed groups, with no edge labels, signs, properties or queries |
| Breadcrumbs, Synapses | Hierarchies from `parent::`, `child::` and similar inline fields. | Partly: fixed hierarchy fields |
| Excalidraw MCP (community) | Lets an agent create and edit drawings in Obsidian. | No |
| Typed Graph | Typed, signed edges with properties, schema notes, Cypher, a Cytoscape Graph view and inline blocks, PDF and HTML export in VS Code. | Yes, but no Excalidraw output and no hand-kept layout |

So "a local graph drawn in Excalidraw" exists in ExcaliBrain. What none of them has is a drawing whose content comes from a typed query, refreshes, keeps the layout a person gave it, and writes edges back checked against an ontology.

## What Typed Graph already has

Checked against the code on Dec 19, 2026.

- **A scene to convert from.** `packages/vscode/src/pdf.ts` defines `Scene`: for each node its centre, size, shape, colour, label and stub flag; for each edge its colour, line style, sign and label. It is plain data, which the webview reads from the renderer for `buildGraphPdf`. An Excalidraw writer needs exactly this, so `Scene` should move into `graph-ui` and both writers sit beside each other.
- **Layout without a screen.** `Simulation` in `packages/graph-ui/src/simulation.ts` has no DOM or Cytoscape dependency and is driven by `tick()` and `step()`. `toElements` and `neighborhood` are host-independent. The CLI can lay out a query result and write a drawing on its own.
- **Resolved styles and captions.** `resolveNodeStyle`, `resolveEdgeStyle` and `nodeCaption` give the same colours and labels every host draws.
- **The active note in queries.** The Graph view runs queries with `{ activeFile }` (`packages/plugin/src/view/graph-view.ts`), which is what makes a local graph a query.
- **Edge placement.** `edgeInsertion` and `insertLines` in `packages/core/src/latmd/write.ts` put an edge line into a section's own lines, below its leading paragraph, and run in any host. `planLink` in `packages/cli/src/write.mts` builds on them for `tg link`: it resolves the section, skips an edge the section already has, handles the `-` form and returns a before-and-after plan. Its file reading and its scope and validation checks use Node, so they stay in the CLI.
- **Typed note creation and the ontology's endpoints.** `packages/plugin/src/schema-commands.ts` creates notes from a type's template, and edge types declare `from` and `to`, as the Graph view authoring note relies on too.
- **No output format flag yet.** `tg cypher` has `--json` and nothing else; an Excalidraw or Mermaid output is a new flag.

## Proposal

Step 0 now, then three steps, each useful on its own.

### 0. Keep drawings out of the graph

The plugin indexes every `.md` file in scope (`packages/plugin/src/vault-index.ts`), and Excalidraw stores each drawing as one. A drawing's text elements and embedded files are wiki links, so a drawing that shows forty notes is a hub in every query, for every user of both plugins today.

- Skip a file whose frontmatter has `excalidraw-plugin:` when indexing, both on the first scan and on change events. A setting turns drawings back on for anyone who wants them.
- Ship it as a fix, independent of the rest of this note.

### 1. Snapshot

Draw a query result as an Excalidraw drawing.

- Each node becomes a rectangle, ellipse or diamond in its resolved colour, with its caption bound inside. Each edge becomes an arrow bound to both shapes, labelled with its edge type; negative edges are dashed red, as in the renderer.
- Every element carries `customData.tg = { id, type }` (an edge also its edge id), and a node's element links to its note.
- One writer for every host. It turns a `Scene` into Excalidraw elements and lives in `graph-ui` next to the PDF writer. It writes a small, fixed set of element fields and leaves the rest to Excalidraw's loader (see experiment 3). Snapshot does not need ExcalidrawAutomate.
- Surfaces:
  - Obsidian: "Open in Excalidraw" in the Graph view and in a `graph-query` block's menu, writing a `.excalidraw.md` file with the drawing as uncompressed JSON.
  - VS Code: "Export as Excalidraw" next to the PDF and HTML exports, writing `.excalidraw` JSON.
  - CLI: a new `tg cypher` output flag that writes `.excalidraw` JSON, laid out by `Simulation`. Agents can call the same through MCP.
- Build one host first. Obsidian, where Excalidraw users and ExcaliBrain already are, unless the request comes from VS Code users.

### 2. Refresh

Keep the drawing in step with the graph.

- The drawing stores its query, and for the Obsidian case the followed note, in frontmatter (for example `tg-query:` and `tg-focus:`).
- Refresh reads the drawing, runs the query again and matches elements by `customData.tg.id`. In Obsidian it reads through ExcalidrawAutomate, because the plugin saves drawings compressed.
- **Who owns what.** Typed Graph owns an element's `customData.tg`, its link and its style. The user owns its position, its size and its caption once they edit it. Refresh changes only what Typed Graph owns, and records a caption the user edited so it is not overwritten.
- What a refresh does:
  - New nodes and edges are added next to a neighbour already in the drawing, laid out by `Simulation` with the existing elements pinned.
  - Elements whose node or edge is gone are greyed out and tagged, not deleted, so the user decides.
  - A Typed Graph element the user deleted is recorded in the drawing's frontmatter and not added again; a command clears the record.
  - Changed types and styles are updated in place; positions are never changed.
  - Elements without `customData.tg` (the user's notes, frames, sketches) are never touched.
- **Following the note.** When the note in `tg-focus:` is renamed, the plugin updates the frontmatter, as it does for links. A local-graph drawing is the same thing with `$activeFile` bound to the note it was made for.

### 3. Model

Send changes back to the notes.

- **Shared write path first.** Move the pure part of `planLink` into core, so the plugin, the CLI and the Graph view authoring idea plan an edge line the same way. Each host keeps its own file reading and checks.
- **Draw an edge.** An arrow bound to two Typed Graph shapes and labelled with an edge type is a proposed edge. "Apply to notes" checks the label against the edge types whose `from` and `to` allow the two node types, then shows the diff that adds `- type:: [[target]]` to the source note, in the section the node stands for. A node that stands for a whole file takes the line in its title section. A `-` prefix on the label proposes a negative edge where the edge type allows it.
- **Create a node.** A shape from an Excalidraw library generated from the ontology (one item per type, in its style, with `customData.tg.type`) and given a caption becomes a new note from that type's template.
- **Remove an edge.** Deleting an arrow never deletes an edge line by itself. It marks the edge for review in the next apply.
- **Check on the spot.** After an apply, the drawing shows what `tg validate` would report for the touched nodes, as the Graph view authoring note proposes.

Out of scope: reading a drawing's arrows into the graph without an apply, live re-rendering inside Excalidraw on every vault change, Lucide icons in shapes, tables as drawings, and diagrams for pull requests.

## Fit with the roadmap

- **Freeze.** Step 0 only narrows what is indexed. Steps 1 and 2 only write files. Step 3 writes Markdown edge lines; the graph never indexes the drawing, so no note format is added. Reading a drawing's arrows as edges directly would be a new format and waits until the freeze lifts, like the `.canvas` bridge in the Graph view authoring note.
- **Relation to Graph view authoring.** Step 3 is the same idea with Excalidraw doing the drawing in place of new drag gestures in Cytoscape, and Excalidraw already works with touch. Both start from `planLink` in core. Build only one of them, whichever the ontology modellers ask for.
- **Audience.** Ontology modellers of Phase D and people who present architecture: a diagram that starts from the real graph and survives a refresh is useful in slides and docs.
- **Operating rules.** It answers no outside request yet and moves no current gate, so steps 1 to 3 stay an idea until someone asks. Step 0 is a fix and needs no request.
- **Gate.** Start step 1 when two ontology modellers ask for it. Count it as working when an outside user refreshes the same drawing over several weeks.
- **Agents propose, people decide.** An agent may create or refresh a drawing; only a person's apply writes edges. The guard on `decided_by` is unchanged.

## Risks and costs

- **Shapes and icons.** Excalidraw has rectangle, ellipse and diamond. Types drawn as `tag`, `barrel` and the other Cytoscape shapes keep their colour and fall back to a rounded rectangle, and icons are dropped. Edge properties go to `customData`, and optionally to the arrow label.
- **Size.** Use the element cap that `planRender` applies to blocks, and say so in the drawing when a result was cut.
- **API stability.** The ExcalidrawAutomate method names in this note come from archived documentation. The maintainers name `src/shared/ExcalidrawAutomate.ts` as the reference. Only refresh and model depend on it, so a snapshot keeps working when it changes. The file format also changes between Excalidraw versions; the writer keeps to few fields, and experiment 3 checks that Excalidraw fills in the rest.
- **Reading the user's edits.** Refresh and model read a drawing a person changed by hand: arrows unbound from their shapes, labels retyped, shapes grouped. Each case needs a test, and refresh is where most of the time goes.
- **Where the edge line goes.** Solved for sections by `edgeInsertion`; what is left is the rule for a node that is a whole file, and moving `planLink` into core.

### Estimates

Focused working days for one developer, including tests and the `lat.md` and OpenSpec docs this repository requires.

| Work | Days | Confidence |
| --- | --- | --- |
| Step 0: skip drawings when indexing, with a setting | 0.5–1 | High |
| Experiments 1 to 3 | 1 | High |
| Step 1 on one host | 4–6 | Medium |
| Step 1 on all three hosts | 7–10 | Medium |
| — move `Scene` into `graph-ui` | 0.5 | |
| — the writer: bound text, arrow bindings, `customData`, golden-file tests | 2 | |
| — CLI flag with layout by `Simulation` | 1–1.5 | |
| — VS Code export | 0.5 | |
| — Obsidian command and file | 1–1.5 | |
| Step 2: reading drawings, matching, placing new nodes, deletion records, following renames | 6–9 | Low to medium |
| Step 3: `planLink` into core, shared with Graph view authoring | 1–2 | Medium |
| Step 3: reading arrows, endpoint filter, diff window, ontology library, removals, checks | 6–9 | Medium |
| All three steps | about 5 to 6.5 weeks | |

## Experiments before step 1

Three checks that may give part of the result with no code:

1. **ExcaliBrain on typed edges.** Typed Graph edge lines are Dataview inline fields. Map a vault's edge type names onto ExcaliBrain's groups and see what the local graph looks like. If it looks useful, publish it as a docs page on using Typed Graph with ExcaliBrain. It also shows what is lost without Typed Graph: edge labels, signs, properties and queries.
2. **A `graph-query` block in a Markdown embed.** Embed a note holding a `graph-query` block in an Excalidraw drawing and see whether the block runs. If it does, a live Cytoscape result can already sit inside a drawing, next to hand-drawn notes.
3. **A hand-written minimal drawing.** Write a drawing with only the fields the writer would set (ids, type, position, size, colours, bound text and arrow bindings), open it in Obsidian and on excalidraw.com, and check that Excalidraw fills in the rest and keeps the bindings.

## Next step

Ship step 0. Run the three experiments and record the result here. Then open a GitHub discussion with a screen recording of a step 1 mock-up and ask the ontology modellers whether they want it. If two ask, write steps 1 and 2 up as the OpenSpec change `add-excalidraw-drawings`, built for one host first, and step 3 together with `add-graph-view-authoring`.

## Sources

- [Obsidian Excalidraw plugin](https://github.com/zsviczian/obsidian-excalidraw-plugin/) and its [directory page](https://community.obsidian.md/plugins/obsidian-excalidraw-plugin)
- [ExcalidrawAutomate objects API](https://zsviczian.github.io/obsidian-excalidraw-plugin/API/objects.html) and the [ExcalidrawAutomate library reference](https://raw.githubusercontent.com/zsviczian/obsidian-excalidraw-plugin/refs/heads/master/docs/AITrainingData/ExcalidrawAutomate%20full%20library%20for%20LLM%20training.md)
- [Excalidraw forum thread on Markdown embeds](https://forum.obsidian.md/t/excalidraw-full-featured-sketching-plugin-in-obsidian/17367?page=3)
- [ExcaliBrain](https://github.com/zsviczian/excalibrain) and its [directory page](https://community.obsidian.md/plugins/excalibrain)
- [Breadcrumbs edge fields](https://publish.obsidian.md/breadcrumbs-docs/Edge+Fields), [Synapses](https://community.obsidian.md/plugins/synapses)
- [Excalidraw MCP](https://community.obsidian.md/plugins/excalidraw-mcp-antidian)
- [Forum: categorising relationships between notes](https://forum.obsidian.md/t/categorise-types-of-relationships-between-notes-inside-mocs/53864)
