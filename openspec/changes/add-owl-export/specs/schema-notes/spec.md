## MODIFIED Requirements

### Requirement: Identifiers
The system SHALL accept an optional `uri` on types, properties and edge types as a full IRI or a CURIE, SHALL know the prefixes `rdf`, `rdfs`, `xsd`, `sh`, `owl`, `schema`, `foaf` and `tgs`, SHALL read additional prefixes from a top-level `prefixes:` mapping in any schema note, and SHALL report a CURIE whose prefix is unknown.

#### Scenario: CURIE expanded
- **WHEN** `Company` declares `uri: schema:Organization`
- **THEN** its identifier is `https://schema.org/Organization`

#### Scenario: Built-in owl prefix
- **WHEN** `Entity` declares `uri: owl:Thing` and no schema note declares prefix `owl`
- **THEN** its identifier is `http://www.w3.org/2002/07/owl#Thing` and no diagnostic is reported

#### Scenario: Unknown prefix
- **WHEN** a type declares `uri: ex:Thing` and no schema note defines prefix `ex`
- **THEN** a diagnostic names the type and the prefix
