## MODIFIED Requirements

### Requirement: TGS 0.7 published
The specification SHALL have been published as TGS 0.7, with 0.6 archived unchanged, and SHALL keep 0.7 unchanged in the archive. 0.7 adds the keys `is` and `abstract` (section 4.10), labels that include supertypes, and the inheritance diagnostics. It also adds `inverseEdge` to edge type declarations (a name, or a mapping with `name`, `uri`, `visualization` and `description`), the canonical edge view, the `inverse-conflict`, `inverse-mismatch` and `invalid-name` diagnostics, the `invalid-name` report for edge type and inverse names an edge line cannot carry, and the `tgs:inverseEdge` blank node. Its JSON Schema SHALL accept the new keys, the namespace SHALL document `tgs:abstract`, and every 0.6 note SHALL be a valid 0.7 note.

#### Scenario: Published 0.7 with type inheritance
- **WHEN** the spec folder is read
- **THEN** `archive/v0.7/SPEC.md` is version 0.7 with section 4.10 Inheritance
- **AND** its JSON Schema `$id` is `https://typedgraph.org/spec/tgs/v0.7/tgs.schema.json` and accepts `is` and `abstract`
- **AND** `archive/v0.6/` keeps 0.6, whose JSON Schema rejects those keys

#### Scenario: 0.6 note under 0.7
- **WHEN** a 0.7 reader reads a 0.6 schema note whose edge type names an edge line can carry
- **THEN** it reads the same declarations with no new diagnostics
