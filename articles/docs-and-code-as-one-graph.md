---
page: blog-tg-cli
pageTitle: "tg: Docs and Code as One Graph"
description: "tg is a command line for developers: check, search and query a lat.md documentation folder, link code to docs with typed annotations, and give coding agents the result over MCP."
date: "4 October 2026"
summary: "A CLI that checks design docs against code, links functions to docs with typed edges, queries both with Cypher and sets up coding agents safely."
tags: [Developers]
order: 3
next: "Next: [tg and lat.md: what is the same, what differs →](blog-tg-vs-lat-md.html)"
---
# tg: your docs and your code as one typed graph

*Design notes drift from code because nothing connects them. `tg` is a command line that keeps a folder of Markdown design docs honest against the source, lets code point back at the docs with typed edges, and hands the result to coding agents.*

## Why a CLI, when this site is about Obsidian

Typed Graph started as an Obsidian plugin. The same model, notes as nodes and typed signed links as edges, turned out to fit a developer's `lat.md/` folder just as well: a set of cross-linked Markdown files that describe what a project does and why. [lat.md](tg-and-lat-md-compared.md) is an existing tool for that format. `tg` reads the same folder, gives the same verdicts, and adds the graph.

You can use it without Obsidian, in a terminal or in CI. In Obsidian the plugin reads the same folder in place.

## 1. A lat.md folder, checked

A `lat.md/` folder holds ordinary Markdown. Sections link to each other and to code with wiki links, and every section starts with a one-sentence overview:

```
## Token expiry

Tokens past their expiry timestamp are rejected with 401, even if
otherwise valid. Implemented by [[src/auth.ts#verifyToken]];
see also [[security#Session lifetime]].
```

`tg check` validates all of it:

- every `[[link]]` reaches a section, or an existing source file and symbol (`file#Class#method`)
- every section has a leading paragraph of at most 250 characters
- every folder has an index file listing its children
- files marked `require-code-mention: true` have a code reference for every leaf section, which is how test specs are kept covered

It exits 1 when anything is wrong, so it works as a CI gate and as a hook that stops an agent from finishing with stale docs.

## 2. Code that points back

A comment links code to the docs that describe it:

```ts
// @lat: [[auth#Token expiry]]
export function verifyToken(token: string) { /* ... */ }
```

That is a plain reference. With `@tg:` the link carries a type, a sign and properties, using the same edge syntax as notes:

```ts
// @tg: implements:: [[auth#Token expiry]] {since: 2}
export function verifyToken(token: string) { /* ... */ }

// @tg: -contradicts:: [[design#Stateless sessions]]
function legacySessionCheck() { /* ... */ }
```

The edge starts at the declaration that follows the comment, so it names the function, not the file. If nothing follows within three lines, the edge falls back to the file and `tg check` warns. A bare `@tg: [[x]]` means exactly what `@lat:` means, and projects that use `@lat:` need no changes.

## 3. Ask the graph

Sections and, when you ask for them, code symbols are nodes in one property graph. `tg cypher` runs read-only openCypher over it, with the same engine the plugin uses:

```bash
tg cypher --code annotated "
  MATCH (c:CodeSymbol)-[r:implements]->(s:Section)
  RETURN c.path, c.symbol, s.title"

tg cypher "MATCH (s:Section)
           OPTIONAL MATCH (a)-[r:references]->(s)
           WITH s, count(r) AS n WHERE n = 0
           RETURN s.section LIMIT 20"
```

The first lists which functions implement which design sections. The second finds sections that nothing links to. Code nodes are derived in memory from your annotations and never written to disk: by default only annotated symbols and what they point at appear, and `--code all` adds every symbol.

## 4. Search that works on a fresh clone

`tg search` ranks sections with a lexical index over title, overview and body. It needs no model, no key and no network, so it works in a new checkout and inside a hook. If you want semantic matches, point it at Ollama or any OpenAI-compatible endpoint with `TG_EMBED_PROVIDER` or a key, and it fuses both rankings. If the provider is down, you still get lexical results and a note.

## 5. Agents get the picture first

`tg init` sets a project up for Claude Code, Codex, Cursor, GitHub Copilot, OpenCode, Kilo Code, Pi or any agent that reads `AGENTS.md`. In a terminal it asks which agents you use and what to set up, then writes and lists the files; `--dry-run` prints the diff instead.

```
$ tg init --agent claude
  + created CLAUDE.md               (instruction block: search first, check last)
  + created .claude/settings.json   (UserPromptSubmit and Stop hooks)
  + created .mcp.json               (the tg MCP server)
  + created .claude/skills/tg-docs/SKILL.md
  + created .claude/skills/tg-graph/SKILL.md
  ...
Wrote 17 files.
```

Once applied, the prompt hook reminds the agent to search before it works and expands any `[[refs]]` in your prompt. The stop hook blocks the agent from finishing when `tg check` fails or when it changed a lot of code without touching `lat.md/`. Hooks never fail the agent: on any internal error they exit 0.

`tg mcp` serves eight tools to MCP clients: `tg_locate`, `tg_section`, `tg_search`, `tg_expand`, `tg_check`, `tg_refs`, `tg_cypher` and `tg_edges`. The two bundled skills teach an agent how to maintain the docs and how to query the graph.

## 6. Obsidian, both ways

- **In place.** Obsidian cannot follow `[[file#Heading#Sub]]`. With the plugin, clicking such a link in a `lat.md/` folder opens the section, and broken links show up in the plugin's diagnostics. Your files are never rewritten.
- **Code in the graph.** Turn on *Code in the graph* in settings, or use the dropdown in the Graph view, and annotated symbols appear next to your notes. The plugin only reads source files.
- **Export.** `tg export ./out --vault ~/vault` projects vault notes into a lat.md folder so other tools can use them. Typed edges become plain links, property blocks are dropped, and a loss report says how much. It is deliberately lossy and does not promise a round trip.
- **Import.** `tg import ../project/lat.md` copies a folder into a vault, or mounts it with `--mount`, and never touches the source.

## What it is not

- **Not a parser for every language.** Symbols come from small regex finders for TypeScript and JavaScript (including `.mts` and `.cjs`), Python, Go, Rust and C. They are fast and have no native dependencies, but a grammar-based parser is more precise. When a file looks unbalanced, or a class body sits on one line, `tg` answers "cannot tell" instead of reporting a false error.
- **Young.** The CLI is new in 0.5. The format is not: `tg check` is tested against the reference [lat.md](tg-and-lat-md-compared.md) on this repository, a seeded project and a snapshot of the upstream project, and reports the same findings.

## Try it

The CLI is [`@typedgraph/cli` on npm](https://www.npmjs.com/package/@typedgraph/cli).

```bash
npm install -g @typedgraph/cli
cd your-project
tg init          # pick your agents; it writes the setup
tg check
tg search "how are tokens validated"
```

The full command reference is in the [docs](docs/cli.html#cli). If you already use lat.md, read [how `tg` compares](tg-and-lat-md-compared.md) first.
