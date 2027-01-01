---
description: "Link source code to your specifications with short comments."
icon: code-xml
---
# Code annotations

*Say in a comment which decision or requirement a piece of code implements, and query code and docs together.*

## Annotations in code {#annotations}

Two comment forms link code to docs, in `//`, `#` and block comments:

```ts title="src/auth.ts"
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
