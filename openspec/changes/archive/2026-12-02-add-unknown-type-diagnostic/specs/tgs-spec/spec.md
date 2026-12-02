## ADDED Requirements

### Requirement: TGS 0.8 draft
The specification SHALL be drafted as TGS 0.8, with 0.7 archived unchanged in `archive/v0.7/`. 0.8 adds no key; it adds the `unknown-type` diagnostic (section 9) and conformance example 11. The JSON Schema `$id` SHALL name 0.8, the site builder SHALL publish 0.8, and every 0.7 note SHALL be a valid 0.8 note.

#### Scenario: Draft 0.8 with unknown-type
- **WHEN** the spec folder is read
- **THEN** `SPEC.md` is the 0.8 draft and lists `unknown-type` among the diagnostics
- **AND** its JSON Schema `$id` is `https://typedgraph.org/spec/tgs/v0.8/tgs.schema.json`
- **AND** `archive/v0.7/` keeps 0.7, without `unknown-type`, and its conformance examples read the same declarations under 0.8
- **AND** the site builder publishes 0.8
