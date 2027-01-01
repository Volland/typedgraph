---
description: "Explore the graph and set colors and shapes."
icon: chart-network
---
# Graph view and styling

*Explore the whole graph or the neighborhood of one note, and choose how types and edges look.*

## Graph view {#graph-view}

- Empty query: follows the active note's neighborhood.
- Enter a query and press Run or ⌘/Ctrl+Enter.
- `$activeFile` is the path of the last active Markdown note, so `MATCH p = (n {path: $activeFile})-[:knows*1..2]->(y) RETURN p` follows you as you switch notes. It is `null` until a note has been active.
- Right-click or long-press a node to expand it; double-click or ⌘/Ctrl-click to open its note.
- Select a node or edge to see its properties and where each style came from.
- When `.tg/config.json` declares `roles`, the controls offer each as a filter that leaves only the notes it sees. The view keeps naming the chosen role and how many nodes it hides. See [Roles in the Graph view](roles.html#roles-graph-view).

### Node names {#node-names}

A node is named after its note's file name. Frontmatter `title: Billing spec` replaces the file name, in the graph and in queries. Frontmatter `subtitle: billing` keeps the title and adds to it in the graph only, so `specs/billing/spec.md` shows as *spec — billing* instead of one of many *spec* nodes. OpenSpec accepts frontmatter in `spec.md` and `design.md`. A type's `visualization.label` property still wins over both.

This is a separate view. Obsidian's core Graph view is left untouched, because it has no plugin API and patching it breaks on Obsidian updates. It still draws one plain line per linked pair of notes, with no edge types, signs or properties.

### Color types in the core Graph view {#core-graph-colors}

You can still color nodes by type in the core Graph view, without any plugin code. Open the core Graph view, expand *Groups*, choose *New group*, and enter a property search such as `[type:Person]`, then pick a color. Add one group per type. The first matching group wins, so order groups from most to least specific.

## Styling {#styling}

Every attribute resolves on its own; the most specific source wins:

1. Block header (`node.Person: color=red`)
2. Schema note `visualization`
3. Settings → Type styles / Edge styles
4. Defaults: a stable color per type; negative edges dashed red with a tee arrow

Node attributes: `color`, `shape` (ellipse, rectangle, round-rectangle, diamond, hexagon, triangle, star, tag, barrel), `icon` (Lucide name), `label` (property shown instead of the title). Edge attributes: `color`, `line` (solid, dashed, dotted).
