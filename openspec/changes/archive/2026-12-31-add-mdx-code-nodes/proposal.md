# Proposal

## Why

An `@tg:` comment in an MDX page belongs to the whole page, and the page has no node in the graph. So nobody can say that one section or component of a page implements a requirement, or query it.

## What Changes

- A comment above a section, a component with an `id` or an `export` attaches its edges to that part; a comment inside one attaches to it.
- Annotated pages and their annotated parts are nodes in `tg cypher`. A page that is also a note stays one node.
- `[[docs/login.mdx#^form]]` and `[[docs/login.mdx#Demo]]` are links to code that `tg check` verifies.
- `tg link` and `tg unlink` write and remove `{/* @tg: … */}` in pages.
- A role that hides a page hides its parts too.

## Capabilities

### New Capabilities

### Modified Capabilities
- `symbol-provider`: finds the parts of an MDX page.
- `tg-annotations`: attaches annotations to them.
- `code-layer`: gives pages and parts nodes.
- `tg-write`: writes MDX comments.
- `tg-roles`: hides the parts of a hidden page.

## Impact

`packages/core` (symbols, annotations, code layer, roles) and `packages/cli` (write, context, checks, roles). The code layers of the Obsidian plugin and VS Code read `.mdx` annotations too, since they share the symbol finder; neither reads `.mdx` as notes. `lat check` does not know `.mdx` as a source extension.

Binds: [[mdx#MDX parts as code]], [[cli#Code files]].
