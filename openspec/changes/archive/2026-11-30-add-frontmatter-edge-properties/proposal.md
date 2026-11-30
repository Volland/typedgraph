## Why

Frontmatter edges turn `requirement: "[[Login]]"` into an edge, but they cannot carry properties, so a relation with a role, a date or a list of related notes has to be written in the body. Notes whose relations live in the Properties panel or in Bases lose those properties.

## What Changes

- **Edge mappings.** A mapping in a frontmatter edge property, or in its list, is an edge with properties: its target is under the key named like the edge type, and every other key is an edge property. `extends: [{extends: "[[Typed Links in Practice]]", adds: ["[[Graph Databases]]"]}]` reads as `extends:: [[Typed Links in Practice]] {adds: ["[[Graph Databases]]"]}`.
- **`_` target key.** `_` names the target too and wins over the type-named key, which then is an ordinary property, for a property that shares the edge type's name.
- **Shorthand.** A single mapping stands in for a one-item list.
- **Several targets.** A target key may list several links, one edge each, sharing the properties.
- **Findings.** A target key without a link, and a mapping-valued property, give `edge-syntax` findings. A mapping with neither key is ordinary data and gives nothing.

## Capabilities

### Modified Capabilities
- `edge-parsing`: frontmatter link edges may carry properties.

## Impact

- `packages/core/src/edges/parse.ts`: `frontmatterEdges` takes a diagnostics list and reads mappings through `frontmatterEdgeEntry`.
- `packages/core/src/graph/graph.ts`: frontmatter edge findings join the note's diagnostics.
- Docs: `lat.md/edge-syntax.md`, the example vault's guide and `Types/Relations.md`.
