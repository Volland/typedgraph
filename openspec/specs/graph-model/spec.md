# graph-model Specification

## Purpose
Defines the in-memory property graph derived from the vault: how notes become labeled nodes, how links become identified edges, and how the graph stays current as notes change.

## Requirements

### Requirement: One note is one node
The system SHALL create exactly one node per markdown note, and SHALL NOT create nodes for headings or blocks.

#### Scenario: Note with headings
- **WHEN** a note has three headings and two edges
- **THEN** the graph contains one node for that note

### Requirement: Stub nodes for unresolved links
The system SHALL create a stub node for each edge target that does not match an existing note, marked as a stub, so no edge is left without a target.

#### Scenario: Link to missing note
- **WHEN** a note has `knows:: [[Nobody]]` and no note named `Nobody` exists
- **THEN** a stub node `Nobody` exists and the edge points to it

#### Scenario: Stub becomes real
- **WHEN** a note named `Nobody` is later created
- **THEN** the stub is replaced by the real node and existing edges keep pointing to it

### Requirement: Node labels from frontmatter
The system SHALL derive a node's labels from its frontmatter `type` value, accepting a string or a list, so a list yields multiple labels. A node without `type` SHALL have no type label.

#### Scenario: Multiple types
- **WHEN** a note has frontmatter `type: [Person, Employee]`
- **THEN** the node has labels `Person` and `Employee`

### Requirement: Invalid frontmatter reported
When a host hands the graph a note with a frontmatter error, because its Markdown frontmatter or its AsciiDoc leading `////` block is not valid YAML or not a mapping, the system SHALL report one `frontmatter-yaml` diagnostic for that note and read it without properties. When the AsciiDoc parser already reported the note's leading block, the host's error SHALL NOT be reported again.

#### Scenario: Markdown frontmatter error
- **WHEN** a Markdown note is handed over with the error `frontmatter is not valid YAML: <reason>`
- **THEN** the graph has exactly one `frontmatter-yaml` diagnostic for it, and none once the note is fixed

#### Scenario: AsciiDoc block error
- **WHEN** an AsciiDoc note's leading block is not YAML and the host also hands over that error
- **THEN** the graph has exactly one `frontmatter-yaml` diagnostic for it, the parser's, which suggests moving the banner

### Requirement: Type aliases resolve to the primary name
The system SHALL give a node typed with a type alias the label of the primary type instead of the alias, and SHALL set its `type` (and `types`) property to the primary names, keeping the written shape (a string stays a string, a list stays a list without repeats). When the schema notes change the aliases, the system SHALL relabel the affected nodes and report them as changed.

#### Scenario: Note typed with an alias
- **WHEN** `Decision` declares `aliases: ADR` and a note has `type: ADR`
- **THEN** the node has the label `Decision`, its `type` property is `Decision`, and `MATCH (d:Decision)` returns it

#### Scenario: Alias and primary name together
- **WHEN** a note has `type: [ADR, Decision]`
- **THEN** the node has the single label `Decision` and its `type` property is `[Decision]`

#### Scenario: Alias added later
- **WHEN** a note has `type: ADR` and a schema note is then changed to declare `ADR` as an alias of `Decision`
- **THEN** the node is relabeled `Decision` and listeners are told the note changed

### Requirement: Node properties
The system SHALL expose a note's frontmatter fields, its file path and its title as node properties.

#### Scenario: Frontmatter property
- **WHEN** a note has frontmatter `age: 31`
- **THEN** the node has property `age` = 31

### Requirement: Derived edge IDs
The system SHALL give each edge the ID `source#type#target#n`, where `n` is its zero-based ordinal among edges sharing the same source, type and target, and SHALL use an explicit `id` property instead when one is present.

#### Scenario: Duplicate edges
- **WHEN** a note has two `knows:: [[Bob]]` lines
- **THEN** their IDs differ only in the ordinal `n`

#### Scenario: Pinned ID
- **WHEN** an edge has `{id: "met-2020"}`
- **THEN** its ID is `met-2020`

### Requirement: Incremental updates
The system SHALL update the graph when a note is created, modified, renamed or deleted, touching only that note's contributions and the affected stubs. A created note SHALL re-resolve only the links whose stubs carry its file name, so building a graph note by note takes time linear in the number of notes and edges.

#### Scenario: Note edited
- **WHEN** a note's edge line is changed
- **THEN** the old edge disappears and the new edge appears without rebuilding the whole graph

#### Scenario: Note deleted
- **WHEN** a note that other notes link to is deleted
- **THEN** edges pointing to it now point to a stub node

#### Scenario: New note re-resolves only its name
- **WHEN** notes link to the missing notes `Alpha` and `Beta`, and `Beta.md` is created
- **THEN** only the notes linking to `Beta` are re-resolved, and their edges now point to `Beta.md`

### Requirement: Plain link edges
The system SHALL, when built with the link-edges option, turn every plain wikilink or markdown link to a note outside edge lines, code and frontmatter into an untyped edge of type `links_to` with sign +1, and SHALL NOT do so when the option is off.

#### Scenario: OKF prose link
- **WHEN** link edges are on and a note says `See the [customers table](/tables/customers.md).`
- **THEN** the graph has a `links_to` edge from the note to `tables/customers.md`

#### Scenario: Option off
- **WHEN** link edges are off
- **THEN** prose links produce no edges, as before

#### Scenario: Images ignored
- **WHEN** a note contains `![diagram](/img/a.png)` or `![[a.png]]`
- **THEN** no edge is produced

### Requirement: Frontmatter title
The system SHALL use a non-empty string frontmatter `title` as the node's `title` property, and the file name otherwise, and SHALL add the entries of a frontmatter `types` list to the node's labels after those from `type`.

#### Scenario: OKF title
- **WHEN** a note has frontmatter `title: GA4 Events Export`
- **THEN** the node's `title` is `GA4 Events Export`

#### Scenario: Types list
- **WHEN** a note has `type: Person` and `types: [Person, Engineer]`
- **THEN** the node has labels `Person` and `Engineer`

### Requirement: Link resolution outside Obsidian
Outside Obsidian (sidecar, CLI, VS Code), the system SHALL resolve a link with Obsidian-compatible rules: an exact vault path first, otherwise a path whose suffix matches, preferring a match in the source note's folder and then the shortest path. A link starting with `./` or `../` SHALL instead be resolved against the source note's folder, with `.` and `..` segments removed, and SHALL match only that exact path; it SHALL resolve to nothing when it climbs above the vault root or ends in a folder.

#### Scenario: Same folder preferred
- **WHEN** `People/Alice.md` links `[[Bob]]` and both `People/Bob.md` and `Archive/Old/Bob.md` exist
- **THEN** the edge targets `People/Bob.md`

#### Scenario: Relative link from the source folder
- **WHEN** `topics/sub/q.md` links `[[../../objectives/P1.i]]` and `objectives/P1.i.md` exists
- **THEN** the edge targets `objectives/P1.i.md`, so schema checks such as `wrong-target-type` apply to it

#### Scenario: Relative link outside the vault
- **WHEN** `topics/sub/q.md` links `[[../../../notes/a]]`, or a relative link ends in `.` or `..`
- **THEN** the link resolves to nothing and the edge targets a stub

### Requirement: Duplicate pinned edge ids
The system SHALL keep the first edge that pins a given id, SHALL leave any later edge with the same id out of the graph, and SHALL report a duplicate edge id diagnostic at that later edge's line.

#### Scenario: Same id pinned twice
- **WHEN** two edge lines both carry `{id: "e1"}`
- **THEN** the graph holds only the first as `e1` and a duplicate edge id diagnostic points at the second line

### Requirement: Edge notes
The system SHALL treat a note whose frontmatter `type` is `edge` (or a list containing `edge`) as an edge note: it SHALL contribute exactly one edge and no node. The edge SHALL go from the note named by frontmatter `from` to the note named by `to`, each written as a wikilink, a markdown link or bare link text, resolved like written links, with stubs for missing notes. Its type SHALL be frontmatter `edgeType`, whose `+` or `-` prefix sets the sign as in inline edges. Its ID SHALL be frontmatter `id` when present and the note's path otherwise. Every other frontmatter field except `type` and `types` SHALL become an edge property. The edge SHALL record the edge note's path as its declaring file. The note body SHALL contribute no edges.

#### Scenario: Edge note becomes an edge
- **WHEN** `Alice knows Bob.md` has frontmatter `type: edge`, `from: "[[Alice]]"`, `to: "[[Bob]]"`, `edgeType: knows`, `since: 2020`
- **THEN** the graph has a `knows` edge from `Alice.md` to `Bob.md` with property `since` = 2020 and ID `Alice knows Bob.md`, and no node `Alice knows Bob.md`

#### Scenario: Negative edge note
- **WHEN** an edge note has `edgeType: -distrusts`
- **THEN** its edge has type `distrusts` and sign -1

#### Scenario: Missing endpoint becomes a stub
- **WHEN** an edge note has `to: "[[Nobody]]"` and no note `Nobody` exists
- **THEN** the edge points to a stub `Nobody`, and creating `Nobody.md` re-points it to the real node

#### Scenario: Incomplete edge note
- **WHEN** an edge note has no `edgeType`
- **THEN** it contributes no edge and no node, and an `edge-note` diagnostic names the missing field

### Requirement: Links to edge notes
The system SHALL NOT create an edge whose endpoint resolves to an edge note, and SHALL report an `edge-note` diagnostic at the line of the link, because edge notes are not nodes. When an edge note changes back into an ordinary note, such links SHALL resolve to it.

#### Scenario: Inline edge to an edge note
- **WHEN** a note has `about:: [[Alice knows Bob]]` and `Alice knows Bob.md` is an edge note
- **THEN** no `about` edge exists and an `edge-note` diagnostic points at that line

### Requirement: Findings at the declaring file
The system SHALL report schema validation findings about an edge, and embed warnings that cite an edge's location, at the edge's declaring file when it differs from the edge's source.

#### Scenario: Edge property validated in the edge note
- **WHEN** a schema requires `since` on `knows` and an edge note declares a `knows` edge without it
- **THEN** the missing-edge-property finding has the edge note's path

### Requirement: Edge options as plugin settings
The Obsidian plugin SHALL offer the plain-link edge option and the frontmatter-link edge option as two independent settings, both off by default, and SHALL re-index the vault when either is changed.

#### Scenario: Plain links on
- **WHEN** "Plain links as links_to edges" is on and a note contains `See [[B]]`
- **THEN** the graph has a `links_to` edge from that note to `B`

#### Scenario: Frontmatter links on
- **WHEN** "Frontmatter links as edges" is on and a note has `requirement: "[[B]]"`
- **THEN** the graph has a `requirement` edge from that note to `B`

#### Scenario: Defaults
- **WHEN** neither setting has been changed
- **THEN** the graph has no `links_to` and no frontmatter edges

### Requirement: Legacy settings match the declarative settings
The Obsidian plugin SHALL show the same settings in its legacy settings tab (`display()`, used before Obsidian 1.13) as in its declarative settings (`getSettingDefinitions()`): the same group headings and setting names in the same order, the same descriptions, and the same type of control for each setting.

#### Scenario: Names and order
- **WHEN** the legacy tab is rendered
- **THEN** its headings and setting names appear in the order the declarative groups and items list them

#### Scenario: Descriptions
- **WHEN** the legacy tab is rendered
- **THEN** every setting has the description its declarative definition gives

#### Scenario: Control types
- **WHEN** the legacy tab is rendered
- **THEN** every setting has the control type of its declarative definition: a toggle, dropdown, text box or text area as declared, a number-only text box for a `number` control, a folder-suggesting search box for a `folder` control, and for a custom-rendered setting the controls its `render` adds

### Requirement: Indexed folders
The Obsidian plugin SHALL offer a list of folders to index (empty means the whole vault), a list of folders to exclude, and an option to also leave out Obsidian's "Excluded files", off by default. A note outside the indexed folders is not a node; a link to it becomes a stub, as for a missing note, and adds no diagnostic. Notes in the schema folder SHALL always be indexed. Changing any of these settings SHALL re-index the vault.

#### Scenario: Excluded folder
- **WHEN** `Scratch` is an excluded folder and `Scratch/Draft.md` exists
- **THEN** the graph has no node `Scratch/Draft.md` and a link `[[Draft]]` from an indexed note ends at a stub

#### Scenario: Include list
- **WHEN** the indexed folders are `Records` only
- **THEN** notes outside `Records` are not nodes, while notes in the schema folder still are

#### Scenario: Obsidian excluded files
- **WHEN** the option is on and Obsidian's "Excluded files" lists `Archive/`
- **THEN** notes under `Archive/` are not indexed

#### Scenario: Setting changed
- **WHEN** a folder is added to the excluded folders
- **THEN** the vault is re-indexed and that folder's notes leave the graph

### Requirement: Responsive indexing
The Obsidian plugin SHALL index notes at startup and on re-index in time slices, yielding to the UI after each slice of about 12 ms of indexing work, and SHALL report progress in the status bar.

#### Scenario: Yields by time
- **WHEN** indexing a slice of notes takes longer than the slice budget
- **THEN** the index yields to the UI before indexing the next note

### Requirement: Deferred diagnostics count
The Obsidian plugin's status bar SHALL show node and edge counts at once after a change, and SHALL recount diagnostics only once changes have paused for a short delay, not after every change.

#### Scenario: Burst of changes
- **WHEN** several notes change in quick succession
- **THEN** whole-vault diagnostics are computed once, after the last change settles

### Requirement: Canonical edge view
Given a schema set, the system SHALL provide a read-only canonical view of the graph. In the view, every edge written with an inverse name becomes the declared edge type with its source and target swapped. The two written ends of one edge are merged into one edge: the declared direction and the inverse name, or the two directions of a symmetric edge type, with equal sign, paired in written order. A merged edge SHALL keep the id and properties of the declared direction, filled up from the other end, and SHALL record what was written. The graph built from markdown SHALL stay as written. Without inverse declarations the view SHALL hold exactly the graph's edges.

#### Scenario: Inverse name turned around
- **WHEN** Acme writes `hasEmployee:: [[Ada]]` and `worksAt` declares `inverseEdge: hasEmployee`
- **THEN** the view holds one `worksAt` edge from Ada to Acme, and the graph still holds `hasEmployee` from Acme to Ada

#### Scenario: Both ends merged
- **WHEN** Ada writes `worksAt:: [[Acme]]` and Acme writes `hasEmployee:: [[Ada]]`
- **THEN** the view holds one edge

#### Scenario: Symmetric ends merged
- **WHEN** Ada writes `friendsWith:: [[Bob]]`, Bob writes `friendsWith:: [[Ada]]`, and `friendsWith` is symmetric
- **THEN** the view holds one edge
