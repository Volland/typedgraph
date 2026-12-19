# Authoring from the Graph view

Idea note, Dec 17, 2026. Should the Obsidian plugin let people build the graph visually, as a mind map, and write the result back to notes? It looks at what the Obsidian ecosystem already has, and at where the idea fits the roadmap. Status: an idea in the roadmap's Ideas list (`lat.md/roadmap.md`), not planned into a phase.

## TL;DR

- **Don't build a mind-map product.** Obsidian already has many Canvas mind-map plugins, and several that sync Canvas connections to note properties. Copying them adds a surface the roadmap freezes and moves no phase gate.
- **Do build a small write mode for the existing Graph view, once a user asks for it.** Drag from one node to another to add a typed edge line. Right-click empty space to create a typed note from its template. Both are checked against the ontology as you go.
- **This is the part only Typed Graph can do.** No plugin we found offers only the edge types the schema allows between two node types, or creates a note from its type's template with its required properties. That needs an ontology, and Typed Graph has one.

## What the market has

A scan of the Obsidian community directory on Dec 17, 2026. These are the listings' own claims, not tested.

| Group | Plugins | What they do | Typed or schema-aware |
| --- | --- | --- | --- |
| Mind maps on Canvas | Canvas Mind Map, Canvas Mind Tree, Cammvas, Lovely Mindmap, Canvas Quick Mindmap, Mind Map Canvas | Keyboard-driven mind maps stored as `.canvas` or nested lists. Canvas Mind Map can create notes from a map. | No |
| Canvas and properties sync | Semantic Canvas, Enhanced Canvas, Advanced Canvas | Connecting cards writes frontmatter. Semantic Canvas syncs both ways and draws nodes and arrows from list properties. Advanced Canvas draws edges from a `canvas-edges` property. | Partly: property names act as edge labels, with no schema behind them |
| Read-only maps | ExcaliBrain, Juggl, NosyGraph, Graph Link Types | Show the vault's links and metadata as a structured map or a labeled graph. | Read-only |
| Typed graph | Typed Graph | Typed, signed edges with properties, schema notes, Cypher, a Graph view with editable properties. | Yes, but you can't draw edges or create notes from the graph |

So "draw on a canvas and get notes and links" is already covered. Nothing we found checks a drawing against an ontology.

## What the plugin already has

Most of the pieces are built. The new work is two gestures and one check.

- **Renderer and interaction.** The Graph view leaf (`packages/plugin/src/view/graph-view.ts`) runs on the shared Cytoscape renderer with a force simulation, pinning, a node context menu and remove and collapse.
- **Schema-aware editing.** The details pane edits properties against the type's schema, with enum dropdowns. It writes through `processFrontMatter`.
- **Typed note creation.** `packages/plugin/src/schema-commands.ts` already creates notes from declared types and their `Templates/` notes.
- **Allowed endpoints.** Edge types declare `from` and `to`, so the ontology already knows which edge types can join two nodes.

## Proposal

A write mode in the Graph view leaf, off by default and turned on with the same pen icon the details pane uses.

1. **Draw an edge.** Drag from a node's handle to another node. A menu lists only the edge types whose `from` and `to` allow the two types, each with its ontology description. Picking one appends `- type:: [[target]]` to the source note, in the section the node stands for.
2. **Create a node.** Right-click empty space, or drop an edge on empty space, and pick a type. The note is created from that type's template, in that type's folder, and, if an edge was being drawn, linked by it.
3. **Check on the spot.** After each write, the node shows the diagnostics `tg validate` would give: a missing required edge, a disallowed endpoint, a missing required property.
4. **Negative edges.** The menu also offers the `-` form where the edge type allows it, so `-contradicts` can be drawn too.

Out of scope: storing the layout, editing `.canvas` files, keyboard tree editing, and creating whole subtrees at once. Those are what the mind-map plugins do well.

## Fit with the roadmap

- **Audience.** It serves the ontology modellers of Phase D, who already contribute, and it makes Obsidian more of the human editor the Focus section describes.
- **Operating rules.** It answers no outside request yet and moves no current gate. Phase B waits on the Action running on two outside projects, and Phase C on a first useful trace in under 10 minutes. So it stays an idea until someone asks.
- **Freeze.** It adds no host and no note format. Reading labeled `.canvas` edges as typed edges would be a cheap bridge to the mind-map plugins, but `.canvas` is a new format, so it waits until the freeze lifts.
- **Agents propose, people decide.** A person drawing an edge is a person deciding, so no `proposed_by` is needed. The guard on `decided_by` stays with the agent write path.

## Risks and costs

- **The "never modifies your notes" claim.** The README says the plugin never modifies notes. Property editing and typed note creation already do, and drawing edges would add more. Change the wording before shipping, so users learn about writes from the docs, not from a diff.
- **Where the edge line goes.** Mostly solved already (checked Dec 19, 2026). `edgeInsertion` in `packages/core/src/latmd/write.ts` places a line in a section's own lines below its leading paragraph, in any host, and `planLink` in `packages/cli/src/write.mts` uses it for `tg link`, skipping edges the section already has. What is left: move the pure part of `planLink` into core so the plugin can use it, and decide where the line goes when a node is a whole file (its title section).
- **Mobile.** Drag handles on touch screens need their own gesture. A long-press menu may do for a first version.
- **Size.** About one to two weeks: one to two days to move `planLink` into core, which the Excalidraw idea needs too, and the rest for gestures, the edge-type menu, the diff before writing and the checks. Most of the risk is now in the gestures and the menu, not in placing the line.

## Next step

Open a GitHub discussion describing the two gestures, with a short screen recording of a mock-up, and ask the ontology modellers whether they want it. If someone asks for it, write it up as the OpenSpec change `add-graph-view-authoring`. Build either this or step 3 of the Excalidraw idea (`docs/research/excalidraw.md`), whichever the modellers ask for, not both; both start from `planLink` in core.

## Sources

- [Typed Graph](https://community.obsidian.md/plugins/typed-graph)
- [Canvas Mind Map](https://community.obsidian.md/plugins/canvas-mind-map), [Canvas Mind Tree](https://community.obsidian.md/plugins/canvas-mind-tree), [Cammvas](https://community.obsidian.md/plugins/cammvas), [Lovely Mindmap](https://community.obsidian.md/plugins/lovely-mindmap), [Canvas Quick Mindmap](https://community.obsidian.md/plugins/canvas-quick-mindmap), [Mind Map Canvas](https://community.obsidian.md/plugins/mindmap-canvas)
- [Semantic Canvas](https://community.obsidian.md/plugins/semantic-canvas), [Enhanced Canvas](https://community.obsidian.md/plugins/enhanced-canvas), [Advanced Canvas](https://github.com/Developer-Mike/obsidian-advanced-canvas)
- [ExcaliBrain](https://community.obsidian.md/plugins/excalibrain), [NosyGraph](https://community.obsidian.md/plugins/nosygraph), [Graph Link Types](https://community.obsidian.md/plugins/graph-link-types)
