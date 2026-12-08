## Why

Frontmatter edges can carry properties now (add-frontmatter-edge-properties), but the inverse-edge maintainer still writes a missing end into frontmatter as a plain link and drops the edge's properties. A pair with a frontmatter end and differing properties is passed over without a word.

## What Changes

- **Properties kept.** With frontmatter placement, a missing end that has properties is written as a frontmatter edge mapping, `{hasEmployee: "[[Ada]]", role: engineer}`, with the target under `_` when a property has the edge's name. An end without properties stays a quoted link.
- **Any existing shape.** The end is added to whatever the property holds: nothing, a link, a block or flow list, or a single mapping, which becomes the first list item.
- **Mismatches reported.** When either end of a pair is in frontmatter and their properties differ, the sync reports a skip; frontmatter is never rewritten.

## Capabilities

### Modified Capabilities
- `schema-notes`: Maintain inverse edges.

## Impact

- `packages/core/src/schema/maintain.ts`: the frontmatter edit carries the link and properties; `addFrontmatterEdge` writes the mapping.
- The plugin's and the VS Code extension's placement descriptions.
