## MODIFIED Requirements

### Requirement: Export schemas as SHACL
The system SHALL export every type and edge type in the schema folder as one SHACL document in Turtle, from the CLI (`tg schema export <out.ttl> --format shacl [--vault dir] [--base iri]`) and from a plugin command, the output SHALL be deterministic so unchanged schemas produce byte-identical files, and the document SHALL declare the base prefix and only those other prefixes that its terms use.

#### Scenario: Export from the CLI
- **WHEN** the user runs `tg schema export shapes.ttl --format shacl` in a vault with `Person` and `Company` schemas
- **THEN** `shapes.ttl` contains one node shape per type and parses as valid Turtle

#### Scenario: Deterministic output
- **WHEN** the export runs twice without schema changes
- **THEN** both files are byte-identical

#### Scenario: Only used prefixes
- **WHEN** a vault declares prefix `ex` that no `uri` uses, and one type has `uri: schema:Person`
- **THEN** the document declares `schema`, `sh` and the other prefixes its terms use, and declares neither `ex` nor unused built-in prefixes such as `foaf` and `owl`

#### Scenario: Empty schema folder
- **WHEN** the vault has no schema notes
- **THEN** the export writes a document with only the base prefix and reports that no types were found
