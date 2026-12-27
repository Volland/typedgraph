# Built-in ontology

The node types and edge types of the section and code layers, written out as a schema note: `Section` for lat.md sections, `CodeFile` and `CodeSymbol` for the code layer, `Element` for element nodes, and the derived `contains` and `references` edges. It is a reference, not part of the gallery: it has no examples and is not packaged for download.

- **Types:** `Section`, `CodeFile`, `CodeSymbol`, `Element`, each with the properties tg sets on them; the ones tg always sets are required.
- **Edges:** `contains` (ends open), `references` (plain links, from any of the four).
- **Questions:** which symbols does a file hold? Which sections link to code without a typed edge?

```cypher
MATCH (s:Section)-[:references]->(c:CodeSymbol) RETURN s.section, c.path, c.symbol
```

tg counts these four types as declared without any schema (they never raise `unknown-type`), so a project does not need this file. Copy `Types/builtin-types.md` into your schema folder to see their properties in `tg ontology`, to export them with `tg schema export`, or to have notes you type `Section` by hand checked like tg's own. It composes with every gallery ontology: none of them declares these names.

Session nodes and the other edges tg derives, such as `links_to`, are not described here.

One thing changes when you copy it in. A typed section also has the `Section` label, and where two labels declare the same property the first declaration counts. So the optional `summary` of `Section`, or `title`, `description` and `text` of `Element`, can stand in for a required property of the same name on your own type, and a missing one is no longer reported.
