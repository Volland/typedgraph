---
type: SchemaType
name: Decision
description: A choice that was made, with its reason and the alternatives rejected. An ADR is one.
note: Types/code-types.md
openEdges: false
aliases: [ADR]
---
The code ontology's `Decision`, as the schema graph has it: the node a decision note gets an `instance_of` edge to.

## Holds

- declared_by:: [[code-types]]
- has_property:: [[Decision status]] {order: 1}
- has_element:: [[Decision option]] {order: 1}
- allows_edge:: [[Decision may be motivated_by]] {order: 1}
