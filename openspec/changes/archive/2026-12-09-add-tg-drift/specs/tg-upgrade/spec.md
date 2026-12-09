## ADDED Requirements

### Requirement: Introduced edge properties
Ontology enrichment SHALL add to a shared edge type in the project's `Types/code-types.md` each property a newer tg lists as introduced on it (`reviewed` on `implements`), with its declaration from the bundled ontology, when the project's declaration lacks it. No other property SHALL be added back.

#### Scenario: Reviewed added to implements
- **WHEN** the project's `implements` declares `since`, `confidence` and `note` but not `reviewed`
- **THEN** enrichment adds `reviewed` with its description, and a second enrichment adds nothing
