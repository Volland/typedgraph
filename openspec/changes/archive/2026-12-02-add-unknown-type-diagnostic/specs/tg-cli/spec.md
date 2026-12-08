## MODIFIED Requirements

### Requirement: Ontology check
`tg ontology check [--schema-folder Types] [--json]` SHALL report every typed edge in docs and in code annotations whose type the ontology does not declare, with the closest declared name as a suggestion; every edge whose source or target carries types and none of them is allowed by the edge type's `from` or `to`; every edge property the edge type does not declare or whose value is outside its allowed values; every `unknown-type` in the schema notes; and every doc file typed with a type the ontology does not declare, once per file and type, with the closest declared name as a suggestion. `references`, `contains` and edges written by `@lat:` comments SHALL NOT be reported. It SHALL exit 0 without findings and 1 with findings, and SHALL report nothing when the project declares no ontology.

#### Scenario: Unknown edge name
- **WHEN** a doc section contains `- motivatedBy:: [[constraints#GDPR]]`
- **THEN** `tg ontology check` reports `motivatedBy` as undeclared, suggests `motivated_by`, and exits 1

#### Scenario: Wrong endpoint type
- **WHEN** a section of a file typed `Concept` contains `- supersedes:: [[decisions#Old cache]]`
- **THEN** the check reports that `supersedes` does not allow a `Concept` source

#### Scenario: Clean ontology use
- **WHEN** every typed edge uses a declared type with allowed endpoints and properties
- **THEN** the check prints that the edges agree with the ontology and exits 0

#### Scenario: Unknown type
- **WHEN** a doc file is typed `Constriant` and the ontology declares `Constraint`, or an edge type's `to` names the undeclared `Decison`
- **THEN** the check reports each as an unknown type, suggests `Constraint` for the doc, and exits 1
