## Why

In code and AsciiDoc an edge stands in an `@tg:` comment that readers of the page do not see. In Markdown the same comment is ignored without a word, so a page written for people who do not know the graph has to show its edge lines.

## What Changes

- **Edges in comments.** `<!-- @tg: type:: [[Target]] {…} -->` in Markdown is an edge, with the syntax and the owner of a visible edge line in its place. A comment holds one edge or one per line.
- **Checks.** `tg check` follows the links of these edges in docs and notes.
- **Requirement text.** The comments stay out of the text of requirements and elements.
- **Writing.** `tg unlink` removes such an edge and leaves no broken comment behind.

Out of scope: edges that start at a requirement or scenario of a spec file outside an element, which visible edge lines cannot express either; `tg link` writing comments into Markdown.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `edge-parsing`: edges in `@tg:` comments.
- `tg-write`: removing such an edge.

## Impact

- Adds [[openspec:edge-parsing#Edges in tg comments]] and [[openspec:tg-write#Unlink in a comment]].
- lat.md sections: `edge-syntax#Edges in comments`, `tests/edge-parsing`, `tests/tg-write`.
- `packages/core`: `parseEdges`, the docs and spec parsers. `packages/cli`: `tg unlink`.
