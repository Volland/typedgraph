<p align="center">
  <img src="site/assets/logo.svg" width="128" height="128" alt="Typed Graph logo">
</p>

<h1 align="center">Typed Graph</h1>

<p align="center">
  <strong>Your Obsidian notes as a real graph</strong>: typed, signed, labeled edges with properties, openCypher queries, a graph view that shows what it means, and RAG-ready storage for agents.
</p>

<p align="center">
  <a href="https://typedgraph.org/demo.html"><b>Live demo</b></a> ·
  <a href="https://typedgraph.org/docs.html">Docs</a> ·
  <a href="https://typedgraph.org/guides.html">Guides</a> ·
  <a href="https://typedgraph.org/">Website</a> ·
  <a href="https://github.com/Volland/typedgraph/releases/latest">Download</a>
</p>

<p align="center">
  <a href="https://github.com/Volland/typedgraph/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/Volland/typedgraph?color=6d4fd9"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-17c3b2"></a>
  <img alt="Obsidian 1.5+" src="https://img.shields.io/badge/Obsidian-1.5%2B-7c5cff">
</p>

![Typed Graph rendering a typed, signed graph](site/assets/screenshots/graph.png)

## Why

Obsidian links say *that* two notes are related, not *how*. Typed Graph lets one line say how:

```markdown
---
type: Person
---
knows:: [[Bob]] {since: 2020, label: "met at NeurIPS"}
works_at:: [[Acme]]
-distrusts:: [[Mallory]]
```

Then you can ask the vault questions in openCypher, inside any note:

````markdown
```graph-query
MATCH (p:Person)-[c:contributes]->(proj:Project)
RETURN p.title AS person, proj.title AS project, c.hours AS hours
ORDER BY hours DESC
```
````

## Features

- **Typed, signed edges with properties.** `type:: [[Target]] {props}` works like Graph Link Types, so your existing lines keep working. A `-` prefix makes an edge negative, and edges can have stable or pinned ids.
- **Typed nodes and schema notes.** Frontmatter `type` gives a note its labels. A note in `Types/` declares a type's properties, allowed edges, template and look. A type can inherit from other types with `is`, so `MATCH (a:LegalEntity)` finds people and companies alike.
- **openCypher queries.** `MATCH`, `OPTIONAL MATCH`, `WITH`, aggregates, variable-length paths and path variables. Queries are read-only and errors are clear.
- **Note variables and built-in metadata.** A block can use the note it sits in: `{{path}}`, `{{title}}`, `{{folder}}` and frontmatter as `{{fm.status}}` become Cypher literals, so `MATCH (me {path: {{path}}})-[r]-(x) RETURN me, r, x` works in any note. Every node has `path`, `title`, `stub` and its frontmatter, and every edge has `r.sign`, `r.id` and its `{props}`, with no schema. The Graph view binds `$activeFile`. See the [query cheat sheet](https://typedgraph.org/query-cheatsheet.html).
- **Graph or table, live.** Results render as a labeled, styled graph or a table, and refresh as you edit.
- **Graph view.** A full-pane explorer that follows the active note, expands neighbors and explains where each style comes from. Frontmatter `subtitle: billing` draws `specs/billing/spec.md` as *spec — billing*, so notes that share a file name stay apart. It is a separate view. Obsidian's core Graph view is left unchanged, but you can color types there yourself with groups such as `[type:Person]` (see the [docs](https://typedgraph.org/docs.html#graph-view)).
- **Roles in the Graph view.** Name a question you ask often as a role in `.tg/config.json`, such as people and companies only, and pick it as a filter in the view's controls. Agents can work behind the same roles (see [Roles](#roles)).
- **AsciiDoc notes.** `.adoc` files are typed notes too: properties in a leading `////` block or `:tg-*:` attributes, edges in `// @tg: cites:: [[Source]]` comments, so Asciidoctor renders the file exactly as before. See the [docs](https://typedgraph.org/docs.html#asciidoc).
- **Edge embeds.** `{{edge: Alice -knows-> Bob . since}}` shows an edge's property inside your prose.
- **Optional sidecar.** A LadybugDB mirror for full Cypher, local vector search (Ollama), GraphRAG with citations, and an **MCP server** for agents.

| | |
|---|---|
| ![Table result](site/assets/screenshots/table.png) | ![Variable-length paths](site/assets/screenshots/paths.png) |
| ![Per-block styling](site/assets/screenshots/styled.png) | ![Dark theme](site/assets/screenshots/graph-dark.png) |

*The screenshots come from the [live demo](https://typedgraph.org/demo.html), which runs the plugin's own query engine, schema styling and renderer in your browser.*

## Install

- **Community plugins** (recommended): [open Typed Graph in Obsidian](obsidian://show-plugin?id=typed-graph), or go to **Settings → Community plugins → Browse**, search for *Typed Graph*, then install and enable it. Directory page: [community.obsidian.md/plugins/typed-graph](https://community.obsidian.md/plugins/typed-graph).
- **BRAT**, for beta builds: install *Obsidian42 - BRAT*, run **Add a beta plugin**, and enter `Volland/typedgraph`.
- **Manually**: download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/Volland/typedgraph/releases/latest) into `<vault>/.obsidian/plugins/typed-graph/`, reload Obsidian, and enable the plugin.

The plugin works on desktop and mobile, and it never modifies your notes.

## Quick start

1. Add `type: Person` to a note's frontmatter.
2. Write an edge line such as `knows:: [[Bob]] {since: 2020}`.
3. Add a `graph-query` block with `MATCH (a:Person)-[r:knows]->(b) RETURN a, r, b`.
4. Run **Typed Graph: Open graph view** to explore.

**Try the demo vault:** download [typed-graph-demo-vault.zip](https://github.com/Volland/typedgraph/releases/latest/download/typed-graph-demo-vault.zip), unzip it and open the folder as a vault. The plugin is preinstalled. Open **Start Here** for a tour and a hands-on Cypher manual. From a clone, `npm run example:install` builds the plugin into `example/` instead.

The full guide covers edge syntax, schema notes, styling precedence, the Cypher subset, embeds and settings: **[typedgraph.org/docs.html](https://typedgraph.org/docs.html)**. For the variables and properties a query can use without declaring anything, keep the **[query cheat sheet](https://typedgraph.org/query-cheatsheet.html)** open.

## CLI: `tg`

`@typedgraph/cli` is a standalone command line, a drop-in replacement for [lat.md](https://www.npmjs.com/package/lat.md) that also links code into the typed graph. It reads the same `lat.md/` folder and gives the same `check` verdicts (a test compares it with `lat check` on real projects).

```bash
npx @typedgraph/cli init            # set up: pick agents, parts and docs folder in a terminal, then it writes
npx @typedgraph/cli init --dry-run  # only print the diff of what it would change
tg check                            # links, code refs, annotations, index files, section structure
tg search "how are edges signed"    # lexical by default; hybrid with TG_EMBED_PROVIDER or a key
tg section "edge-syntax#Sign"
tg cypher "MATCH (s:Section)-[:references]->(t:Section) RETURN s.title, t.title LIMIT 5"
tg export ./out --vault ~/vault     # vault notes to a lat.md folder (lossy, with a report)
tg import ../project/lat.md         # adopt a lat.md folder (--mount to symlink)
tg context src/auth.ts#login        # before an edit: the constraints, decisions and tests that bind it
tg impact --since main              # after it: what the diff touches and the tests to run
tg drift --since main               # code that moved on without its intent; debt past its deadline
tg review --since main              # the pull request summary; --format markdown for a comment
tg record Decision --title "…" --summary "…"   # add a typed section: a diff first, --write to write
tg role show security               # what one kind of reader sees of the docs
```

Code points at docs with `// @lat: [[section]]` (a plain link) or a typed edge, `// @tg: implements:: [[auth#Login]] {since: 2}`. `tg mcp` serves the same commands to agents over MCP, including `tg_record` and `tg_link`, which let an agent propose docs but never write `decided_by`. In Obsidian, **Code in the graph** (settings or the Graph view dropdown) shows annotated symbols as nodes without writing anything to the vault. Design: `lat.md/cli.md`.

Tab completion for commands, sub-commands, options, their values and section ids, like git's: load the script your shell needs, and regenerate it after upgrading tg.

```bash
source <(tg completion bash)                         # in ~/.bashrc
source <(tg completion zsh)                          # in ~/.zshrc, after compinit
tg completion fish > ~/.config/fish/completions/tg.fish
tg completion powershell | Out-String | Invoke-Expression   # in $PROFILE
```

## Explorer: requirements in the browser

```bash
npx @typedgraph/explorer
```

Run it in a project with a `lat.md/` or `tg.md/` folder and open the link it prints. Each OpenSpec requirement stands next to its scenarios, the tests that verify them, the code that implements it and the design docs that explain it; choose any of them to read it beside the requirement. `--host` shares the page on your network, and `npx @typedgraph/explorer build` writes a static site for hosts such as GitHub Pages. See the [package's README](packages/explorer/README.md).

## Roles

A role says which part of the graph one kind of reader works from. A security reviewer needs the constraints, not the whole docs folder. `tg init` offers three to start with, `reviewer`, `security` and `qa`; declare your own in `.tg/config.json`:

```json
{
  "roles": {
    "security": {
      "purpose": "Check that a change respects every constraint",
      "select": [
        "MATCH (c:Constraint) RETURN c",
        "MATCH (:Constraint)-[:constrains]->(x) RETURN x"
      ],
      "budget": 4000
    }
  }
}
```

```bash
tg role list                    # what each role sees, and its size
tg role agent security --write  # a Claude Code agent that works behind the role
tg mcp --role security          # the same for any MCP client
```

In Obsidian, the Graph view offers the roles as filters. A role focuses its reader and is not access control: whoever can open the files can read what it hides. See the [docs](https://typedgraph.org/docs.html#roles), and [what our 27 test reviews showed](docs/research/roles-experiment.md).

## Pull requests: the GitHub Action

`Volland/typedgraph/action/check@v1` runs `tg check`, `tg validate`, `tg drift` and `tg review` on every pull request. It keeps one comment with the review up to date, sends drift findings to code scanning, and fails only on blocking findings. Add it with `tg init --integrations github-action`, or write the workflow yourself:

```yaml
# .github/workflows/typed-graph.yml
name: Typed Graph
on:
  pull_request:
  pull_request_review:
    types: [submitted]          # approving reruns the check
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

The comment lists the requirements and decisions the change touches with their tests, the typed doc edges it adds, drift, and trace gaps. A `decided_by` the pull request adds blocks until that person approves. The checkout can stay shallow, because the action fetches the history it needs. Inputs `strict`, `comment`, `sarif`, `fetch`, `base`, `working-directory` and `version` are described in the [action README](action/check/README.md).

## For agents: the sidecar

`packages/sidecar` is a headless service over a read-only copy of your vault. It needs no Obsidian. It offers REST, an MCP server, a LadybugDB mirror, local vector search and GraphRAG.

```bash
npm install && npm run build:sidecar
claude mcp add typed-graph \
  -e OBSIGRAPH_VAULT=/path/to/vault -e OBSIGRAPH_DATA=/path/to/data \
  -- node packages/sidecar/dist/server.mjs --stdio
```

The MCP tools are `cypher_query`, `vector_search` and `graphrag_retrieve`, all read-only. For REST endpoints, Docker and environment variables, see the [sidecar docs](https://typedgraph.org/docs.html#sidecar).

## Development

```text
packages/core     edge parser, graph model, schemas, styles, openCypher engine, embeddings (no Obsidian APIs)
packages/plugin   the Obsidian plugin
packages/sidecar  headless REST + MCP service, LadybugDB mirror, vector index, conformance suite
site/             the website and live demo (GitHub Pages)
lat.md/           architecture and test specs (lat.md)
action/check/     the GitHub Action
openspec/         specs and archived changes (OpenSpec)
```

```bash
npm install
npm run verify                      # typecheck + tests + lat check
OBSIGRAPH_OUT="<vault>/.obsidian/plugins/typed-graph" npm run build   # build the plugin into a vault
npm run site:build && npx serve site                                 # preview the website
```

How to propose a change, what every pull request must pass and how to release: [CONTRIBUTING.md](CONTRIBUTING.md).

### Releasing

`npm run version:bump -- 0.5.0`, a `CHANGELOG.md` section, then `git push --atomic origin main 0.5.0` (tags have no `v`). The **Release plugin** workflow attaches `main.js`, `manifest.json` and `styles.css` to the GitHub release. Publishing the CLI to npm and moving the action's `v1` tag are manual: see [CONTRIBUTING.md](CONTRIBUTING.md#releasing).

### Submitting to the Obsidian community directory

Obsidian takes submissions through its web directory, not through pull requests. `community-plugins.json` in `obsidianmd/obsidian-releases` is only a mirror of it.

1. Sign in at [community.obsidian.md](https://community.obsidian.md) with your Obsidian account, and link your GitHub account to prove you own the repo.
2. Add the plugin from the `Volland/typedgraph` repository. The directory reads `README.md`, `LICENSE` and the root `manifest.json`, and installs from the GitHub release tagged with the manifest version.
3. An automated review runs. To fix anything it reports, update the repo and publish a new release with a higher version (`npm run version:bump`, then push the tag).

## License

[MIT](LICENSE) © Volodymyr Pavlyshyn. Not affiliated with Obsidian or LadybugDB.
