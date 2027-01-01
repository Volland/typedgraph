---
description: "List and check the types of a project, and exchange them with RDF tools."
---
# Ontology

*See which types and edges a project has, and check that its docs use them.*

## tg ontology {#tg-ontology}

```tg-help
tg ontology
```

**Details**

Types come with their properties and allowed edges, and edge types with their endpoints and properties. Agents get the same from the MCP tool `tg_ontology`. To exchange an ontology with RDF tools, see [Export and import](../export.html#export).

### tg ontology check {#tg-ontology-check}

```tg-help
tg ontology check
```

**Details**

It reports typed edges whose name is not declared (with a suggestion), whose source or target type is not allowed, or whose properties are undeclared or out of range.

### tg ontology files {#tg-ontology-files}

```tg-help
tg ontology files
```

### tg ontology types {#tg-ontology-types}

```tg-help
tg ontology types
```

### tg ontology edgeTypes {#tg-ontology-edgetypes}

```tg-help
tg ontology edgeTypes
```

### tg ontology export {#tg-ontology-export}

```tg-help
tg ontology export
```

**Details**

The mapping to SHACL and OWL, and what each of them cannot express, is on [Export and import](../export.html#export).

### tg ontology import {#tg-ontology-import}

```tg-help
tg ontology import
```

**Details**

Notes that are already there keep everything but their schema keys. See [Export and import](../export.html#export) for what is read from files of other tools.
