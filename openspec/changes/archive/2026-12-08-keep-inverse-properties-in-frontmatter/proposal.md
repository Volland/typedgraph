## Why

Frontmatter edges can carry properties now (add-frontmatter-edge-properties), but the inverse-edge maintainer still writes a missing end into frontmatter as a plain link and drops the edge's properties. A pair with a frontmatter end and differing properties is passed over without a word, so ends written as plain links by earlier versions never get their properties.

## What Changes

- **Properties kept.** With frontmatter placement, a missing end that has properties is written as a frontmatter edge mapping, `{hasEmployee: "[[Ada]]", role: engineer}`, with the target under `_` when a property has the edge's name. An end without properties stays a quoted link.
- **Any existing shape.** The end is added to whatever the property holds: nothing, a link, a block or flow list, or a single mapping, which becomes the first list item.
- **Mismatches fixed in frontmatter too.** When the end that loses a property mismatch is a frontmatter entry, that entry is rewritten in place, in the shape a missing end would be written, keeping a pinned `id`. An entry that lists several links, or one that cannot be found, is reported as a skip instead.
- **Comments kept.** Adding or rewriting a frontmatter end keeps the YAML comments around it and on the keys it rewrites.

## Capabilities

### Modified Capabilities
- `schema-notes`: Maintain inverse edges.

## Impact

- `packages/core/src/schema/maintain.ts`: the frontmatter edit carries the link and properties; `addFrontmatterEdge` writes the mapping; `rewriteFrontmatterEdge` finds a losing frontmatter entry and rewrites it with the host's YAML parser (`Graph#yamlParser`).
- The plugin's and the VS Code extension's placement descriptions.
