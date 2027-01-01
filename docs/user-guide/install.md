---
description: "Obsidian, VS Code and a first typed edge."
icon: download
---
# Install and quick start

*Install Typed Graph in Obsidian or VS Code, then write a first typed edge and query it.*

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
   ````markdown title="Queries/Who knows whom.md"
   ```graph-query
   MATCH (a:Person)-[r:knows]->(b)
   RETURN a, r, b
   ```
   ````
4. Open the explorer with *Typed Graph: Open graph view* or the ribbon icon.
