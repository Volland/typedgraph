## MODIFIED Requirements

### Requirement: Gallery downloads
The website build SHALL write one zip per ontology containing its `Types/`, `Examples/`, README, the shared `core-types.md` and the ontologies it builds on, an `all.zip` with every ontology composed into one vault, and each schema note as a single downloadable file.

#### Scenario: Per-ontology zip
- **WHEN** the gallery build runs
- **THEN** `site/public/ontologies/zettelkasten.zip` exists and contains `Types/core-types.md`, and `requirements.zip` also contains `Types/code-types.md`
