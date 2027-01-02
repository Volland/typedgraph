---
type: Decision
openspec: [graph-query-block, graph-ui, graph-view, visualization-config]
---
# Visualization

Graph rendering is done by the plugin itself with Cytoscape.js, because the core graph view cannot show edge labels, signs or typed shapes.

## Surfaces

Two surfaces share one renderer and one config: inline `graph-query` blocks and a full-pane Graph view leaf.

Both use [[packages/graph-ui/src/graph-renderer.ts#GraphRenderer]]. Inline blocks are driven by [[packages/plugin/src/query/query-block.ts#QueryBlock]], which re-runs only while visible and reuses its renderer across refreshes to avoid flicker; [[packages/plugin/src/query/plan.ts#planRender]] picks graph or table and falls back to a table above the element cap. Only the leaf, [[packages/plugin/src/view/graph-view.ts#GraphView]], supports click-to-expand of neighbors; with an empty query it follows the active note's [[packages/graph-ui/src/view-state.ts#neighborhood]] and keeps expanded nodes across live refreshes. Patching or replacing the core graph view is explicitly out of scope; see [[visualization#Core graph view]].

A block's `ontology:` option and the leaf's Ontology selector draw the schema graph alone or joined with the vault ([[schema-graph#Hosts]]); `neighborhood` takes such a view too, which has no edge notes to fall back to. Opening a schema node there opens the schema note that declares it ([[schema-graph#Opening a node]]).

The leaf opens from the command palette or a ribbon button. The button and the leaf's tab use a custom "TG" icon registered in [[packages/plugin/src/icon.ts#registerTgIcon]], so they don't look like the core Graph view's icon.

## Query hotkey in the view scope

The Graph view runs its query on Mod+Enter through a hotkey in its own keymap scope, not a keydown listener on the query input.

Obsidian's keymap handles a key before the focused element's listeners, so a global hotkey bound to Mod+Enter swallowed the key and the query never ran. [[packages/plugin/src/view/graph-view.ts#GraphView]] sets `scope` to a child of the app scope in its constructor; Obsidian pushes that scope while the view is focused and checks it before the global hotkeys. This is the leaf from [[visualization#Surfaces]]. The hotkey runs the query on whichever graph the Ontology selector names.

## Active note in queries

The Graph view binds `$activeFile` to the last active Markdown note's vault-relative path, so a query can follow that note beyond its immediate neighbors.

For example, `MATCH p = (n {path: $activeFile})-[:KNOWS*1..2]->(y) RETURN p` draws outgoing `KNOWS` paths up to two hops from the active note. Opening another Markdown note reruns the query with its path; moving focus away from Markdown keeps the last path. Before any note is active, the parameter is `null`. This binding belongs to the full-pane Graph view.

The view passes the tracked path through the engine's parameter map rather than inserting it into query text, so paths remain data. Every entered query reruns on Markdown note changes, avoiding query-text inspection just to suppress refreshes.

- motivated_by:: [[visualization#Surfaces]]

## Shared renderer

The renderer, styler, style sheet and view-state live in the host-independent `graph-ui` package so the Obsidian plugin and the VS Code extension draw identical graphs.

Hosts supply a theme function instead of the renderer reading host variables: the plugin reads Obsidian CSS variables in [[packages/plugin/src/render/theme.ts#themeFrom]], the extension's webview reads `--vscode-*` variables. The renderer re-reads the theme on every restyle so theme switches apply. A test keeps the package free of `obsidian` and `vscode` imports; see [[tests/graph-ui]]. The VS Code webview is a third surface for the same renderer, described in [[vscode#Graph webview]].

The renderer starts Cytoscape with the `null` layout, so the empty bootstrap graph is never laid out against a container that may not be sized yet, and [[packages/plugin/src/query/query-block.ts#QueryBlock]] defers its first render by one animation frame (cancelled on unload) so the container is attached and sized when Cytoscape measures it. Without both, a `view: graph` block crashed on every render with a zero-width container (issue #3). This holds for a block with an `ontology:` option as for any other.

## Node captions

A node is drawn with its title, followed by ` — ` and the note's frontmatter `subtitle` when it has one, so many `spec.md` or `design.md` notes stay apart in one graph.

The title is the frontmatter `title`, the document title or the file name, in that order (see [[graph-model#Node types]]): `title` replaces the file name everywhere, including queries, while `subtitle` only adds to what the graph shows. [[packages/graph-ui/src/elements.ts#nodeCaption]] builds the text for node labels, the details panel heading and edge endpoint names, so every host shows the same caption. A type's `label` property in its schema style still wins over it. OpenSpec accepts frontmatter in `spec.md` and `design.md`, so a capability or change can carry its own subtitle.

## Code nodes

Derived `CodeFile` and `CodeSymbol` nodes from the code layer share the renderer: distinct built-in shapes and colors, a Code dropdown in the Graph view and a `code: hide` block option; see [[cli#Code layer]].

The Graph view dropdown writes the plugin's `codeMode` setting, so the layer is global rather than per block; `code: hide` only filters what one block draws.

## Core graph view

Obsidian's core Graph view is never patched; type coloring there is documented as a zero-code recipe using core color groups such as `[type:Person]`.

The core view has no plugin API. Decorating it means reaching into its private renderer, as Graph Link Types and Extended Graph do. That code breaks on Obsidian updates and needs the `any` casts the directory review flags. It would also only label edges the core view already draws: one line per note pair, so parallel edges collapse into one, and there are no edge properties, stubs, schema styles or queries. Users get the full model in [[visualization#Surfaces]] and color their types in the core view with groups. A later optional, off-by-default "decorate core graph" setting may add edge labels and negative-edge colors, but only if users ask for it. It would check that the internals exist and do nothing when they don't.

## Styling

Node and edge styles are generated as Cytoscape style sheets from type definitions: color, shape, icon, label and sign rendering.

Precedence, highest first, per attribute: `graph-query` block header (`node.<Type>:` / `edge.<type>:` lines), schema notes (a type's `visualization` block, with `edges` for edge types, and an `edgeTypes` entry's own `visualization`, which wins per attribute), plugin settings, built-in default. All schema notes form one level, so a multi-label node takes each attribute from its first label that supplies it. Settings rank below schema notes because they are device-local and do not sync. Resolved by [[packages/core/src/style/style.ts#resolveNodeStyle]] and [[packages/core/src/style/style.ts#resolveEdgeStyle]]; invalid values are dropped with a diagnostic naming source and attribute and fall through.

Node attributes are color, shape ([[packages/core/src/style/style.ts#NODE_SHAPES]]: Cytoscape shapes that the PDF export can also draw, including `tag` and `barrel`, which the bundled ontologies use), icon (Lucide, drawn as a white SVG background) and label property; edge attributes are color and line. Negative edges default to dashed red and always get a tee arrow and a minus prefix; stubs are faded and dashed. [[packages/graph-ui/src/styler.ts#makeStyler]] turns resolved styles into element data for a data-driven sheet from [[packages/graph-ui/src/styles.ts#buildStylesheet]], so a style change or an unchanged query result restyles in place without moving nodes. The Graph view details panel shows each attribute's origin. Theme colors are read from Obsidian CSS variables. Vaults beyond roughly 5-10k nodes are handled by scoping queries, not by swapping renderer.

## Details panel

The Graph view's details panel lists the selection's properties, with note properties first and graph bookkeeping hidden behind a toggle, links drawn as links, and a width the user sets.

[[packages/graph-ui/src/view-state.ts#nodeDetails]] and [[packages/graph-ui/src/view-state.ts#edgeDetails]] classify each row: a node's `labels`, `stub` and `path`, an edge's `sign`, `id`, declaring `note` and `heading`, every `style.*` row and any property the schema does not declare are technical; `type` and `types` always count as note properties, and with no schema every property is one. [[packages/graph-ui/src/view-state.ts#valueLines]] splits a value into text and link parts, one line per list item. The leaf in [[packages/plugin/src/view/graph-view.ts#GraphView]] adds a Technical toggle (off by default), a Links toggle (on by default) that falls back to the old plain text, links that open the note, and a drag handle between the graph and the panel. Width and toggles are device-local state in `app.saveLocalStorage`, not plugin settings, so changing them does not rebuild the index. Both take the vault graph or a view joined with the schema graph ([[schema-graph#A view, not nodes in the data graph]]). The open-note button of a schema node opens its declaring note, and a built-in or undeclared name has no button.

## Graph view filters

The Graph view's controls have a Node types section to hide types and to keep only nodes with chosen property values, so a crowded view can be cut down to what matters.

[[packages/graph-ui/src/view-filters.ts#ViewFilters]] holds the filters and [[packages/graph-ui/src/view-filters.ts#applyFilters]] draws them: the view removes the nodes they hide, and the edges that lose an end, before the renderer sees the elements, so hidden nodes no longer push the layout around. A node's types are its labels (`(no type)` for stubs); it is hidden when any of them is hidden or fails a value filter.

Value filters belong to a type. For one type, the checked values of a property are alternatives and every filtered property has to pass, so `status` in (To Do, Done) and `team` in (y) means both. A list value passes when any item is checked and an empty or missing value is the choice `(empty)`. The values on offer are those of the type's nodes in the view before value filters, with counts, so a filter can always be widened again; [[packages/graph-ui/src/view-filters.ts#propertyValues]] leaves out properties with only empty values or more than 60 distinct ones.

The panel section is [[packages/plugin/src/view/graph-filters.ts#renderNodeTypes]]: a checkbox per type, and a filter button that opens the type's properties and values. A property row in the details pane has the same filter as a menu ([[packages/plugin/src/view/graph-filters.ts#showValueMenu]]), so one can filter from the node being looked at. Filters last while the view is open and across followed notes; Clear filters resets them.

### Roles in the Graph view

When `.tg/config.json` declares [[cli#Roles]], the controls offer them as named filters: choosing one leaves only the notes it sees, and "Everything" turns it off.

- changed_by:: [[roadmap#Roadmap#Roles for agents]] {date: 2026-12-26}

[[packages/plugin/src/view/graph-roles.ts#ViewRoles]] evaluates a role on the whole vault graph with the CLI's [[packages/core/src/roles/visibility.ts#roleVisibility]], because a query may pass through notes that are not drawn, and keeps the result until the graph, the schemas or the config change. It applies before the filters above, so the types and values they offer are those of the nodes the role sees. The followed note always stays. A line above the graph names the role and how many nodes of the view it hides, also with the controls closed, and has the link back to everything.

Opening the controls evaluates the roles one at a time, yielding between them; after an edit only the chosen one is evaluated again. A role has one second for all its queries. The choice is not saved: a role left on from last week would look like missing notes. This is a view for people and not what an agent sees, since an agent's graph holds sections and requirements where the vault's holds whole notes; `tg role show` checks an agent's view. See [[tests/graph-view#Role picker]].

#### An unusable role shows nothing

A role that is broken, too slow or gone from the config leaves only the followed note, with the reason. It never falls back to everything, which would look like the role sees it all.

- motivated_by:: [[cli#Roles#A broken role is dropped whole]] {weight: primary, since: "0.43"}

#### Tables are shown whole

A query whose result is a table keeps every row under a role, with a notice that the role does not apply. Its rows can hold counts that no longer name a note, so removing some would give wrong numbers without saying so.

<option id="limited-graph-query" outcome="rejected">

Running the query on a graph limited to the role, as `tg mcp --role` does. A query a person writes would silently give a different answer.

</option>

## Remove and collapse

The Graph view's node menu can take nodes out of the view, so exploring does not leave a graph that only grows.

"Collapse neighbors" removes the neighbors of a node that touch nothing else in the view; "Remove from view" removes the node and those same hangers-on ([[packages/graph-ui/src/view-filters.ts#collapseTargets]], [[packages/graph-ui/src/view-filters.ts#removalTargets]]). The view keeps them in a removed set that is applied on every refresh, so a vault change does not bring them back. The set empties when the followed note or the query changes, expanding a node restores its neighbors, and Restore removed in the Node types section brings all back. Only the Graph view has the set; inline blocks run a fixed query and have neither action.

## Editable details

The Graph view's details pane draws each property as a compact form field; the pen icon in its header turns editing on, and an enum in the type's schema becomes a dropdown with a chevron.

[[packages/graph-ui/src/property-edit.ts#fieldSpec]] picks the input: the schema first (a `values` list gives a dropdown, or a multi-choice one for a list property; the kind gives number, date, boolean or list), then the type of the current value. [[packages/graph-ui/src/property-edit.ts#coerceInput]] turns the entry into the value to store and names an invalid one. [[packages/plugin/src/view/property-form.ts#renderField]] draws the fields: read mode shows the same fields as read-only inputs, so text can be selected and scrolled, and `type` is never editable. [[packages/plugin/src/view/graph-view.ts#GraphView]] writes with `processFrontMatter`, the call Obsidian's Properties editor uses, so only Markdown notes in the vault are editable. A property of links (a declared edge type, or a `[[link]]` value) shows clickable chips; in edit mode [[packages/graph-ui/src/property-edit.ts#suggestLinks]] offers notes of the allowed target types matching the typed text. Typing `[[` in a text or list field suggests notes the same way and inserts the chosen link at the caret. `aliases`, `tags` and `path` count as note properties; tags draw as Obsidian tags, links to missing notes are dimmed, enum lists are chips with the same suggestion dropdown, text boxes can be dragged taller (remembered until restart) and read-only fields have a dotted outline. `type` is a fixed one-line field with the info icon inside it, which swaps the values below for [[packages/graph-ui/src/schema-info.ts#schemaInfo]] drawn as read-only fields, with edge types read from type rules and `edgeTypes` declarations alike; an inverse name counts as an edge from the declared target type to the declared source type. Editable fields have a border in Obsidian's dimmed missing-link colour, and the pane falls back to the followed note when the selected one is filtered out. The link icon opens the note like a double-click, switching to its tab when it is already open, and Alt-click on a node expands or collapses its neighbors. A schema node from the Ontology selector is never editable, since it is a declaration and not a note; the link icon opens the schema note that holds it ([[schema-graph#Opening a node]]).

## Forces and pinning

Both surfaces lay nodes out with a live force simulation instead of a one-shot layout, and a gear button opens controls for forces, display, edge-type visibility and pinning.

[[packages/graph-ui/src/simulation.ts#Simulation]] is pure (no Cytoscape, no DOM) and [[packages/graph-ui/src/graph-renderer.ts#GraphRenderer]] copies its positions into Cytoscape on every animation frame. The forces are Obsidian's: a pull to the centre, node-node repulsion and link springs with the d3 degree bias. Two more are added: a node lying across an edge is pushed off it (the edge's end nodes take the opposite push), and overlapping node and edge label boxes are pushed apart by a position correction that is not drowned out by the springs and runs once more, at full strength, when the layout stops moving. Label overlap is best effort: a node's label and its own edge labels cannot be separated by moving that node.

Node-node repulsion is a full pairwise pass, while node-edge repulsion buckets the nodes into a grid once per step so an edge only checks the cells its box covers; with a full scan a 2000-node graph, the size of the VS Code whole-project graph, took over 4 seconds to settle and 70 ms per frame after a drag, and with the grid about 2.5 seconds and 27 ms. An edge whose box spans more cells than there are nodes falls back to the scan. [[packages/graph-ui/src/graph-renderer.ts#GraphRenderer#onDestroy]] lets the controls panel disconnect its resize observer when a block re-renders.

Pinned nodes are held fixed and the rest spread around them. Dragging a node pins it where it is dropped (`pinOnDrag`), shift-click toggles a pin, and pinned nodes get an accent border. [[packages/graph-ui/src/simulation.ts#Simulation#autoPin]] pins a list of ids: the first at the origin, which is the canvas centre, the others on a ring; it does nothing for an unchanged list, so unpinning sticks. A block pins the note that holds it by default and the Graph view pins the note it follows. A mostly new graph is settled at once and fitted around the origin; otherwise existing nodes keep their place and new ones ease in next to a neighbour. The view follows the layout until the user pans or zooms.

The panel is [[packages/plugin/src/view/graph-controls.ts#attachGraphControls]]: Display (arrows, edge labels, text fade threshold, node size, link thickness), Edge types (a toggle per type, with counts), Forces (centre, repel, link force, link distance, node-edge repel, label repel, pin on drag) and Pins, plus reset and "Copy as block options". Hiding an edge type is only visual; it does not change the layout. Nodes whose edges are all of hidden types are hidden with them; nodes without edges and pinned nodes (including the centred note) stay. Right-click opens [[packages/plugin/src/view/graph-menu.ts#showGraphMenu]] with the pin actions, open, and (in the Graph view) expand; hosts without a menu, such as the VS Code webview, keep right-click as expand. The Graph view remembers panel values in `app.saveLocalStorage`; a block does not write back to its note.

A block sets its starting values in header lines, parsed by [[packages/graph-ui/src/layout-options.ts#parseForces]] and its siblings:

- `forces: center=0.3, repel=19.7, link=0.68, distance=235, edgeRepel=0.44, labelRepel=0.83, pinOnDrag=true` (ranges: center 0-1, repel 0-20, link 0-1, distance 30-500, edgeRepel 0-1, labelRepel 0-1; 0 turns node-edge or label repulsion off)
- `display: arrows=true, edgeLabels=true, fade=0.12, nodeSize=0.75, linkSize=0.5, hide=requirement|feature` (`hide` lists edge types separated by `|`; a negative edge is named with its minus)
- `pin: self` (default), `none`, or note names resolved like wikilinks; the first goes to the centre
- `controls: show` (default), `open` or `hide`

Any subset may be given; the values above are the defaults.
