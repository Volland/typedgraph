# Proposal

## Why

Documentation sites built with Docusaurus, Starlight, Mintlify or Nextra are often written in MDX. `tg` skips those files without a word: no `notes` entry can read them, so queries and checks miss part of the site.

## What Changes

- `notes` reads `.mdx` files when an entry ends in `.mdx`, such as `docs/**/*.{md,mdx}`: frontmatter, headings, links and typed edge lines work as in a Markdown note, in every command that reads notes.
- `import` and `export` blocks, JSX tags and `{expressions}` are left out, so they never make a heading, an edge, a link or a property. Markdown between tags is read.
- MDX reads `{…}` as JavaScript, so edge properties are written with escaped braces: `- rel:: [[X]] \{since: "2.3"\}`. Unescaped ones are reported.
- The MDX comment `{/* @tg: … */}` stands for the HTML comment `<!-- @tg: … -->` wherever tg reads the latter.
- A link without an extension finds an `.mdx` page.
- A folder in `notes` still stands for its `.md` and `.adoc` files only.
- `.mdx` files are still scanned for code annotations, also when they are notes.

## Capabilities

### New Capabilities

### Modified Capabilities
- `tg-cli`: adds MDX notes and the MDX syntax they may hold.
- `asciidoc-notes`: a link that ends in `.md` may find an `.mdx` page.
- `tg-roles`: a component that links a hidden note is redacted, as an HTML link is.

## Impact

`packages/core` (note reader, link resolver, section index, search), `packages/cli` (project, checks, roles, impact, review), `spec/tg-config.schema.json`. Existing configs read the same files as before. The docs folder stays Markdown-only, and the Obsidian plugin, the VS Code extension and the sidecar do not index `.mdx`.

Binds: [[cli#Markdown notes]], [[cli#Compatibility contract]], [[openspec:tg-cli#Markdown notes outside the docs folder]].
