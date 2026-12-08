## MODIFIED Requirements

### Requirement: Unknown type names
When the schema notes declare at least one type, the system SHALL report `unknown-type` as a warning for each type name that no schema declares under `schemas` and that is named by an edge type's `from` or `to`, by the targets of a type's `edges` entry, by an element's `type` (nested elements included), or by a note's `type`, once per note and name. Abstract types and supertypes SHALL count as declared, and so SHALL the built-in types `Section`, `CodeFile` and `CodeSymbol`, the labels tg gives the nodes it makes itself; the built-in types SHALL NOT count as declaring a type for the condition above. The unknown name SHALL be kept in the declaration and as the note's label. Schema notes that declare only edge types SHALL report no `unknown-type`.

#### Scenario: Typo in an edge endpoint
- **WHEN** an edge type declares `to: [Person, Persn]` and only `Person` and `Company` are declared
- **THEN** `unknown-type` is reported at that schema note for `Persn`, and the edge type still accepts a `Person` target

#### Scenario: Note of an undeclared type
- **WHEN** a note declares `type: [Person, Robot]` and `Robot` is not declared
- **THEN** `unknown-type` is reported for that note, and the `Person` schema still applies to it

#### Scenario: Edge types only
- **WHEN** the schema notes declare only the edge type `cites` from `Paper` to `Paper`, and a note has `type: Paper`
- **THEN** no `unknown-type` is reported

#### Scenario: Built-in node types
- **WHEN** a type's edge rule targets `Section`, an element's `type` is `CodeSymbol`, an edge type's `from` is `[CodeSymbol, CodeFile]`, and a note is typed `[Decision, Section]`, with none of the three declared
- **THEN** no `unknown-type` is reported
