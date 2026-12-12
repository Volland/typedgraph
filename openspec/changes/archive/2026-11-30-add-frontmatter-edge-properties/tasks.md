## 1. Core

- [x] 1.1 Read mappings in `frontmatterEdges` with `_` or the type-named key as target and the other keys as properties
- [x] 1.2 Report targets without links and mapping-valued properties as `edge-syntax` findings through the graph's diagnostics

## 2. Tests and docs

- [x] 2.1 Core tests for lists of mappings, `_`, the shorthand, several targets, findings and equality with the inline form
- [x] 2.2 Update `lat.md/edge-syntax.md`, `lat.md/tests/frontmatter-edges.md`, the example vault and the changelog
- [x] 2.3 `npm test` and `lat check` pass
