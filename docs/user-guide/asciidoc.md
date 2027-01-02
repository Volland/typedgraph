---
description: "Typed notes in .adoc files."
icon: file-text
---
# AsciiDoc notes {#asciidoc}

*Use AsciiDoc files as notes, with the same typed links and properties as Markdown.*

An `.adoc` file is a note like a Markdown one. Everything the graph reads hides in a comment or a header attribute, so Asciidoctor renders the file exactly as it would without it.

```asciidoc title="Notes/Metagraphs.adoc"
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

A link without an extension matches `.md` and `.adoc` notes; when both exist it is reported as ambiguous. Obsidian, VS Code and the sidecar index `.adoc` files by default (a setting turns it off); `tg` reads the files matched by `notes` in `.tg/config.json`, for example `{ "notes": ["book", "!book/drafts"] }` (a folder or a glob; Markdown files are read too). `tg init` proposes entries for the `.adoc` files it finds. The OKF export skips AsciiDoc notes. Details are in [TGS 0.3](https://typedgraph.org/spec/tgs/v0.3/#2-1-asciidoc-notes).
