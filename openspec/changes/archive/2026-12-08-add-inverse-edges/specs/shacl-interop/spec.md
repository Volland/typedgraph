## ADDED Requirements

### Requirement: Inverse edges in SHACL
The SHACL export SHALL write an edge type's `inverseEdge` on its edge shape as `tgs:inverseEdge` with a blank node holding `sh:path` (the inverse's IRI: its `uri` expanded, else the base IRI plus its name), `sh:name` (the inverse name) and, when declared, `sh:description` and `tgs:visualization` (JSON). A type's edge rule for an inverse name SHALL use the inverse's IRI as its `sh:path`. The import SHALL read the blank node back, with `uri` derived from `sh:path` as for edge types, and SHALL read a plain string `tgs:inverseEdge` as the name alone, so that the round trip keeps the inverse.

#### Scenario: Inverse round trip
- **WHEN** `worksAt` declares `inverseEdge: hasEmployee` and the schema is exported and imported
- **THEN** the edge shape carries `tgs:inverseEdge [ sh:path :hasEmployee ; sh:name "hasEmployee" ]` and the imported `worksAt` has the same inverse

#### Scenario: Inverse with uri and visualization
- **WHEN** `works_at` declares `inverseEdge: {name: has_employee, uri: "ex:employee", visualization: {line: dashed}, description: ...}` and the schema is exported and imported
- **THEN** the blank node has `sh:path ex:employee`, the description and the visualization, a type rule for `has_employee` has `sh:path ex:employee`, and importing and exporting again gives the same Turtle
