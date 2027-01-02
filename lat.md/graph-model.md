---
type: Concept
openspec: [graph-model, schema-notes, typed-note-creation]
---
# Graph Model

The in-memory property graph built from the vault: notes become labeled nodes, parsed lines become typed edges with properties.

## Nodes

One note is one node; headings and blocks are not nodes in v1. The `tg` graph goes further: sections are nodes, and so are document elements with an id or a declared type ([[elements#Element nodes]]).

Links to notes that do not exist become stub nodes, keyed by link text, so the graph has no dangling edges. Stubs are reference-counted and vanish with their last edge. Implemented by [[packages/core/src/graph/graph.ts#Graph]], which stores parsed edges per file so re-resolution after add, delete or rename needs no re-parse. A note is a Markdown file or an `.adoc` file ([[asciidoc]]); an AsciiDoc note keeps its extension in its id and takes its title from `= Title`.

## Node types

A node's labels come from frontmatter `type: Person` or `type: [Person, Employee]`, which maps to multiple openCypher labels.

Configurable fallbacks map folder or tag to type when frontmatter is absent.

A non-empty frontmatter `title` becomes the node's `title` property; otherwise it is the file name.

A `types` list adds labels after those from `type`, deduplicated; the [[okf]] export writes it because OKF's `type` is a single string.

The supertypes of those types follow them as labels too ([[graph-model#Type inheritance]]), so a `Person` note also has the label `LegalEntity` when the ontology says `Person` is a `LegalEntity`.

A note whose frontmatter is not a valid YAML mapping has no properties and so no labels. The host says why in `frontmatterError` ([[packages/node-vault/src/index.ts#parseNote]] for Node hosts), and [[packages/core/src/graph/graph.ts#Graph#upsertNote]] reports it as `frontmatter-yaml` through [[packages/core/src/graph/graph.ts#frontmatterYaml]]. An AsciiDoc note's leading block is reported by its parser instead ([[asciidoc]]), so each error appears once.

A type alias in `type` or `types` becomes the primary type's label, and the `type` and `types` properties show the primary names too; see [[graph-model#Schema notes#Type aliases]].

## Schema notes

A schema note such as `Types/Person.md` declares a type's properties, defaults, allowed edge types and visualization, in the spirit of typed templates.

Schema notes are optional; the graph works without them. Creating a note from a type applies its template.

A note directly in the schema folder (setting, default `Types/`) declares types in its frontmatter. `schema:` declares the type named by the note title, with the body as its template; `schemas:` declares any number of types by name, so one note can describe a whole subsystem; `edgeTypes:` declares edge types; `prefixes:` adds CURIE prefixes. All may appear together. From TGS 0.4 every declaration may carry a `description`, and a type may declare the `elements` and `sections` its documents hold ([[elements]]). The format is published as the open [[rdf#Typed Graph Schema]] specification.

A type has `properties` (map, kind shorthand or list; kinds text, number, boolean, date, datetime, link, list; `default`, `required`, `many`, `values`, `uri`), `edges` (absent means unrestricted; a list of types, or a map to target types or `{target, many, required}`), `template` (a link to a template note), `uri`, `visualization` (alias `style`, consumed by visualization config) and, from TGS 0.7, `is` and `abstract` ([[graph-model#Type inheritance]]). An edge type has `from`, `to`, `properties`, `uri` and `visualization`. Read by [[packages/core/src/schema/schema.ts#readSchemaNote]] and collected by [[packages/core/src/schema/schema.ts#schemasFromGraph]], where the first declaration by path wins and duplicates are reported.

A type, edge type or property may have any name, since a query writes a name that is not a plain name (a letter or `_`, then letters, digits or `_`) in backticks ([[query-engine#Supported subset]]). [[packages/core/src/schema/schema.ts#readSchemaNote]] still reports such a type name, under `schemas` or as a `schema:` note's title, as an `invalid-name` warning with its backtick form ([[packages/core/src/schema/schema.ts#isPlainName]]); a name that is empty or padded with whitespace is reported because no note can have it, as labels are trimmed ([[packages/core/src/schema/schema.ts#isTypeName]]). Property names are not reported, nor is a reserved name (`tgs:` and a plain name), which TGS keeps for its own vocabulary such as [[schema-graph]]. Edge type names follow the edge line rule in [[graph-model#Inverse edges]].

Validation is advisory and never removes anything from the graph ([[packages/core/src/schema/schema.ts#validateSchemas]]): types written as an abstract type, required and enum properties, lists in single-valued properties, allowed, required and single edges, edge endpoint types (stubs and untyped notes are skipped) and edge properties. Multi-label notes merge schemas in label order: first property declaration wins, allowed edge rules are unioned. Identifiers are IRIs or CURIEs, with built-in prefixes and a base IRI (`urn:tgs:`) for the rest.

A type's `id` key (TGS 0.2) lists the identifiers a new note gets: `uuid`, a time-ordered `uuid7` that sorts as a string, a local `timestamp` (`YYYYMMDDHHmm`) or a branching `luhmann` id (`1`, `1a`, `1a1`, `2`), each stored in its own property, optionally also as a file name prefix, and automatic except Luhmann ids, which are placed under a parent note as a child or sibling or taken as the next top-level number ([[packages/core/src/schema/ids.ts#generateId]], [[packages/core/src/schema/newnote.ts#planNewNote]]).

A type's `aliases` (TGS 0.8 draft) are other names notes may use for it, described in [[graph-model#Schema notes#Type aliases]].

Templates come from the note a type's `template` links to, else the body of a `schema:` note, else one generated from the schema ([[packages/core/src/schema/schema.ts#chooseTemplate]], [[packages/core/src/schema/schema.ts#renderNoteFromType]]); generated edge lines are empty `- type::` placeholders that create no edges. Template text may use `{{title}}`, `{{date}}`, `{{time}}`, `{{id}}`, `{{<id property>}}` and, under a parent, `{{parent}}`, `{{parent-id}}` and `{{parent-link}}`; a line that names the parent disappears when there is none, and other braces such as edge embeds are untouched. The Obsidian plugin offers all of this through a type menu (ribbon, folder context menu and command), and Luhmann child, sibling and top-level commands; VS Code has the same creation commands ([[vscode#Creating notes]]). Schemas are exchanged with RDF tools through [[shacl]].

### Schema folder from tg config

With "Sync settings with .tg/config.json" on, the plugin's schema folder and `schemaFolder` in the vault's `.tg/config.json` stay the same, so the plugin and the `tg` CLI read one folder.

[[packages/plugin/src/tg-config.ts#TgConfigSync]] pulls the file's folder when settings load and when the file changes, and pushes the setting into the file once saving pauses, keeping its other keys and leaving a file that is not a JSON object alone; it parses and writes the file with the shared config module ([[architecture#Shared project config]]). Obsidian does not index dot folders, so [[packages/plugin/src/tg-config.ts#TgConfigWatch]] gets the file with `Vault.getFileByPath` and, while the plugin runs, holds it as a user of the `TExternalFile` (`addUser`, released with `removeUser`; typed in `packages/plugin/src/obsidian-external.d.ts`). Obsidian then monitors it for external changes and reports them as vault `modify` events, on which the plugin pulls. A missing file is picked up after the plugin's next write creates it. The `modify` event for the plugin's own write pulls the folder it just wrote, which changes nothing. [[packages/plugin/src/tg-config.ts#syncOnLoad]] turns sync on for a new configuration (no saved plugin data) when the vault has the file; a saved configuration without the setting keeps it off. Turning it on adopts the folder and the other synced settings the file names, and writes the rest into it ([[graph-model#Schema notes#Schema folder from tg config#Synced settings]]). The toggle sits after "Schema folder" in both settings UIs. Values are checked like the CLI's ([[cli#Code ontology#Schema folder]]). See [[tests/schema-notes#Schema folder from tg config]].

The file is watched whether or not sync is on, because [[packages/plugin/src/tg-config.ts#TgConfigRoles]] reads its `roles` for the Graph view ([[visualization#Graph view filters#Roles in the Graph view]]). It never writes them. Settings are still pulled only while sync is on.

#### Synced settings

The same sync covers the `parser` and `sync` options the CLI reads from the file, so the plugin and `tg` read notes and write inverse edges alike ([[cli#Parser options from the config]], [[cli#Sync options from the config]]).

"Frontmatter links as edges" is `parser.frontmatterEdges`, and the inverse edge placement, heading, property source of truth and deletions are `placement`, `heading`, `propertyWinner` and `deletionWinner` in `sync.inverseEdges`. Writing inverse edges on save stays a setting of each vault.

[[packages/plugin/src/tg-config.ts#SYNCED_KEYS]] maps each synced setting to how the config reads, normalizes and writes it. A pull adopts every value the file names that differs from the setting, in one change; the plugin re-indexes the vault when a parser option changed, and a scoped vault when the folder did. A push writes each setting that differs from the file, except one the file does not name that has its default value, so turning sync on does not fill a file with defaults; `schemaFolder` has no such default and is always written. Inverse edge options change only what the next sync writes, so adopting them needs no re-index. See [[tests/schema-notes#Schema folder from tg config#Parser options synced]] and [[tests/schema-notes#Schema folder from tg config#Inverse edge options synced]].

### Type aliases

Other names for a type, `aliases: ADR` or `aliases: [ADR, Choice]`: whichever of them a note uses, the graph labels and validates it under the primary name.

[[packages/core/src/schema/schema.ts#readSchemaNote]] reads the list, dropping repeats and the type's own name. An alias is not reported as `invalid-name` whatever its name, because queries only see the primary name. [[packages/core/src/schema/schema.ts#schemaSetFromNotes]] puts type names and aliases in one namespace in which declared type names win ([[architecture#Declared type names win over aliases]]): an alias that names a declared type is dropped, of two equal aliases the first by note path (then by order in the note) is kept, and each dropped alias is a `duplicate-declaration` naming both notes. The result is `SchemaSet.aliases`, alias to primary name. An alias written where a declaration names a type (`is`, edge targets, edge type `from` and `to`, element `type`) is replaced by the primary name before inheritance resolves and reported as `type-alias`, because declarations are read by tools and people who should see one name.

The graph applies the map itself ([[packages/core/src/graph/graph.ts#Graph#setTypeAliases]]): labels and the `type` and `types` properties name the primary type, keeping a string a string and a list a list. The graph keeps what was written, so a later change of the aliases relabels exactly the affected nodes and reports them as changed. Aliases resolve before supertypes are added, so `Graph.writtenLabels` gives primary names and a note typed `ADR` also carries the supertypes of `Decision`. Hosts that apply the type hierarchy (the Obsidian index, the sidecar, `tg validate`) apply the aliases in the same place; VS Code calls [[packages/core/src/schema/schema.ts#trackTypeAliases]], which re-reads them whenever a note in the schema folder changes; the lattice graph takes them from the project ontology. Schema lookups ([[packages/core/src/schema/schema.ts#mergeSchemas]], `validateSchemas`, document checks, new-note planning) resolve aliases too, so a graph built without them is still validated by the primary type. `tg ontology` lists the aliases, and SHACL keeps them as `tgs:alias` ([[shacl#Export]]).

- defines:: [[packages/core/src/schema/schema.ts#primaryType]] {note: "alias to primary name, the one place the rule lives"}

## Type inheritance

A type may name the types it is a kind of with `is` (TGS 0.7), and inherits their properties, edges, elements, sections and, as a fallback, template, visualization and ids.

- defines:: [[packages/core/src/schema/schema.ts#resolveInheritance]] {note: "effective types, supertypes and inheritance diagnostics"}
- defines:: [[packages/core/src/graph/graph.ts#Graph#setTypeHierarchy]] {note: "labels include supertypes"}

Any declared type can be a supertype ([[architecture#Any type can be a supertype]]). `abstract: true` marks a type that exists only to be inherited from and named in queries, edge rules and edge types: a note written with it is an `abstract-type` error, and pickers do not offer it. A concrete supertype keeps its own notes; a query on it also finds the notes of its subtypes, and `WHERE n.type = 'Person'` (or `Graph.writtenLabels`) keeps only those written as the supertype itself.

`schemaSetFromNotes` resolves the hierarchy. `SchemaSet.schemas` holds each type's effective declaration: its own properties first, then each supertype's in `is` order, with edges, elements and sections merged like a multi-label node's. `SchemaSet.declared` holds the types as written, and `SchemaSet.supertypes` holds each type's supertypes, nearest first. `uri` and `description` are never inherited. An inherited template resolves from the note that declares it (`TypeSchema.templateNote`).

These are errors in [[cli#Commands|tg validate]] and the plugin's list, and the bad supertype is ignored:
- `unknown-base-type` and `inheritance-cycle`, for a supertype that cannot be used.
- `property-conflict`, when the same property name has different kinds.

`Graph.setTypeHierarchy` gives every node the supertypes of its written labels, and relabels nodes when the hierarchy changes. `Graph.writtenLabels` keeps the labels as written. So Cypher, the [[ladybug-mirror]], edge endpoint checks and styles match `LegalEntity` on `Person` and `Company` notes without knowing the hierarchy.

These apply the hierarchy:
- `buildLatGraph`, when it is given the ontology.
- `tg validate`.
- The Obsidian index and the sidecar, whenever a schema note changes.

`validateSchemas` also expands labels from the schema set, so its diagnostics are right on any graph. The choice of inferred labels over query rewriting is [[architecture#Inferred supertype labels]].


## Unknown type names

A type name that no schema declares is reported as the warning `unknown-type` (TGS 0.8), wherever a declaration or a note names it, and is kept as written.

- defines:: [[packages/core/src/schema/schema.ts#checkTypeNames]] {note: "names in from, to, edge rule targets and element types"}
- defines:: [[packages/core/src/schema/schema.ts#validateSchemas]] {note: "a note's written types"}

A name counts as declared when a schema note declares it under `schemas`, abstract or not, or when it is one of the built-in types `Section`, `CodeFile`, `CodeSymbol` and `Element` that tg gives the nodes it makes ([[packages/core/src/schema/schema.ts#BUILTIN_TYPES]], checked by [[packages/core/src/schema/schema.ts#isKnownType]]); `unknown-base-type` covers `is` ([[graph-model#Type inheritance]]). `schemaSetFromNotes` reports the names in an edge type's `from` and `to`, in a type's edge rule targets and in an element's `type`, nested elements included, at the schema note. `validateSchemas` reports each written type of a note once. Nothing is reported while no schema declares a type (the built-in types do not count), so the shared core, which declares only edge types, stays quiet on its own.

The name is not dropped: an endpoint of unknown types still accepts no typed node, and a note keeps the label and the schemas of its declared types ([[architecture#Unknown type names are warnings]]). The code, requirements and team ontologies name `CodeSymbol` and `CodeFile` as endpoints without declaring them ([[cli#Code ontology]]); as built-in types they raise nothing.

## Built-in ontology

`ontologies/builtin/Types/builtin-types.md` writes the built-in types and the edges tg derives between them as an ordinary schema note, for reading, SHACL export and checking hand-typed notes.

- defines:: [[packages/core/src/schema/schema.ts#BUILTIN_TYPES]] {note: "the types the schema note declares, with contains and references"}

It declares `Section`, `CodeFile`, `CodeSymbol` and `Element` with the properties tg sets on them, required where tg always sets them ([[packages/core/src/latmd/graph.ts#buildLatGraph]], [[packages/core/src/code/layer.ts#buildCodeLayer]]), and the derived edge types `contains`, whose ends stay open because spec requirements contain scenarios, and `references`, from any of the four, since a bare `@lat:` annotation is a plain link too. A project does not need it: the four types count as declared anyway ([[graph-model#Unknown type names]]). It is not part of the gallery ([[publishing#Ontology gallery]]): no examples, no download, not in `requires.json`; its own tests are in [[tests/builtin-ontology]].

## Edges

Edges carry a type, optional label, sign, properties, a derived or pinned ID and the heading they were written under.

Syntax is defined in [[edge-syntax]]. An [[edge-syntax#Edge notes|edge note]] contributes an edge and no node; its edge's `file` names the note that declares it, and [[packages/core/src/graph/graph.ts#Graph#declaredEdges]] lists the edges a file wrote.

## Inverse edges

From TGS 0.7 an edge type may name its reverse direction with `inverseEdge`, so each note writes a relation from its own side; an `inverseEdge` equal to the type's own name makes it symmetric.

`inverseEdge` is a name, or a mapping `{name, uri, visualization, description}` that gives the inverse direction its own IRI for export, its own look and its own meaning. Edges written with the inverse name take its `visualization`, with attributes it leaves out taken from the edge type's ([[packages/core/src/style/style.ts#styleSourcesFromSchemas]]). A symmetric type's inverse is the type itself, so extras there are reported and ignored.

`worksAt: {from: Person, to: Company, inverseEdge: hasEmployee}` makes `Acme hasEmployee:: [[Ada]]` another way to write `Ada worksAt:: [[Acme]]`; `friendsWith: {inverseEdge: friendsWith}` makes `A friendsWith B` hold from B too. Edge type names and inverse names must be names an edge line can carry (the keys Dataview accepts for full-line inline fields: a letter, digit or `_`, then letters, digits, `_`, `-`, `/`, whitespace or emoji, not ending in whitespace, as [[packages/core/src/edges/parse.ts#isEdgeTypeName]] checks; see [[edge-syntax#Edge type names]]); any other name but a reserved `tgs:` one is an `invalid-name` warning, and the edge type and its inverse are still read, since edge notes and frontmatter edges can carry such names. The warning says so and gives the name's backtick-escaped Cypher form from [[packages/core/src/cypher/lexer.ts#quoteName]], because a query can name any type, edge type or property in backticks ([[query-engine#Supported subset]]). Only one direction is declared. An edge type that repeats an inverse (ends swapped, same properties) is an `inverse-duplicate` warning and is dropped. An inverse name declared as a different edge type, or claimed by two edge types, is an `inverse-conflict` and is ignored.

The [[packages/core/src/graph/graph.ts#Graph]] keeps edges as written. Schema-aware readers use the canonical view from [[packages/core/src/schema/inverse.ts#canonicalView]], cached per graph version and schema set. In it every inverse-named edge is the declared edge turned around (with `written` recording what was written), and the two written ends of one edge, paired in written order, merge into one edge that lists the other in `merged`. Two ends with different properties, or one asserting what the other denies, are an `inverse-mismatch`. An edge written at one end only is a `missing-inverse` warning ([[packages/core/src/schema/inverse.ts#loneEnds]]), so `tg validate` and the plugin's diagnostics show what `tg sync --write` would add.

[[packages/core/src/schema/schema.ts#validateSchemas]] checks endpoints, edge properties and counts on the canonical edges, and counts a node's edges by the name they have at that node ([[packages/core/src/schema/inverse.ts#edgesFrom]]), so an edge written from the other end satisfies a required edge; whether a note may write a name is still checked as written. Displays name an edge from either end with [[packages/core/src/schema/inverse.ts#nameFrom]].

[[packages/core/src/schema/maintain.ts#planInverseSync]] keeps both ends written in Markdown notes. It adds each missing end to the note at the other end, with the edge's properties, under a heading (default `Relations`, created when missing), at the end of the note, or in frontmatter, where an end with properties becomes a mapping ([[edge-syntax#Frontmatter edges#Edge properties in frontmatter]]) with the target under the edge type's key, or under `_` when a property has that name. It also rewrites the property block of the end that loses a mismatch. A losing frontmatter end is rewritten in place, read with the host's YAML parser, in the shape a missing end would take; an entry that lists several links is reported as a skip. Frontmatter edits keep YAML comments, a key's comments moving with that key. [[packages/core/src/schema/maintain.ts#applyInverseEdits]] finds each frontmatter entry again by its position in the property before rewriting it, so several rewrites of one property all apply in one run. Two independent options each name a source of truth, `declared` (the end written with the declared name) or `last-edited` (the end in the more recently modified note). `propertyWinner` picks whose properties are kept. `deletionWinner` is `keep` by default, which completes every lone end; set to `declared` or `last-edited`, it mirrors deletions, using that source of truth to decide whether a lone end is new or left over from a deleted edge, and a left-over end is removed. No marker is written, so a run on a consistent vault changes nothing. [[packages/core/src/schema/maintain.ts#applyInverseEdits]] applies a plan and skips an edit whose line has changed since planning.

`tg sync` runs it over a vault ([[cli#Inverse edges]]). In Obsidian, [[packages/core/src/schema/sync.ts#syncInverseEdges]] runs it from the commands "Write missing inverse edges in the vault" and "… of the current note". With the "Write inverse edges on save" setting it also runs for saved notes, through [[packages/core/src/schema/sync.ts#OnSaveSync]]. That waits for saves to pause, never reacts to its own writes, and is off during indexing. Placement, heading and the two sources of truth are plugin settings: off, `heading`, `declared` for properties and `keep` for deletions by default. Under `last-edited`, the sync's own writes make the notes it wrote the most recent. The VS Code extension offers the same commands and settings ([[vscode#Inverse edges]]).

## Plain link edges

With the `linkEdges` graph option, every plain wikilink or markdown link to a note in prose becomes an untyped `links_to` edge (sign +1), as OKF consumers read links.

The option is off by default so existing vaults keep their graphs and queries; it is the third argument of [[packages/core/src/graph/graph.ts#Graph]] and is passed to the parser. Lines that already produce typed edges, fenced and inline code, frontmatter and image embeds (`![..](..)`, `![[..]]`) never yield link edges; missing targets become stubs as usual. The sidecar turns it on with `OBSIGRAPH_LINK_EDGES=1`.

In the Obsidian plugin both options are settings, "Plain links as links_to edges" and "Frontmatter links as edges", off by default; changing either re-indexes the vault. See [[tests/edge-settings]].

## Plugin settings tabs

The Obsidian plugin defines its settings once, declaratively in [[packages/plugin/src/settings.ts#ObsigraphSettingTab#getSettingDefinitions]], which Obsidian 1.13+ renders itself.

For older versions [[packages/plugin/src/settings.ts#ObsigraphSettingTab#display]] walks the same definitions: each group heading becomes a heading `Setting`, each definition a `Setting` with its name, description and control, and a custom `render` is called on the new `Setting`. Both tabs save through `setControlValue()`, so a change has the same side effects. Older Obsidian has no number or folder control, so the legacy tab uses a number-only text box, checked against the declared range and `validate`, and a search box that suggests vault folders. A unit test renders both and compares them ([[tests/edge-settings#Legacy tab matches the declarative settings]]).

Descriptions that show code or an example are HTML turned into a `DocumentFragment` by [[packages/plugin/src/utils/html-utils.ts#htmlToFragment]], which parses it with `DOMParser` (never `innerHTML`), with names such as `inverseEdge`, `@lat` and `@tg` in `<code>` and examples in `<pre><code>`. The fragments are made each time the definitions are built, because rendering a fragment moves its nodes out of it.

## Indexed folders

The Obsidian plugin indexes the whole vault unless its settings narrow it: "Indexed folders" (one per line, empty means all), "Excluded folders", and "Follow Obsidian's excluded files", off by default.

A note outside the scope is not a node and its edges are not read. The plugin's link resolver treats it as missing, so links into an excluded folder end at stubs; stubs skip schema checks, so excluding a folder adds no diagnostics. Notes in the schema folder are always indexed, so a broad exclusion never drops the types. The scope is the predicate from [[packages/plugin/src/note-scope.ts#noteScope]]; Obsidian's "Excluded files" are read through [[packages/plugin/src/note-scope.ts#obsidianIgnored]]. Changing a folder setting re-indexes the vault once typing pauses, and re-indexing removes notes that left the scope. Obsidian sends no event when its own exclusions change, so the "Re-index vault" command applies them. The VS Code extension's `typegraph.roots` and `typegraph.ignore` are the same idea ([[vscode]]). See [[tests/vault-indexing]].

## Indexing a large vault

Building the graph takes time linear in notes and links, so a vault of thousands of long notes with plain links as edges indexes in seconds, not minutes.

A stub is indexed by the file name a note needs to satisfy it (last path segment, without fragment or note extension, case-folded). A new note re-resolves only the links to stubs with its name, in [[packages/core/src/graph/graph.ts#Graph]]; see [[architecture#Stub re-resolution by name]]. The plugin reads files a few at a time ahead of indexing and yields to the UI whenever a slice of work passes about 12 ms, at startup and on re-index ([[packages/plugin/src/vault-index.ts#VaultIndex]]). The status bar shows node and edge counts on every change but counts whole-vault diagnostics only once changes settle ([[packages/plugin/src/status-count.ts#statusCount]]). Parsed notes are not cached between sessions; see [[architecture#No parse cache yet]]. Indexing does not build the schema graph: the plugin derives it when a query first asks and drops it on the next change ([[schema-graph#Hosts]]).
