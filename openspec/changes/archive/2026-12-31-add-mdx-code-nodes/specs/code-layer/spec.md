## ADDED Requirements

### Requirement: MDX pages in the code layer
The system SHALL represent an annotated `.mdx` page and its annotated parts as `CodeFile` and `CodeSymbol` nodes, with `contains` edges through every enclosing section. A page that is a note too SHALL be one node with the note's title, properties and types and the label `CodeFile`; links to its parts SHALL end at that node, and edge lines of the note SHALL NOT count as written by code. An edge in an `@tg:` comment of such a page SHALL be in the graph once: from the annotation when the code layer holds it, else from the note.

#### Scenario: Annotated page
- **WHEN** a page that is no note has an annotated section `Login#Sign in`
- **THEN** the graph has the page, `Login` and `Login#Sign in` connected by `contains` edges, and the `implements` edge starts at the section

#### Scenario: Annotated note
- **WHEN** the page is a `Guide` note
- **THEN** one node has the labels `Guide` and `CodeFile`, and `contains` the annotated section

#### Scenario: Annotated note without code
- **WHEN** the same note is queried with the code layer off
- **THEN** the `implements` edge of its comment starts at the note
