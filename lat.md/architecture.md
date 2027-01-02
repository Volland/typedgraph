---
type: Decision
openspec: [node-vault-loader]
---
# Architecture

A standalone Obsidian plugin that turns a vault into a typed, labeled, signed property graph with openCypher queries, plus an optional sidecar that serves the same graph as RAG storage.

## Standalone plugin

The plugin owns its parser, index and graph view and does not require Dataview or Graph Link Types. It reads Graph Link Types' inline-field syntax for compatibility only.

Edge properties, signed edges and typed nodes do not fit Dataview's page-and-field model, and the core graph view cannot draw labeled edges, so building on either would mean fighting both.

## Monorepo layout

Packages share one model: `core` (no Obsidian APIs), `plugin` (Obsidian UI), `sidecar` (headless Node service), `cli` (`tg`), `explorer` (web page), and three host-independent helpers, `node-vault`, `graph-ui` and `vscode`.

`core` holds the [[edge-syntax|edge parser]], the [[graph-model|graph model]], schema handling, the [[query-engine|Cypher subset engine]] and the [[vector-search#Edge verbalization|edge verbalizer]]. Keeping it free of Obsidian imports lets the [[sidecar]] reuse it unchanged.

`node-vault` is the stateless Node half of reading a vault: [[packages/node-vault/src/index.ts#listNotes]] (Markdown and AsciiDoc) and [[packages/node-vault/src/index.ts#readNote]] turn a directory into note inputs for the graph, each with a one-line `frontmatterError` when its YAML is invalid or not a mapping. [[packages/node-vault/src/index.ts#parseNote]] does the parsing on text already in hand; `tg okf` and `tg export --format okf` read their bundles through it. The sidecar and the VS Code extension both use it; watching stays per host. `graph-ui` is the shared renderer, see [[visualization#Shared renderer]]. `vscode` is the extension, see [[vscode]]. `explorer` serves the requirements to a browser and reads the project through the CLI's `Project`, see [[explorer]].

## Shared project config

`.tg/config.json` is parsed, checked, merged and written by one module in `core`, so the CLI, the Obsidian plugin and VS Code read and write it alike; each host only does its own file access.

- motivated_by:: [[architecture#Monorepo layout]] {note: "core has no host APIs, so every host can use it"}
- motivated_by:: [[cli#Code ontology#Schema folder]] {note: "the CLI, the plugin and VS Code must judge and write the same folder"}

[[packages/core/src/config.ts#deserializeConfig]] turns the file's text into the stored JSON object (a missing file is `{}`, text that is not a JSON object an error), and [[packages/core/src/config.ts#serializeConfig]] writes one back, indented, with a final newline. [[packages/core/src/config.ts#checkConfig]] turns the object into a `TgConfig`, reporting each broken key and keeping the rest; [[packages/core/src/config.ts#parseConfig]] does both. [[packages/core/src/config.ts#withConfig]] merges a patch into the stored object, keeping keys tg does not know and their order, and merges object values such as `parser` key by key, so a patch of `parser.frontmatterEdges` keeps the rest of `parser`; and [[packages/core/src/config.ts#withSchemaFolder]] is that merge for `schemaFolder`. [[packages/core/src/config.ts#schemaFolderOf]] and [[packages/core/src/config.ts#templatesFolderOf]] give a config's folders with a trailing slash, [[packages/core/src/config.ts#frontmatterEdgesOf]] its `parser.frontmatterEdges`, and [[packages/core/src/config.ts#inverseEdgesOf]] its `sync.inverseEdges`, checked against `INVERSE_EDGE_CHOICES` and a non-blank heading. The `parser` object holds how notes are read into the graph, options every host applies when it indexes the project, which change what the graph holds but never a note ([[cli#Parser options from the config]]). The `sync` object holds how notes are kept consistent with each other, options of the commands and editor actions that rewrite notes to complete or repair them ([[cli#Sync options from the config]]). The `roles` object holds what each kind of reader sees; a role with any broken key is dropped whole, with its reason in `roleErrors` ([[cli#Roles#A broken role is dropped whole]]). The Obsidian plugin syncs `parser` and `sync` ([[graph-model#Schema notes#Schema folder from tg config#Synced settings]]). `TG_CONFIG_PATH` and `DEFAULT_TEMPLATES_FOLDER` live there beside `DEFAULT_SCHEMA_FOLDER`. The CLI's `readConfig` reads the file under a root and hands the text to `parseConfig`; `TgConfigSync` in the plugin does the same through Obsidian's adapter.

### Config file schema

`spec/tg-config.schema.json` is the JSON Schema of `.tg/config.json`, generated from `TgConfigFile` with ts-json-schema-generator, so editors check the file with the same descriptions and rules as tg.

- motivated_by:: [[architecture#Shared project config]] {note: "the type in core is the one definition of the file"}

`TgConfigFile` is `Partial<TgConfig>` plus `$schema`. `scripts/build-config-schema.mjs` (`npm run config-schema`) generates the schema with `additionalProperties: false`, so a misspelt key is underlined although tg keeps unknown keys, copies each doc comment into `markdownDescription` for VS Code, nested keys included, and keeps the `@default`, `@pattern` and `@patternErrorMessage` tags of the folder keys (defaults `Types` and `Templates`, as a config writes them). The pattern is `CONFIG_FOLDER_PATTERN`, a regular expression that accepts what [[packages/core/src/schema/schema.ts#schemaFolderProblem]] accepts. The generator brings its own TypeScript 5.9, since the repository's TypeScript 7 has no compiler API. The VS Code extension registers the schema for `**/.tg/config.json` ([[vscode#Config file schema]]). See [[tests/cli-core#Config file schema]].

## Source of truth

Markdown files are the only source of truth; every other store (in-memory index, Ladybug mirror, vector index, session cache) is derived and rebuildable.

See [[ladybug-mirror#One-way mirror]] for why writes never flow from a database back into notes.

## Stub re-resolution by name

A new note re-resolves only the links whose stubs carry its file name. Before, it re-resolved every note linking to any stub, which made indexing quadratic.

- motivated_by:: [[graph-model#Nodes]] {weight: primary, since: "0.25.0", note: "stubs are keyed by link text"}
- motivated_by:: [[architecture#Source of truth]] {weight: secondary, note: "the index is rebuilt from the files at every start, so build time is felt every time"}

Every host's resolver (Obsidian's metadata cache, [[packages/core/src/graph/resolve.ts#pathResolver]], the lat.md name map) resolves a link only to a note whose file name matches the link's last segment, case-insensitively. That makes the file name a safe key. Names that share a key by accident only cost an extra re-resolve. In issue #11, a vault of 5,600 notes and 230,000 edges took about 20 minutes to index. On a synthetic vault of that shape, core indexing went from about 12 minutes (extrapolated from 5.2 s for 500 notes and 21.8 s for 1,000) to 1.2 s.

## Inferred supertype labels

A node carries the supertypes of its written types as extra labels, set by `Graph.setTypeHierarchy`. A query on a base type is not rewritten into its subtypes.

- motivated_by:: [[graph-model#Type inheritance]] {weight: primary, since: "0.32.0", note: "a query, edge type or edge rule names a whole family"}
- motivated_by:: [[graph-model#Node types]] {weight: secondary, note: "every consumer already matches on labels"}

Labels are what every consumer already matches: the built-in Cypher engine, the Ladybug mirror (which copies node labels into its rows), edge endpoint and target checks, `tg ontology check` and node styles. So adding supertypes once, where the graph is built, makes all of them agree.

<option id="rewrite" outcome="rejected">

Expand `(a:LegalEntity)` into `(a:Person|Company)` at match time. This needs the same expansion in the built-in engine, in the Ladybug backend's Cypher translation and in each validator. Any host that forgot one would disagree with the others.

</option>

The cost is that `labels(n)` lists the supertypes, and so do the mirror's rows. `Graph.writtenLabels` gives the labels as written, for the `abstract-type` check and for messages.

## Any type can be a supertype

`is` may name any declared type, abstract or concrete. A concrete supertype behaves like an abstract one: its subtypes inherit from it and carry its label.

- motivated_by:: [[graph-model#Type inheritance]] {weight: primary, since: "0.32.0", note: "existing types get refined into subtypes"}
- motivated_by:: [[architecture#Inferred supertype labels]] {weight: secondary, note: "one rule for every supertype keeps matching uniform"}

Ontologies grow by refining a type that already has notes: a vault of `Person` notes later wants `Employee` to be a `Person` with an employer. With abstract-only supertypes that meant making `Person` abstract, adding a `GeneralPerson` and retyping every person. `abstract` now only says that no note may be written with a type.

<option id="abstract-only" outcome="rejected">

Allow only abstract supertypes, so that a query on a concrete type returns exactly its own notes, and a node never carries a concrete type it was not written with. This was the first rule of `is` (Volland/typedgraph#21). It was dropped because the price, a parallel concrete subtype for every family with members of its own, fell on every existing vault. The exact set is still one filter away: `WHERE n.type = 'Person'`.

</option>

<option id="no-label" outcome="rejected">

Let a concrete supertype pass on its declarations without adding its label to subtype notes. `MATCH (p:Person)` would then stay exact, but there would be two kinds of inheritance to explain, and an edge rule naming `Person` would reject an `Employee`, though an `Employee` has everything a `Person` has.

</option>

## Type aliases resolve in the graph

A note typed with an alias gets the primary type's label and `type` property in the graph itself, so every consumer sees one name for one type.

- motivated_by:: [[graph-model#Node types]] {weight: primary, since: "0.33.0", note: "labels are what Cypher, styling and validation match on"}
- motivated_by:: [[architecture#Source of truth]] {weight: secondary, note: "the files keep the alias as written; only the derived graph is canonical"}
- motivated_by:: [[architecture#Inferred supertype labels]] {weight: secondary, note: "the same reasoning: resolve once where the graph is built"}

<option id="canonical-labels" outcome="chosen">

The graph rewrites labels and the `type` and `types` properties to the primary name, and relabels when the aliases change. `MATCH (d:Decision)` finds notes typed `ADR`, and styles, filters and schema info need no alias logic of their own.

</option>

<option id="written-labels" outcome="rejected">

Keep labels as written and resolve aliases only in schema lookups. Cypher, the graph view's type filters and styles would each have to know the aliases, and `MATCH (d:Decision)` would miss notes typed `ADR`.

</option>

<option id="both-labels" outcome="rejected">

Add the primary label beside the written one. Either name would match, but every alias note would look multi-typed, and label lists, styles and counts would show the same type twice.

</option>

<consequence kind="bad">

A schema note's change relabels other nodes, as with supertypes, so hosts must apply the aliases (`Graph.setTypeAliases` beside `setTypeHierarchy`, `trackTypeAliases`, or the `typeAliases` option) for their graph to be canonical.

</consequence>

<consequence kind="good">

Declarations stay readable with one name per type: aliases written there are resolved but reported as `type-alias`.

</consequence>

## Declared type names win over aliases

When an alias has the name of a declared type, the type is used and the alias is dropped and reported, whichever note sorts first. Two equal aliases still go by path.

- motivated_by:: [[graph-model#Schema notes#Type aliases]] {weight: primary, since: "0.33.0", note: "an alias is a convenience for notes; a type is a declaration of its own"}
- motivated_by:: [[architecture#Type aliases resolve in the graph]] {weight: secondary, note: "decides which declaration a contested name means"}

A type declaration carries properties, edges, templates and notes typed with it; an alias only spares writers a rename. Dropping the alias costs some notes their shortcut, and the diagnostic says which; dropping the type would silently retype every note written with its name. The outcome also no longer depends on file names: renaming a schema note cannot turn a type into someone else's alias.

<option id="types-win" outcome="chosen">

Resolve duplicate type names first, then the aliases of the types that are used. An alias naming any declared type is dropped from its type with a `duplicate-declaration`; of two types declaring the same alias, the first by path keeps it.

</option>

<option id="first-by-path" outcome="rejected">

One namespace where the first declaration of a name by note path wins, whether a type or an alias: the rule TGS already has for two types of one name. It made a declared type disappear behind an alias from a note that happened to sort first, with every note of that type relabelled.

</option>

## No parse cache yet

The plugin re-reads and re-parses every indexed note at startup instead of persisting parsed results keyed by modification time and size.

- motivated_by:: [[architecture#Source of truth]] {weight: primary, since: "0.25.0", note: "a persisted parse is one more derived store that can go stale"}
- motivated_by:: [[architecture#Stub re-resolution by name]] {weight: secondary, note: "with linear indexing the remaining startup cost is reading files"}

Revisit this when startup on a large vault, measured after the linear fix, is still slow. The cache would need to cover edges, diagnostics, embeds and AsciiDoc sections, and be rebuilt whenever an edge setting or the cache format changes.

## Unknown type names are warnings

`unknown-type` is a warning, and the unknown name stays in the declaration or on the note, unlike `unknown-base-type`, which is an error whose supertype is ignored.

- motivated_by:: [[graph-model#Unknown type names]] {weight: primary, since: "0.34.0", note: "a misspelled type went unnoticed everywhere but in is"}
- motivated_by:: [[architecture#Any type can be a supertype]] {weight: secondary, note: "a supertype changes what a type is, an endpoint only narrows a check"}

An unknown supertype changes what a type inherits, so it must not take effect. An unknown endpoint, rule target, element type or note type changes nothing else: validation is advisory, and the name may be declared by an ontology that is not installed yet. Keeping it means the typo still shows as `wrong-target-type` on the edges it rejects. The check needs at least one declared type, so that an ontology of edge types alone, like the shared core, can name the types of others.

<option id="error" outcome="rejected">

Report it as an error, like `unknown-base-type`. It would fail CI for a name that an ontology not yet installed may declare, for a mistake that breaks no declaration.

</option>

<option id="drop" outcome="rejected">

Drop the unknown name from `from`, `to` or the targets. An endpoint that named only unknown types would then accept any type, hiding the typo instead of showing it.

</option>

<option id="host-labels" outcome="chosen">

tg treats the labels it gives the nodes it makes itself, `Section`, `CodeFile`, `CodeSymbol` and `Element`, as declared. Those nodes exist in every tg graph whatever the ontology says, so a project whose own schema or code ontology names them without declaring them gets no warning. TGS lets a host do this with a MAY. The built-in types do not switch the check on: an ontology of edge types alone stays quiet.

</option>

<option id="declare-only" outcome="rejected">

Rely only on the code ontology declaring `CodeSymbol` and `CodeFile`. Every project with an older `code-types.md` or its own ontology would see warnings for nodes tg itself made, and `Section` would need a declaration nobody writes.

</option>
