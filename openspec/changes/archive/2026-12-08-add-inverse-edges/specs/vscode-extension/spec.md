## ADDED Requirements

### Requirement: Backlinks named from the note's side
The backlinks view SHALL group an incoming edge under the name it has at the open note (see [[openspec:schema-notes#Edges read from either end]]): its inverse name, or its type when it has none.

#### Scenario: Incoming edge under its inverse name
- **WHEN** Ada's note writes `worksAt:: [[Acme]]`, `worksAt` declares `inverseEdge: hasEmployee`, and Acme's note is open
- **THEN** Ada is listed under `hasEmployee`

### Requirement: Write missing inverse edges
The extension SHALL offer the commands "TypeGraph: Write missing inverse edges in the vault" and "TypeGraph: Write missing inverse edges of the current note" and the settings `typegraph.inverseEdges.onSave`, `placement`, `heading`, `propertyWinner` and `deletionWinner`, with the names, behaviour and defaults of the Obsidian plugin's (see [[openspec:schema-notes#Maintain inverse edges]]). With `onSave`, saving a note SHALL run the sync for that note after saves pause, and the extension's own saves SHALL NOT start another sync. A note with unsaved edits SHALL be changed but not saved. With frontmatter placement the index SHALL read frontmatter links as edges.

#### Scenario: Same commands and settings as Obsidian
- **WHEN** the extension's commands and settings are listed
- **THEN** the two commands carry the Obsidian plugin's names and the five settings default to off, `heading`, `Relations`, `declared` and `keep`

#### Scenario: Missing end written in the workspace
- **WHEN** `People/Ada.md` writes `works_at:: [[Acme]] {role: engineer}`, `works_at` declares `inverseEdge: has_employee`, and the sync runs for Ada's note
- **THEN** `Companies/Acme.md` gets `- has_employee:: [[Ada]] {role: engineer}` under `## Relations`
