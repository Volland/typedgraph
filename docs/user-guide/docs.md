---
page: docs
title: "Typed Graph Docs"
description: "Typed Graph documentation: edge syntax, typed nodes, schema notes, styling, openCypher query blocks, graph view, embeds, the sidecar, LadybugDB backend, vector search, GraphRAG and MCP."
---
## Install {#install}

Typed Graph works on desktop and mobile. Pick one:

- **Community plugins** (recommended): [open Typed Graph in Obsidian](obsidian://show-plugin?id=typed-graph), or go to Settings → Community plugins → Browse → *Typed Graph* → Install → Enable. Directory page: [community.obsidian.md/plugins/typed-graph](https://community.obsidian.md/plugins/typed-graph).
- **BRAT**, for beta builds: install *Obsidian42 - BRAT*, run *BRAT: Add a beta plugin* and enter `Volland/typedgraph`.
- **Manual**: from the [latest release](https://github.com/Volland/typedgraph/releases/latest) copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/typed-graph/`, reload, enable.

### VS Code extension {#install-vscode}

Without Obsidian, the Typed Graph extension shows typed backlinks and the graph for the markdown and `@lat:`/`@tg:`-annotated code in a workspace, and offers to run `tg init`. It is published on the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=pavlyshyn.typegraph-vscode) and on [Open VSX](https://open-vsx.org/extension/pavlyshyn/typegraph-vscode) as `pavlyshyn.typegraph-vscode`.

- **VS Code**: search *Typed Graph* in the Extensions view and install, or run `code --install-extension pavlyshyn.typegraph-vscode`.
- **VSCodium, Cursor, Windsurf, Gitpod, Theia** (editors that use Open VSX): search *Typed Graph* in the Extensions view and install, or run `codium --install-extension pavlyshyn.typegraph-vscode`.
- **From source**: `npm install && npm run package:vscode` builds `packages/vscode/typegraph.vsix`.

Settings: `typegraph.roots` (folders that form the graph, default `["."]`), `typegraph.ignore` (folder names to skip, default `["node_modules"]`) and `typegraph.fullGraphLimit` (most nodes the whole-project graph draws, default `2000`).

Commands: **Typed Graph: Open Graph** shows the active file's neighborhood. **Typed Graph: Open Full Graph**, or the *Whole project* toggle in the panel, draws every node and edge, keeping the most connected ones past the limit. **Typed Graph: Export Graph as HTML** saves a self-contained page that works offline, and **Typed Graph: Export Graph as PDF** saves a one-page vector PDF with searchable labels and the node and edge counts in its caption. All four are buttons in the Backlinks view title bar, and the two exports are in the panel toolbar. Exports write only the file you pick.

<div class="callout">

**New to typed graphs?** Download the [demo vault](https://github.com/Volland/typedgraph/releases/latest/download/typed-graph-demo-vault.zip), unzip it and open the folder as a vault (*Open folder as vault*). The plugin comes preinstalled; turn on community plugins when Obsidian asks, then open *Start Here*. It uses every feature and includes a hands-on Cypher manual with live examples.

</div>

## Quick start {#quickstart}

1. Give a note a type: add `type: Person` to its frontmatter.
2. Write an edge line: `knows:: [[Bob]] {since: 2020}`.
3. Add a query block anywhere:
   ````
   ```graph-query
   MATCH (a:Person)-[r:knows]->(b)
   RETURN a, r, b
   ```
   ````
4. Open the explorer with *Typed Graph: Open graph view* or the ribbon icon.

## Edges {#edges}

An edge is one line in a note; the note is the source.

```
knows:: [[Bob]]
knows:: [[Carol]] {since: 2018, label: "met at conf"}
-distrusts:: [[Eve]]
+trusts:: [[Bob]]
- works_at:: [[Acme]], [[Initech]] {role: engineer}
```

| Part | Meaning |
| --- | --- |
| `type::` | Edge type. Graph Link Types lines work unchanged. |
| `-` / `+` prefix | Sign: −1 or +1 (default +1). `weight` is an ordinary property. |
| `{…}` | Properties: numbers, booleans, quoted or bare strings, lists. |
| `{id: "…"}` | Pins the edge id; otherwise it is `source#type#target#n`. |
| heading | The nearest heading above is recorded with the edge. |

Lines in code blocks and frontmatter are ignored. Malformed property blocks keep the edge and appear in *Show diagnostics*. Links to missing notes become faded *stub* nodes.

## Typed nodes {#nodes}

Every note is a node. Frontmatter `type` becomes its labels; a list gives several:

```yaml
---
type: [Person, Employee]
age: 40
---
```

Frontmatter fields, `title` and `path` are node properties.

## Schema notes {#schemas}

Notes directly in `Types/` (configurable) declare types. `schema:` describes the type named by the note's title, and its body is that type's template:

```markdown
---
schema:
  properties:
    status: {kind: text, default: active, values: [active, alumni]}
    born: {kind: date, required: true}
    aliases: list
  edges: {knows: Person, worksAt: Company}
  visualization:
    color: "#7c5cff"
    shape: ellipse
    icon: user
    label: name
    edges:
      knows: {color: orange, line: dotted}
---
## Notes
```

One note can also describe a whole subsystem: several types under `schemas:` and edge types with their own properties under `edgeTypes:`.

```yaml
---
schemas:
  Person: {properties: {email: {required: true}}, edges: {worksAt: Company}}
  Company: {uri: schema:Organization, properties: {founded: date}}
edgeTypes:
  worksAt:
    from: Person
    to: Company
    properties: {since: date, role: {values: [engineer, manager]}}
    visualization: {color: green}
---
```

- Kinds: `text`, `number`, `boolean`, `date`, `datetime`, `link`, `list`. Properties take `required`, `many`, `values`, `default` and `uri`.
- `edges` is a list of allowed outgoing edge types, or a map to target types (`worksAt: Company`) or to `{target, many, required}`. Omit it to allow any edge.
- `uri` accepts an IRI or a CURIE such as `schema:Person`; add prefixes with a `prefixes:` key.
- `is` names the types a type is a kind of, and `abstract: true` marks a type that exists only to be inherited from (TGS 0.7). Any type can be a supertype: `Employee: {is: Person}` extends a `Person` type that keeps its own notes, and `MATCH (p:Person)` then finds employees too (`WHERE p.type = "Person"` keeps only the plain ones). A subtype inherits properties, edges, elements and sections, and the template, look and ids when it has none of its own. A query, an edge type or an edge rule that names a supertype reaches every subtype: with `Person` and `Company` both `is: LegalEntity`, `MATCH (a:LegalEntity)` finds both, and `owns: {from: LegalEntity}` accepts either as its source. A note cannot be of an abstract type, and *New typed note* does not offer one.
- *New typed note* (command, ribbon menu, or a folder's context menu) uses the `template` note if set, else the `schema:` note's body, else a template generated from the schema. It never overwrites a note. VS Code has *Typed Graph: New Typed Note* and the same templates.
- `id` gives new notes identifiers (TGS 0.2): `uuid`, `uuid7` (time-ordered, so ids sort by creation), `timestamp` (`YYYYMMDDHHmm`) or `luhmann` (`1`, `1a`, `1a1`, `2`). A list names a `property` for each; `auto: false` keeps an id for when you ask, and `filename: true` prefixes the file name. Luhmann ids are made by *New child note* and *New sibling note* from a note that has one, or *New top-level note* for the next number.
- Templates may use `{{title}}`, `{{date}}`, `{{time}}`, `{{id}}`, `{{<id property>}}` and, for a child or sibling, `{{parent}}`, `{{parent-id}}` and `{{parent-link}}`. A line that names the parent is dropped when there is none; other braces, such as edge embeds, stay as written.
- Validation is advisory: required and allowed values, lists, allowed, required and single edges, edge endpoints and edge properties. A type name that no schema declares, in `from`, `to`, an edge rule, an element's `type` or a note's `type`, is an `unknown-type` warning (TGS 0.8). Issues show in the status bar and *Show diagnostics*.
- *Export schemas as SHACL* and *Import SHACL shapes* exchange schemas with RDF tools, as do `tg ontology export` and `tg ontology import`. *Export schemas as OWL* writes the same schemas as an OWL 2 ontology for reasoners and ontology editors, and lists what OWL cannot express, and *Import OWL ontology* reads an ontology back into schema notes, listing what TGS cannot express; the settings *OWL ontology IRI* and *OWL ontology version IRI* name the ontology and its version.

The format is an open specification, [Typed Graph Schema (TGS) 0.8](spec/tgs/v0.8/) (draft), with a JSON Schema and conformance examples; earlier versions stay published, and every schema note of an earlier version is valid 0.8. Inheritance is [section 4.10](spec/tgs/v0.7/#4-10-inheritance).

## AsciiDoc notes {#asciidoc}

An `.adoc` file is a note like a Markdown one. Everything the graph reads hides in a comment or a header attribute, so Asciidoctor renders the file exactly as it would without it.

```
////
type: Chapter
status: draft
////
= Metagraphs
:tg-pages: 12

// @tg: cites:: [[Pavlyshyn 2024]] {page: 12}
[#definition]
== Definition

A metagraph generalizes a hypergraph.
```

| Form | Meaning |
| --- | --- |
| leading `////` block | YAML properties, as frontmatter; `type` gives labels. A block that is not YAML is reported. |
| `:tg-key: value` | A property with a one-line YAML value. The leading block wins when both set a key. |
| `// @tg: type:: [[X]]` | A typed edge. A `////` block starting with `@tg` holds one edge per line. Edge syntax outside a comment is not an edge. |
| anchoring | A comment above a heading belongs to that section; elsewhere to the section it sits in. The edge records it as `section`. |
| `xref:`, `<<…>>` | Plain links when link edges are on. |
| `include::` | An ordered `includes` edge with `leveloffset`, `tags` and `lines`; a source file include ends at its code node. |

A link without an extension matches `.md` and `.adoc` notes; when both exist it is reported as ambiguous. Obsidian, VS Code and the sidecar index `.adoc` files by default (a setting turns it off); `tg` reads the files matched by `notes` in `.tg/config.json`, for example `{ "notes": ["book", "!book/drafts"] }` (a folder or a glob; Markdown files are read too). `tg init` proposes entries for the `.adoc` files it finds. The OKF export skips AsciiDoc notes. Details are in [TGS 0.3](spec/tgs/v0.3/#2-1-asciidoc-notes).

## Edge property embeds {#embeds}

```
We met in {{edge: Alice -knows-> Bob . since}}.
{{edge: met-2020 . since}}
{{edge: met-2020}}
```

Find an edge by endpoints and type or by pinned id; `. property` shows one value, otherwise a small table. Put a sign before the type to require it: `--distrusts->` (negative), `-+knows->` (positive). Embeds referencing unpinned edges get a diagnostic suggesting an id.

## Query blocks {#blocks}

A `graph-query` block is an optional header, a blank line, then the query.

````
```graph-query
view: table
columns: who, since
backend: builtin
node.Person: color=#e5484d, shape=hexagon
edge.knows: line=dashed

MATCH (a:Person)-[r:knows]->(b)
RETURN a.title AS who, r.since AS since
```
````

| Option | Values |
| --- | --- |
| `view` | `auto` (graph when the result has nodes, relationships or paths), `table`, `graph` |
| `columns` | Table columns to show, in order |
| `height` | Graph height in pixels (100–4000) |
| `backend` | `builtin` or `ladybug` (needs the sidecar) |
| `code` | `show` (default) or `hide` source-code nodes in graph results |
| `forces` | Initial layout forces, e.g. `center=0.3, repel=12, link=0.6, distance=200, edgeRepel=0.4, labelRepel=0.8, pinOnDrag=true` |
| `display` | e.g. `arrows=true, edgeLabels=true, fade=0.12, nodeSize=0.75, linkSize=0.5, hide=requirement\|feature` |
| `pin` | `self` (default), `none`, or note names; the first goes to the centre |
| `controls` | `show` (default), `open` or `hide` the graph controls button |
| `node.<Type>` / `edge.<type>` | Style overrides for this block |

Results refresh live. Graphs larger than the element limit fall back to a table. The gear button's *Copy as block options* writes the current `forces`, `display` and `pin` lines for you.

## Variables and metadata {#variables}

A block can refer to the note it sits in with `{{…}}` variables. Each one is replaced by a Cypher literal before the query is parsed, so this block always shows its own note's neighbourhood, wherever you paste it:

````
```graph-query
MATCH (me {path: {{path}}})-[r]-(x)
WHERE x.status = {{fm.status}}
RETURN me, r, x
```
````

| Variable | Value for `Projects/Atlas/Plan.md` |
| --- | --- |
| `{{path}}` | `"Projects/Atlas/Plan.md"` |
| `{{name}}` | `"Plan.md"` |
| `{{title}}` | `"Plan"`, the file name without extension (frontmatter `title` is `{{fm.title}}`) |
| `{{folder}}` | `"Projects/Atlas"`; `""` at the vault root |
| `{{extension}}` | `"md"` |
| `{{fm.<key>}}` | Any frontmatter value (also `{{frontmatter.<key>}}`; dots walk into maps). Strings are quoted, numbers and booleans plain, lists stay lists. |

Unknown names and values that are not literals become `null`. Nothing is evaluated: write `{{fm.budget}} * 2`, not `{{fm.budget * 2}}`. Variables work on both backends.

Every query can also use metadata that Typed Graph adds on its own, with no schema: `n.path`, `n.title`, `n.stub` and every frontmatter key on nodes; `type(r)`, `r.sign`, `r.id` and every `{property}` on edges. The Graph view also binds the parameter `$activeFile`. The [query cheat sheet](query-cheatsheet.html) lists all of it on one page, including the `Section`, `Requirement` and code nodes of `tg cypher`.

## openCypher subset {#cypher}

- **Clauses**: `MATCH`, `OPTIONAL MATCH`, `WHERE`, `WITH`, `RETURN [DISTINCT]`, `ORDER BY`, `SKIP`, `LIMIT`.
- **Patterns**: labels, property maps, `->` `<-` `-`, `[:a|b]`, `[:knows*1..3]`, `p = (...)`.
- **Aggregates**: `count(*)`, `count`, `sum`, `avg`, `min`, `max`, `collect` (with `DISTINCT`).
- **Functions**: `id type labels keys properties startNode endNode length nodes relationships toLower toUpper trim ltrim rtrim replace substring split left right size coalesce toString toInteger toFloat toBoolean abs round floor ceil sign head last reverse`.
- **Built-ins**: `n.stub`, `n.title`, `n.path`, `r.id`, `r.sign`, and every frontmatter key or edge property by name. See [Variables and metadata](#variables).

<div class="callout">

Queries are read-only. `CREATE`, `SET`, `DELETE`, `MERGE` and `REMOVE` are rejected. `UNWIND`, `UNION`, `CALL`, `CASE` and `=~` are not in the built-in subset; use `backend: ladybug` for those.

</div>

## Styling {#styling}

Every attribute resolves on its own; the most specific source wins:

1. Block header (`node.Person: color=red`)
2. Schema note `visualization`
3. Settings → Type styles / Edge styles
4. Defaults: a stable color per type; negative edges dashed red with a tee arrow

Node attributes: `color`, `shape` (ellipse, rectangle, round-rectangle, diamond, hexagon, triangle, star, tag, barrel), `icon` (Lucide name), `label` (property shown instead of the title). Edge attributes: `color`, `line` (solid, dashed, dotted).

## Graph view {#graph-view}

- Empty query: follows the active note's neighborhood.
- Enter a query and press Run or ⌘/Ctrl+Enter.
- `$activeFile` is the path of the last active Markdown note, so `MATCH p = (n {path: $activeFile})-[:knows*1..2]->(y) RETURN p` follows you as you switch notes. It is `null` until a note has been active.
- Right-click or long-press a node to expand it; double-click or ⌘/Ctrl-click to open its note.
- Select a node or edge to see its properties and where each style came from.
- When `.tg/config.json` declares `roles`, the controls offer each as a filter that leaves only the notes it sees. The view keeps naming the chosen role and how many nodes it hides. See [Roles in the Graph view](#roles-graph-view).

### Node names

A node is named after its note's file name. Frontmatter `title: Billing spec` replaces the file name, in the graph and in queries. Frontmatter `subtitle: billing` keeps the title and adds to it in the graph only, so `specs/billing/spec.md` shows as *spec — billing* instead of one of many *spec* nodes. OpenSpec accepts frontmatter in `spec.md` and `design.md`. A type's `visualization.label` property still wins over both.

This is a separate view. Obsidian's core Graph view is left untouched, because it has no plugin API and patching it breaks on Obsidian updates. It still draws one plain line per linked pair of notes, with no edge types, signs or properties.

### Color types in the core Graph view

You can still color nodes by type in the core Graph view, without any plugin code. Open the core Graph view, expand *Groups*, choose *New group*, and enter a property search such as `[type:Person]`, then pick a color. Add one group per type. The first matching group wins, so order groups from most to least specific.

## The sidecar {#sidecar}

An optional headless Node service over a read-only copy of your vault. It powers the Ladybug backend, vector search, GraphRAG and MCP.

```bash
npm install && npm run build:sidecar
OBSIGRAPH_VAULT=/path/to/vault OBSIGRAPH_DATA=/path/to/data OBSIGRAPH_TOKEN=change-me \
  node packages/sidecar/dist/server.mjs
```

Docker: `packages/sidecar/Dockerfile` and `compose.example.yaml` mount the vault `:ro`, run as non-root and publish on host loopback only.

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | Liveness (no token) |
| `GET /status` | Graph, mirror and vector state |
| `POST /query` | `{query, params, backend}` → `{columns, rows}` |
| `POST /search` | Vector search, optional `then` Cypher with `$hits` |
| `POST /retrieve` | GraphRAG retrieve |
| `POST /vectors/rebuild` | Re-embed after a model change |
| `POST /mcp` | MCP over streamable HTTP |

| Variable | Default |
| --- | --- |
| `OBSIGRAPH_VAULT`, `OBSIGRAPH_DATA` | `/vault`, `/data` |
| `OBSIGRAPH_TOKEN` / `OBSIGRAPH_TOKEN_FILE` | required (except `--stdio`) |
| `OBSIGRAPH_HOST`, `OBSIGRAPH_PORT` | `127.0.0.1`, `8765` |
| `OBSIGRAPH_POLL_MS` | `0` (set e.g. 5000 on macOS bind mounts) |
| `OBSIGRAPH_LADYBUG`, `OBSIGRAPH_VECTORS` | on; set `0` to disable |
| `OBSIGRAPH_EMBED_PROVIDER`, `_URL`, `_MODEL`, `_KEY`/`_KEY_FILE` | `ollama`, `http://localhost:11434`, `nomic-embed-text` |

## Ladybug backend {#ladybug}

The sidecar mirrors the graph one-way into [LadybugDB](https://github.com/LadybugDB/ladybug). Set the sidecar URL and token in plugin settings, then use `backend: ladybug` in a block. Queries the built-in parser reads are translated so they return the same results. A conformance suite keeps the two engines in agreement.

Other read Cypher (`UNWIND`, `CASE`, `UNION`, `=~`) runs on LadybugDB **untranslated**, against the mirror layout. The result carries a notice saying so. In that layout:

- Every note is a `Node`, with `title`, `path`, `stub` and a `labels` list.
- Each edge type is its own relationship table.
- Properties are typed columns named `p_<name>_<kind>`. The kind is `s` (text), `n` (number), `b` (boolean), `ls` or `ln` (lists) or `j` (anything else).

````
```graph-query
backend: ladybug
view: table

MATCH (p:Node)-[c:contributes]->(proj:Node)
WHERE list_contains(p.labels, "Person")
RETURN p.title AS person, proj.title AS project,
       CASE WHEN c.p_hours_n >= 100 THEN "core" ELSE "helper" END AS involvement
```
````

## Vector search {#vectors}

Notes are chunked by heading with title, type and frontmatter as context; each edge becomes a sentence like *Alice (Person) knows Bob (Person) - met at NeurIPS*. Embeddings come from local Ollama by default.

```
POST /search
{"query": "machine learning", "target": "nodes", "k": 5, "types": ["Person"],
 "then": "MATCH (p)-[:works_at]->(c) WHERE id(p) IN $hits RETURN c.title"}
```

## GraphRAG {#graphrag}

```
POST /retrieve
{"question": "Who works with Alice on search?", "k": 5, "depth": 1}
```

Returns the best chunks of the vector hits and of their graph neighbors (hits first, then by distance), each with path, heading, score and role, plus the connecting edges. Hub expansion is capped and flagged.

## MCP for agents {#mcp}

```bash
claude mcp add typed-graph \
  -e OBSIGRAPH_VAULT=/path/to/vault -e OBSIGRAPH_DATA=/path/to/data \
  -- node /path/to/packages/sidecar/dist/server.mjs --stdio
```

Tools: `cypher_query`, `vector_search`, `graphrag_retrieve` — all read-only. Over HTTP use `POST /mcp` with the bearer token.

## Security {#security}

- The vault is never written: mounted read-only, with every write confined to the data directory.
- Bearer token on everything but `/health`; loopback bind by default; body and time limits.
- Read-only queries enforced twice on Ladybug: a guard and a read-only database snapshot.
- Retrieved note text is marked as untrusted content for agents.

## CLI: tg {#cli}

`tg` works on a `lat.md/` folder, the same format as [lat.md](blog-tg-vs-lat-md.html). Sections can carry typed edges as well as plain links: a line `- motivated_by:: [[constraints#GDPR]] {since: 2}` after a section's leading paragraph is a named edge with properties in `tg cypher`, and an ordinary wiki link for lat.md. Install with `npm install -g @typedgraph/cli`. It finds the project by walking up to the nearest `lat.md/` or `.tg/` folder; `--dir` overrides. Exit codes: 0 ok, 1 findings, 2 usage or internal error. `--json` prints machine-readable output on read commands.

|  |  |
| --- | --- |
| `tg check [md\|code-refs\|index\|sections]` | Validate links (including source files and symbols), `@lat:` and `@tg:` references, `require-code-mention` coverage, directory index files and the 250-character leading-paragraph rule. |
| `tg locate <query>` | Find sections by id, short id or fuzzy name, then requirements and scenarios by id or name. |
| `tg section <query>` | Show a section with its links, what references it and the code that does. With a spec id such as `openspec:auth#Login` it prints the whole requirement with the steps of its scenarios. |
| `tg refs [--scope md\|code\|md+code] <query>` | Sections and code that reference a section, or a requirement by its spec id. |
| `tg expand <text>` | Replace `[[refs]]` in text, spec ids included, with full ids and locations. |
| `tg search [--limit n] [--lexical] <query>` | Lexical ranking by default. With `TG_EMBED_PROVIDER=ollama\|openai` or a key (`TG_EMBED_KEY`, or `LAT_LLM_KEY`) it fuses lexical and vector ranks. `TG_EMBED_URL` and `TG_EMBED_MODEL` pick the endpoint and model. Sections are embedded in pieces of up to 1,500 characters, and a section less similar to the query than a floor is no vector hit: 0.55 with Ollama, 0.2 otherwise, or what `TG_SEARCH_MIN_SIMILARITY` says. Vectors are cached in `.tg/`; `tg reindex` rebuilds them. |
| `tg cypher [--code off\|annotated\|all] [--schema-folder Types] <query>` | Read-only openCypher over the section graph: `Section` nodes (`section`, `title`, `file`, `depth`, `summary`), `contains` and `references` edges, `Requirement` and `Scenario` nodes from spec frameworks, and with `--code` `CodeFile` and `CodeSymbol` nodes; every property is listed in the [query cheat sheet](query-cheatsheet.html#tg). Pattern predicates such as `WHERE NOT ()-[:x]->(s)` are not supported; use `OPTIONAL MATCH` with a count. |
| `tg edges [--type t] [--to s] [--file f]` | List annotation edges from code to sections. |
| `tg gen <target>` | Print `agents.md`, `claude.md`, `cursor-rules.md`, `skill.md` or `graph-skill.md`. |
| `tg init`, `tg hook`, `tg mcp` | See [Agents and hooks](#cli-agents). |
| `tg export`, `tg import`, `tg ontology export`, `tg ontology import` | See [Export and import](#export). |
| `tg migrate [<dir>] [--dry-run] [--json] [--infer] [--keep-lat] [--no-setup] [--no-since] [--schema-folder Types] [--force]` | Migrate a lat.md project to an ontology-aware tg project: swap the agent setup (as `tg init --migrate`), type docs files by their path or SHALL content, turn each plain link whose sentence names a relation into a typed edge line (candidates come from the ontology in `Types/`; `--infer` also applies a single candidate without a cue word), add the properties the edge type declares (`since` from git, `strength` from MUST or should, `level` from test paths), and upgrade `@lat:` comments to `@tg: implements::` or `verifies::`. Writes by default, refuses files with uncommitted changes unless `--force`, and lists every link left plain with its sentence and candidates; the `tg-migrate` skill resolves those. |
| `tg ontology [check] [--schema-folder Types] [--json]` | List the project's ontology: every type in `Types/` with its properties and allowed edges, every edge type with its endpoints and properties. `check` reports typed edges in docs and code whose name is not declared (with a did-you-mean), whose source or target type is not allowed, or whose properties are undeclared or out of range, and exits 1 on findings. Also the MCP tool `tg_ontology`. |
| `tg validate [--vault dir] [--schema-folder Types] [--only codes] [--ignore codes] [--schema-only] [--frontmatter-edges] [--strict] [--format text\|json\|sarif]` | Validate a vault against its schema notes without Obsidian, with the same findings as the plugin's diagnostics list: edge syntax, schema declarations, required properties and edges, edge endpoints, style values and edge embeds. Every finding has a stable code (the [TGS diagnostic names](spec/tgs/v0.2/#9-validation), `edge-syntax`, `style`, `embed`). Declaration problems are errors and everything else warnings; exit 1 on errors, or on any finding with `--strict`. `--schema-only` checks just the schema notes, `--frontmatter-edges` reads links in frontmatter properties as edges, and `--format sarif` writes SARIF 2.1.0 for GitHub code scanning. See [CI](#ci). |
| `--schema-folder dir` | Every command that reads or writes the ontology (`cypher`, `ontology`, `validate`, `schema`, `migrate`, `init`, `upgrade`) takes it. Without it they read `schemaFolder` from the committed `.tg/config.json` (`{"schemaFolder": "Ontology"}`), else `Types/`. `tg init --schema-folder Ontology` writes the ontology notes there and records the folder in the config, so later commands, the plugin's *Sync settings with .tg/config.json* setting and the VS Code extension (unless `typegraph.schemaFolder` overrides it) follow it. |
| `tg okf check [<dir>]` | Check any folder against [Open Knowledge Format](blog-okf-ready.html) v0.2 conformance: concepts need parseable frontmatter with a string `type`, index files no frontmatter (except `okf_version` at the root), log date headings `YYYY-MM-DD`. Broken links, wikilinks and missing descriptions are warnings. Exit 1 only on errors. |

### Validating in CI {#ci}

A GitHub Actions job that fails on schema errors and shows every finding as a code scanning annotation:

```yaml
- run: npx -y @typedgraph/cli validate --format sarif > tg.sarif || true
- uses: github/codeql-action/upload-sarif@v4
  with: { sarif_file: tg.sarif }
- run: npx -y @typedgraph/cli validate --strict   # or drop --strict to fail on errors only
```

For a pre-commit hook, `tg validate --schema-only` checks only the schema notes and is fast on any vault size.

### GitHub Action {#github-action}

For a code project, the action runs `tg check`, `tg validate`, `tg drift` and `tg review` on every pull request. It keeps one comment with the review, sends findings to code scanning, and fails only on what blocks: expired debt, a `decided_by` the named person has not approved, a requirement left without code, or `tg check` and `tg validate` errors. `tg init --integrations github-action` writes this workflow, and `tg upgrade` keeps its version current:

```yaml
on:
  pull_request:
  pull_request_review:
    types: [submitted]        # approving reruns the check (the if below)
permissions:
  contents: read
  pull-requests: write
  security-events: write
jobs:
  typed-graph:
    if: github.event_name != 'pull_request_review' || github.event.review.state == 'approved'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: Volland/typedgraph/action/check@v1
```

The checkout can stay shallow: the action fetches the history itself. Inputs: `strict` (fail on warnings too), `comment`, `sarif`, `fetch` (`full` or `merge-base`), `base`, `working-directory` and `version` (the pinned CLI). Pull requests from forks get the report in the job summary, because their token cannot comment. [Action README](https://github.com/Volland/typedgraph/tree/main/action/check).

## Changes, drift and review {#changes}

These commands read the typed graph from the side of a change. They read git and files and never write. Each has a `--json` output, and all but `tg role` have `version: 1` in it and an MCP tool that returns the same JSON as structured content. With `--since <ref>` they compare the working tree, uncommitted and untracked files included, with the merge base of `<ref>` and `HEAD`, as a pull request does.

|  |  |
| --- | --- |
| `tg context [<target...>] [--since ref] [--budget n] [--format md\|json]` | **Before an edit.** The intent that binds a file, `path#symbol`, section or requirement: constraints first, then decisions with their reasons, requirements, known debt with tickets and deadlines, owners, scenarios and tests. Ranked, each item cited with file and line, and cut to a token budget (default 1500). Quoted doc text is marked as documentation, not instructions. MCP: `tg_context`. |
| `tg impact [<target...>] [--since ref \| --staged] [--tests]` | **After an edit.** For each changed declaration, the requirements and decisions it implements, their scenarios and tests, binding constraints, contradictions and the docs that explain them; for changed docs and specs, the code that points at them; the coverage the diff removes; and the test files to run (`--tests` prints only those, for a test runner). MCP: `tg_impact`. |
| `tg drift [--since ref] [--as-of date] [--strict] [--format text\|json\|sarif]` | **Over time.** Relations that may no longer hold: code changed after the requirement or decision it implements (`stale-intent`), a symbol changed after the section that describes it (`stale-doc`), code implementing a superseded decision, and a `-contradicts` edge past its `until` date, month or quarter (`contradiction-expired`, an error). Once someone has re-read the code, the suggested `{reviewed: "fp:…"}` on the annotation records the declaration's fingerprint and the warning stays quiet until the code changes again. `--since` limits warnings to edges the diff touches; expired debt is always reported. A shallow clone skips the edges it cannot judge and says how many. MCP: `tg_drift`. |
| `tg review --since ref [--approvers logins] [--format text\|markdown\|json] [--repo-url url] [--head sha] [--max-bytes n] [--as-of date] [--strict]` | **In the pull request.** One report: requirements and decisions touched with their tests, binding constraints, lost coverage, tests to run, the typed doc edges the diff adds and removes, drift, expired debt and the trace gaps of touched requirements. A `decided_by` the diff adds must name a person whose handle, the first `@login` in their section's leading paragraph, is in `--approvers`. `--format markdown` is a pull request comment: it starts with `<!-- tg:review v1 -->`, links to files at `--head` under `--repo-url`, escapes doc text so it never pings anyone, and stays under `--max-bytes` (default 60,000) by cutting the least important parts first. MCP: `tg_review`, so an agent can review its own branch before opening the pull request. |
| `tg role list \| show \| resolve \| agent` | **For a focused reviewer.** What one kind of agent or person sees of the graph. See [Roles](#roles). |
| `tg trace --html <dir> [--repo-url <url>] [--ref <ref>]` | The same trace as a static site for readers without a terminal: coverage per capability, a gaps page and `trace.json`, with links to the code. No scripts and no outside requests. [This project's own report](trace/) |
| `tg trace [<capability...>] [--gaps] [--strict]` | For each requirement of your [spec frameworks](spec-frameworks.html), the code that implements it, the tests that verify its scenarios and the lat.md files that explain it. MCP: `tg_trace`. |

Exit codes follow the other commands: 0 when nothing fails, 1 on errors (expired debt, an unapproved decision, a requirement the diff leaves without code) or on warnings with `--strict`, 2 on bad input such as an unknown ref.

## Roles {#roles}

A role says which part of the graph one kind of reader works from: a security reviewer sees the constraints, a tester sees the requirements it tests. Agents work behind a role through `tg`, and people choose one as a filter in the Obsidian Graph view. **A role focuses its reader and is not access control**: whoever can open the files can read what it hides.

Since 0.45, `tg init` offers the roles `reviewer`, `security` and `qa` to a project that has none, each with a Claude Code agent. `tg init --roles qa` adds one by name, and `--roles none` leaves them out. A role you declared is never changed.

Declare your own in `.tg/config.json`, which is committed with the project:

```json
{
  "roles": {
    "security": {
      "purpose": "Check that a change respects every constraint",
      "select": [
        "MATCH (c:Constraint) RETURN c",
        "MATCH (:Constraint)-[:constrains]->(x) RETURN x"
      ],
      "exclude": { "folders": ["lat.md/private"], "types": ["Decision"] },
      "outside": "marker",
      "budget": 4000
    }
  }
}
```

|  |  |
| --- | --- |
| name | Lowercase letters, digits and hyphens, starting with a letter. |
| `purpose` | Required. What this reader is for, in a sentence. An agent gets it as its instruction. |
| `select` | Cypher queries. The role sees everything they return together. Each must return nodes, paths or lists of them, not values such as `c.title`. Selecting a requirement brings its scenarios; selecting a section does not bring its child sections. Without `select` the role sees all that `exclude` leaves. |
| `exclude` | `folders` and `types` the role never sees, whatever `select` returns. It covers subtypes and everything a hidden node contains. |
| `outside` | How hidden content appears. `marker` (default): its type and an opaque id such as `hidden:security/e8505d19`. `title`: its type and title, with excluded content still as a marker. `silent`: nothing, as if it did not exist. |
| `budget` | Estimated tokens, 50 to 20000, default 1500. `tg role list` warns when the role's text is larger, and `tg_context` behind the role never returns more. |

Code is always visible, since a role chooses intent and not code. Two things to watch for:

- A comparison with a missing property is never true, so `d.status <> 'superseded'` also leaves out decisions without a `status`. Write `coalesce(d.status, '') <> 'superseded'`.
- In a docs file, only the sections below the title have the file's type. `exclude.types` therefore leaves the title and its paragraph visible; exclude the folder to hide those too.

### Commands {#roles-commands}

|  |  |
| --- | --- |
| `tg role list` | Each role with its purpose, what it sees and its size against its budget. |
| `tg role show <name>` | What the role sees, by type, and how much it hides. Check this before an agent uses the role. |
| `tg role show <name> --content [--subject change]` | The text itself, with links to hidden content redacted: a prompt for any model. `--subject` adds an active OpenSpec change, whole and never redacted, as the draft to review. |
| `tg role resolve <marker>` | The section a marker cited in a review stands for. A renamed section no longer resolves. |
| `tg role agent <name> [--write]` | A Claude Code agent behind the role, printed or written to `.claude/agents/tg-<name>.md`. A file you changed by hand is kept. |
| `tg mcp --role <name>` | An MCP server for one role. |

### Agents behind a role {#roles-agents}

- **Any MCP client**: `tg mcp --role security` serves eight read tools (`tg_locate`, `tg_section`, `tg_refs`, `tg_search`, `tg_expand`, `tg_cypher`, `tg_context`, `tg_ontology`), and all of them respect the role. It refuses a role without `select`. The role is read once, at the start, so restart the server after you edit it; docs and code are read at each call. The server does not limit the client's own file tools.
- **Claude Code**: `tg role agent security --write` writes a subagent with that server, `Read`, `Grep` and `Glob`, and without `CLAUDE.md`. A hook blocks the file tools on docs, specs, notes and excluded folders, and leaves source code and the files of the change under review readable. It needs Claude Code 2.1.271 or later, `tg` on the `PATH` and a trusted folder. In an untrusted folder the agent has neither its tools nor the hook, and its instructions tell it to stop.
- **What it learns about hidden content**: with `marker`, search counts the hidden matches by type, `tg_context` lists a hidden decision that binds the code as a marker, and `tg_cypher` counts hidden nodes but gives no title or text. With `silent` all of these act as if the content did not exist.

### Roles in the Graph view {#roles-graph-view}

In Obsidian, open the Graph view and its **Graph controls** (the gear). The **Role** section lists each role with the number of notes it sees in the vault, and **Everything**. A role you choose removes the nodes it does not see and their edges.

- A line above the graph names the role and how many nodes of the view it hides, also with the controls closed, and has a link back to everything.
- The followed note always stays, marked as outside the role when it is.
- The role applies before the **Node types** filters, and expanding a node adds only neighbors the role sees. A query that returns a table is shown whole, with a notice.
- The choice lasts while the view is open and is not saved.
- A role that is broken or takes longer than a second is listed as unavailable with the reason. If the chosen role stops working, the view shows only the followed note and never falls back to everything.

The view filters whole notes, while an agent sees sections, requirements and scenarios. A role that selects requirements can show 0 notes here and still work for an agent; check that with `tg role show`.

### When a role is wrong {#roles-check}

An unknown or invalid key makes the whole role unusable, and no command falls back to showing everything. `tg ontology check` reports a broken role (`role-invalid`), a type or edge type that nothing declares (`role-unknown-name`) and a role that sees nothing (`role-empty`), unless one of its queries selects a type the project has nothing of yet.

Guides: [Give your reviewer less to read](blog-agent-roles.html) for agents, and [One graph, several readers](blog-graph-view-roles.html) for the Graph view.

## Agent writes {#writes}

`tg record` adds a typed section and `tg link` one typed edge line to the lat.md docs; `tg unlink` removes one. All three print a diff and a SHA-256 base per file and write nothing; `--write --base <hash>` writes, and refuses a file that changed since the dry run. Before anything is written the project is checked with the edit in place, like `tg check` and `tg ontology check`, and a finding the original did not have aborts the write. `record` and `link` only add lines; `unlink` removes only the edge it names. Docs writes stay inside the docs folder, never in `Types/` or `Templates/`, through a temporary file renamed into place.

|  |  |
| --- | --- |
| `tg record <Type> --title t --summary s [--body md] [--edge "type:: [[target]] {props}"]... [--file path] [--proposed-by target] [--write] [--base hash]` | A new section at the end of the one file typed `<Type>` (or a new `decisions.md`, `constraints.md`, … with its index line), shaped from the type's template in `Templates/`, with the summary as its leading paragraph and the edges after it. MCP: `tg_record`. |
| `tg link <section> <edge-type> <target> [--props yaml] [--negative] [--write] [--base hash]` | One edge line after the section's last edge line, or after its leading paragraph. Linking an edge that is already there is a no-op. With a declaration such as `src/a.ts#Class#method` as the section, it writes a `@tg:` comment above it. MCP: `tg_link`. |
| `tg unlink <section> <edge-type> <target> [--props yaml] [--negative] [--write] [--base hash]` | Removes that edge line, or that edge from a declaration's `@tg:` comment, keeping the other edges on the line. |

**Agents propose, people decide.** Through MCP every write refuses `decided_by`. `tg mcp --proposed-by "[[agents#Claude]]"` names the agent's `TeamAgent` section, and every `tg_record` then adds `proposed_by` to it; `tg init` sets this up when the project has the team ontology and one agent section. A person may still write `decided_by` on the command line, and `tg review --approvers` checks that the person named approved the pull request.

## Dashboards {#dashboards}

`tg dashboard <file>` draws the answer to a query as an Obsidian Excalidraw drawing: a linked box for each node and a labelled arrow for each relation, with negated ones red and dashed. It needs tg 0.47.0 or later and no editor. Like the other writes, it previews first:

```
$ tg dashboard tg.md/why.excalidraw.md \
    --query "MATCH (a:Decision)-[r:motivated_by]->(b) RETURN a, r, b"
tg.md/why.excalidraw.md: 43 elements to add, 0 to change.
Dry run: nothing written. Apply with --write --base e3b0c442…
```

Add `--write` to apply it. The drawing remembers its query, so a later `tg dashboard tg.md/why.excalidraw.md --write` refreshes it: your box positions and hand-drawn additions stay, new nodes appear below, vanished ones turn dashed, and what you deleted stays deleted.

|  |  |
| --- | --- |
| `tg dashboard <file> [--query cypher] [--title text] [--write] [--base hash] [--json]` | `--query` is needed for a new drawing, and `--title` heads it (default: the file name). A query returning more than 50 nodes is refused, as is a file outside the project, a note, or a drawing that is not a dashboard. Exit codes: 0 written, previewed or up to date; 1 not written because the file changed since the dry run; 2 bad input. |

The [Vaultdraw](https://volland.github.io/vaultdraw/) extension for VS Code creates and refreshes the same drawings, and lets you edit them.

## Annotations in code {#annotations}

Two comment forms link code to docs, in `//`, `#` and block comments:

```
// @lat: [[auth#Token expiry]]                       a plain reference
// @tg: implements:: [[auth#Token expiry]] {since: 2}   a typed edge
// @tg: -contradicts:: [[design#Stateless sessions]]    a negative edge
// @tg: implements:: [[a#X]], tests:: [[b#Y]]           several edges
// @tg: [[a#X]]                                         same as @lat:
```

`@lat:` follows lat.md's exact pattern (a `//` or `#` comment and one link). `@tg:` uses the same `type:: [[Target]] {props}` grammar as notes, so signs, properties and several edges work as they do there. The edge starts at the declaration that follows the comment within three lines (a class member is `Class#member`); otherwise it belongs to the file and `tg check` warns. A schema note's `edges` list gives advisory checks on edge types.

Source links in docs, `[[src/server.ts#App#listen]]`, are checked against the file. Supported: TypeScript and JavaScript (`.ts .tsx .js .jsx .mts .cts .mjs .cjs`), Python, Go, Rust and C (`.c .h`). Symbols are found with regex finders, so a file whose strings or braces do not balance, or a class written on one line, is reported as "cannot tell" and never as a missing symbol.

## Code in the graph {#code-layer}

Source files and symbols can appear as derived `CodeFile` and `CodeSymbol` nodes, keyed by `path` and `path#Class#method`, with `contains` edges and the annotation edges. They are built in memory and never written to disk or to your vault.

- **Modes.** `off` (the plugin default), `annotated` (the CLI default: annotated symbols, what annotations point at, and their files) and `all`. In the CLI use `--code` or `TG_CODE`.
- **In Obsidian.** Settings → *Code in the graph* and *Code folder*, or the *Code* dropdown in the Graph view. A `graph-query` header line `code: hide` removes code nodes from one block. Code nodes have their own shapes and colors, below any style you configure.
- **Links agree with nodes.** `[[src/auth.ts#login]]` in a note ends at the `CodeSymbol` node, never at a stub.

## Agents and hooks {#cli-agents}

- `tg init [--agent claude,codex,cursor,github-copilot,opencode,kilocode,pi,oh-my-pi,agents] [--only|--skip instructions,hooks,skills,specs,ontology,roles] [--spec openspec,speckit,kiro,bmad,gsd,openflow,adr|none] [--install-spec] [--docs lat.md|tg.md] [--dry-run] [--yes] [--migrate]` sets a project up for your coding agents and writes the files, listing each one it created or updated. In a terminal it is a short setup first: tick the agents (the ones it detects, including those OpenSpec set up, come ticked), what to set up or update, and your [spec frameworks](spec-frameworks.html); for a framework you tick that is not set up yet it offers to run the framework's own installer. In scripts and CI it asks nothing and uses the detected agents and every part; `--yes` skips the questions in a terminal too. `--dry-run` only prints the diff of what it would change. `--write` is still accepted for older scripts and changes nothing.
  - **instructions**: a block between `%% tg:begin %%` markers in `CLAUDE.md` (Claude Code) or `AGENTS.md` (Codex, GitHub Copilot, OpenCode, Kilo Code, Pi, Oh My Pi, other agents), or `.cursor/rules/tg.mdc`.
  - **hooks**: Claude Code hooks in `.claude/settings.json` and the `tg` MCP server in `.mcp.json`.
  - **skills**: `tg-docs` (maintain lat.md), `tg-graph` (Cypher over the graph), `tg-trace` (link spec requirements and ADRs to code, tests and docs), `tg-impact` (what a code change touches), `tg-audit` (audit specs against code), `tg-migrate` (finish a migration from lat.md), `tg-harvest` (propose decisions found in past agent sessions) and `tg-team` (the team map: who owns, knows and decided what), in each agent's skills folder: `.claude/skills`, `.agents/skills`, `.cursor/skills`, `.github/skills`, `.opencode/skills`, `.kilocode/skills`, `.pi/skills` or `.omp/skills`.
  - **specs** (formerly `openspec`, still accepted): choose your [spec frameworks](spec-frameworks.html) (OpenSpec, Spec Kit, Kiro-style specs, BMAD, Get Shit Done, OpenFlow, ADRs) with `--spec` or the checklist, and install the missing ones with `--install-spec` or by picking an installer in the terminal. Each framework's stage skills and commands (`speckit-implement`, `kiro-spec-tasks`, …) get a tg block written with that framework's ids; Kiro gets `.kiro/steering/tg.md`; ADRs without a folder get `docs/adr/0001-record-architecture-decisions.md` and a template. For OpenSpec, its propose, apply, archive and explore skills (and `/opsx` commands) get a `<!-- tg:begin -->` block with the tg steps for that stage, and `openspec/config.yaml` gets `tg:` rules that make every generated task list annotate code with `implements`, tests with `verifies`, list the capability in the lat.md docs' `openspec:` frontmatter and end with `tg check` and `tg trace`. Your own rules and comments are kept; re-running after `openspec update` restores the blocks.
  - **ontology**: `lat.md/code-ontology.md`, the schema `Types/code-types.md` and a template per type in `Templates/`, so New Typed Note in Obsidian or VS Code creates a Decision or Requirement ready to fill in, plus `Types/spec-types.md` with the types of the chosen spec frameworks (`UserStory`, `AcceptanceCriterion`, `ADR`, …), rewritten on every run.
  - **roles**: the default roles `reviewer`, `security` and `qa` in `.tg/config.json`, each with a Claude Code agent in `.claude/agents/`. Choose them in the checklist or with `--roles reviewer,qa|none`. A project that already has roles gets none unasked, and a role you declared is never changed.

  Docs live in `lat.md/` (compatible with the `lat` command) or `tg.md/`. An existing `lat.md/` is always used; in a project with neither, `tg init` asks which to create, or takes `--docs lat.md|tg.md`, and every command, hook and installed instruction then uses that folder. An existing lat.md block is replaced only with `--migrate`, which also swaps the `lat hook` commands and the `lat` MCP entry. `--no-openspec`, `--no-ontology` and `--skills-only` still work.

- `tg hook claude UserPromptSubmit|Stop` and `tg hook cursor stop` are called by the agent. The prompt hook reminds it to search first, expands `[[refs]]` in your prompt and adds the top lexical hits. The stop hook blocks finishing when `tg check` fails or five or more code lines changed with little change in `lat.md/`. Hooks always exit 0.

- `tg mcp [--proposed-by target]` serves over stdio the read-only tools `tg_locate`, `tg_section`, `tg_search`, `tg_expand`, `tg_check`, `tg_refs`, `tg_cypher`, `tg_edges`, `tg_ontology`, `tg_trace`, `tg_harvest`, `tg_sessions_search` and `tg_sessions_show`; `tg_context`, `tg_impact`, `tg_drift` and `tg_review`, which also publish an output schema; and the write tools `tg_record` and `tg_link`, which are dry runs unless called with `apply` (see [Agent writes](#writes)). Register it with `claude mcp add tg -- tg mcp`.

- `tg mcp --role <name>` serves only what a role of `.tg/config.json` sees, with eight read tools: `tg_locate`, `tg_section`, `tg_refs`, `tg_search`, `tg_expand`, `tg_cypher`, `tg_context` and `tg_ontology`. The role needs a `select`. See [Roles](#roles).

- `tg role agent <name> --write` writes `.claude/agents/tg-<name>.md`, a Claude Code agent with `Read`, `Grep`, `Glob` and that server only. A hook keeps its file tools off docs, specs and the folders the role excludes, except the files of the OpenSpec change under review. It needs Claude Code 2.1.271 or later and a trusted folder. See [Agents behind a role](#roles-agents).

## Export and import {#export}

- `tg export <out> [--vault dir] [--folder sub] [--force]` writes vault notes under `<out>/lat.md/`. Typed edges become `type: [[link]]`, property blocks are dropped, `{{edge: …}}` embeds become their value, notes get a level-1 heading and directory index files if missing, and links to notes outside the export become plain text. It then runs the normal check and prints a loss report. Round trips are not guaranteed. It refuses a non-empty target without `--force`.
- `tg export <out> --format okf [--default-type T] [--title T]` writes an [Open Knowledge Format](blog-okf-ready.html) bundle at `<out>/` instead. Wikilinks become bundle-absolute markdown links, and typed edge lines keep their type, sign and properties (`knows:: [Bob](/People/Bob.md) {since: 2020}`), so Typed Graph reads the bundle back into the same graph. Every concept gets a string `type` (default `Note`), plus a `title` and `description` if missing. Notes named `index.md` or `log.md` are renamed, embedded attachments are copied, and every folder gets an `index.md`. The command prints a change report and verifies the result with `tg okf check`.
- `tg import <path> [--mount] [--into name]` copies a `lat.md/` folder (or the one inside a project) into the current vault or project, or symlinks it with `--mount`. It refuses a non-empty destination and never changes the source.
- `tg ontology export <out.ttl> [--vault dir] [--schema-folder Types] [--base iri]` writes every type and edge type in the schema folder as W3C SHACL shapes in Turtle, following the [TGS mapping](spec/tgs/v0.1/#13-shacl-mapping). The output is deterministic, so it diffs cleanly.
- `tg ontology export <out.ttl> --format owl [--ontology-iri iri] [--ontology-version-iri iri]` writes the same schemas as one OWL 2 DL ontology instead, named after the base IRI without its trailing `#` or `:` unless `--ontology-iri` says otherwise, with an `owl:versionIRI` when `--ontology-version-iri` gives one, following the [OWL mapping](spec/tgs/v0.8/#14-owl-mapping): types become classes, properties and edge types become datatype and object properties, and the constraints of a type become restrictions on its class, supertypes become subclasses and named inverses become `owl:inverseOf`. OWL describes what the types mean and is read under the open-world assumption, so it does not validate notes; anything it cannot say (allowed-edge lists, defaults, constraints on edge properties, terms of other vocabularies) is printed as a loss report, as `losses` with `--json`.
- `tg ontology import <file.ttl> --format owl` reads an OWL 2 ontology in Turtle into schema notes, placed as for SHACL (`--into` defaults to `Ontology`), following the [OWL import](spec/tgs/v0.8/#14-8-import). An exported ontology comes back as the schema it came from. From other tools, every class becomes a type, `rdfs:domain` and `rdfs:range` place properties and edge types, and functional, symmetric and inverse properties are read; what TGS cannot express (equivalent classes, disjointness, transitive properties, individuals, imports) is printed as a loss report.
- `tg ontology import <file.ttl> [--layout auto|per-type|single] [--into name] [--force]` turns SHACL shapes into schema notes: one note per type by default, or all of them in one note. It rewrites only the schema keys of existing notes, leaves alone notes that also declare types missing from the file (unless `--force`), and prints a drop report of SHACL features outside the TGS subset.
- `tg schema` is an alias of `tg ontology`, so `tg schema export` and `tg schema import` still work.

In Obsidian, notes under a `lat.md/` folder get working `[[file#Heading#Sub]]` links and show link and section problems in the diagnostics list. Files are not modified.

## Settings {#settings}

|  |  |
| --- | --- |
| Maximum graph elements | Above this, graphs show as tables. |
| Maximum path depth | Cap for unbounded `*` patterns (default 10). |
| Default query backend, Sidecar URL, Sidecar token | For `backend: ladybug`. |
| Schema folder, Show diagnostics | Type schemas and the issue counter. |
| Sync settings with .tg/config.json | Keep the schema folder equal to `schemaFolder` in the vault's `.tg/config.json`, the `tg` CLI's config, both ways. On for a new configuration when the vault has that file. |
| Type styles, Edge styles | JSON style defaults. |
| Refresh delay | Debounce before blocks re-run. |
| Code in the graph, Code folder | Show source symbols as nodes (off, annotated, all) and which vault folder to scan. |
| AsciiDoc notes | Index `.adoc` files as notes (on by default). |

## FAQ {#faq}

### Does it change my notes?

No. The sidecar only reads notes. The plugin writes only on request: *New typed note* and its child, sibling and top-level variants, *Create schema note*, *Import SHACL shapes*, *Import OWL ontology* and the two *Write missing inverse edges* commands. The imports change only the schema keys of notes in the schema folder. If you turn on the setting that writes inverse edges on save, the plugin also adds the missing end of an edge when you save a note.

### Do I need Graph Link Types or Dataview?

No. Typed Graph reads the same `type:: [[Target]]` lines on its own.

### Does my vault leave my machine?

Not by default. Embeddings use local Ollama; a hosted endpoint is only used if you configure one.
