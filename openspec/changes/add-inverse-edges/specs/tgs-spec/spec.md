## ADDED Requirements

### Requirement: TGS 0.7 published
The specification SHALL publish TGS 0.7, adding `inverseEdge` to edge type declarations (a name, or a mapping with `name`, `uri`, `visualization` and `description`), the canonical edge view, the `inverse-conflict`, `inverse-mismatch` and `invalid-name` diagnostics, the `invalid-name` report for edge type and inverse names an edge line cannot carry, and the `tgs:inverseEdge` blank node. TGS 0.6 SHALL be archived unchanged, and every 0.6 note SHALL be a valid 0.7 note.

#### Scenario: 0.6 note under 0.7
- **WHEN** a 0.7 reader reads a 0.6 schema note whose edge type names an edge line can carry
- **THEN** it reads the same declarations with no new diagnostics
