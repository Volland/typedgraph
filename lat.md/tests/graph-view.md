---
type: Scenario
lat:
  require-code-mention: true
---
# Graph View Tests

Test specifications for the full-pane Graph view described in [[visualization#Surfaces]], covering pure view-state logic and the active-note query lifecycle with a stubbed Obsidian shell.

## Neighborhood of active note

The default content is the active note plus its incident edges in both directions and its direct neighbors; an unknown note yields an empty graph.

## Active file query parameter

A query anchored to `$activeFile` draws A to B to C without unrelated D to E, follows a switch to B, and keeps B when focus leaves Markdown.

## Active file before a note is opened

Before any note is active, `$activeFile` is bound to null and a path query returns an empty graph instead of a missing-parameter error.

## Run query hotkey

The view binds Mod+Enter in its own keymap scope, child of the app scope, so the key runs the query in the input even where a global hotkey uses it.

## Expansion keeps existing elements

Expanding a node merges its neighborhood into the current elements without discarding anything already shown.

## Edge selection details

A selected edge shows its type, sign, ID, source heading and user properties, with negative edges marked.

## Node selection details

A selected node shows its title, labels, stub flag and properties.

## Subtitle after the title

A note with frontmatter `subtitle` is drawn and headed as `<title> — <subtitle>`, an edge names it the same way, and a blank subtitle leaves the title alone.

## Same element same style

A node produces identical element data, classes and style rules whether it comes from an inline block result or from the Graph view.

## Stubs visible in neighborhood

Stub neighbors appear in the view with no note path, so unresolved links stay visible but cannot be opened.

## Business and technical rows

With a known schema, a node's labels, stub flag, path, style rows and undeclared properties are technical and the declared ones are note properties; an edge's sign and id are technical, and without a schema every property is a note property.

## Links in values

A property value splits into text and link parts: one line per list item, aliases and subpaths kept, markdown links resolved against the note, and empty or non-note links left as text.

## Role picker

Roles of `.tg/config.json` in the Graph view's controls, described in [[visualization#Graph view filters#Roles in the Graph view]]. The view, its controls and the engine are real; only the drawing surface is a stub.

### Choose a role

Choosing a role leaves the nodes it sees and the edges between them, names the role with the number of hidden nodes, and "Everything" brings them back.

### Followed note outside the role

The followed note stays when the role hides it, and the role line says so; following a note the role sees drops the remark.

### Role for sections

A role that selects only requirements shows 0 in a vault, and without declared roles the section is hidden.

### Role stays visible

With the controls closed the view still names the role, and after a query error, when no graph or controls are drawn, its link turns the role off.

### One evaluation after an edit

No role is evaluated until the controls open or one is chosen, each runs once per graph version, and an edit evaluates only the chosen one again.

### Count agrees with a query

In the example vault, a role over `Person` and `Company` counts as many notes as `MATCH (n) WHERE n:Person OR n:Company RETURN count(n)`.

## Role with other filters

A role applies before the Node types filters, to expansion too, and not to tables.

### Types under a role

Node types lists only types the role sees, and Clear filters leaves the role chosen.

### Expand under a role

Expanding a node with one visible and one hidden neighbor adds only the visible one.

### Table under a role

A count over all notes stays as it is, with the notice that the role does not apply to it.

## Unusable roles

Roles that are broken, fail, are too slow or are gone never show everything.

### Broken role listed

A role with an unknown key and one whose query returns no nodes are listed as unavailable with the reason, and others can be chosen.

### Chosen role removed

Removing the chosen role from the config leaves only the followed note and the reason; declaring it again brings its view back.

### Slow role

A role whose queries pass one second on a fake clock is unavailable as too slow, others still get their count, and it is tried again only after an edit.

### Role edited without settings sync

A role added to the config while the view and its controls are open is offered with its count.
