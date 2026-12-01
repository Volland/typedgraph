## 1. Schema and canonical view

- [x] 1.1 Read `inverseEdge` on edge types; report `inverse-conflict` for declared or shared inverse names
- [x] 1.2 `edgeSemantics`, `canonicalView` with merging and `inverse-mismatch`, `edgesFrom`, `nameFrom`; `Graph.version` and `GraphView`
- [x] 1.3 `validateSchemas` on the canonical view; annotate with `@tg: implements:: [[openspec:schema-notes#Inverse edge validation]]`
- [x] 1.4 `tg ontology` lists inverses; `tg ontology check` accepts inverse names and reports `inverse-mismatch`
- [x] 1.5 Tests annotated with `@tg: verifies::` to `tests/inverse-edges`
- [x] 1.6 `inverse-duplicate` for a repeated inverse declaration, `missing-inverse` for lone ends, `inverse-conflict` an error in `tg validate`, SARIF rule texts
- [x] 1.7 `invalid-name` warning for edge type and inverse names an edge line cannot carry, from one shared `isEdgeTypeName`; the declarations are still read

## 2. Cypher

- [x] 2.1 `ExecOptions.schemas`: run on the canonical view; inverse names and symmetric types in relationship patterns
- [x] 2.2 Pass the ontology to the engine from `tg cypher`, the plugin and the sidecar
- [x] 2.3 A result notice for a directed pattern on a symmetric edge type

## 3. SHACL

- [x] 3.1 Export and import `tgs:inverseEdge`; round trip test

## 4. Displays

- [x] 4.1 VS Code backlinks name incoming edges from the note's side
- [x] 4.2 Type details show inverse names among outgoing and incoming edges

## 5. Spec and docs

- [x] 5.1 TGS 0.7 in `spec/tgs/` with 0.6 archived, JSON Schema, a conformance example
- [x] 5.2 lat.md sections and test specs; run `tg check`, `tg ontology check` and `tg trace --gaps`

## 6. Maintaining inverse edges

- [x] 6.1 `planInverseSync` and `applyInverseEdits` in core: add missing ends (heading, end or frontmatter), fix mismatches (`declared` or `last-edited`), mirror deletions on request
- [x] 6.2 `tg inverses [--write]` with `--placement`, `--heading`, `--property-winner` and `--deletion-winner keep|declared|last-edited`
- [x] 6.3 Obsidian plugin: a command and an on-save option, with the same choices as settings

## 7. The inverse as a declaration of its own

- [x] 7.1 Read `inverseEdge: {name, uri, visualization, description}`; report extras on a symmetric type and unknown keys; check the inverse's uri
- [x] 7.2 Style edges written with the inverse name by its visualization, falling back to the edge type's per attribute
- [x] 7.3 SHACL: `tgs:inverseEdge` blank node with `sh:path`, `sh:name`, `sh:description`, `tgs:visualization`; type rules use the inverse's IRI; import and note writer keep the mapping form
- [x] 7.4 TGS 0.7 text, JSON Schema, namespace term and example 09

## 8. VS Code

- [x] 8.1 Move `syncInverseEdges`, `OnSaveSync` and the summary message into core; the Obsidian plugin imports them
- [x] 8.2 VS Code commands "Write missing inverse edges in the vault" and "… of the current note", and the five `typegraph.inverseEdges.*` settings with the Obsidian defaults
- [x] 8.3 On-save sync that ignores the extension's own saves; edits through the editor; frontmatter links read as edges with frontmatter placement
