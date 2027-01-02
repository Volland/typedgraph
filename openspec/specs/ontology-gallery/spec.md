# ontology-gallery Specification

## Purpose
Ships ready-made Typed Graph ontologies (`zettelkasten`, `library`, `manuscript`, `techbook`, `code`, `requirements`, `team`, `agents`, `okf`, `schema` and the shared `core`) as plain Markdown vaults that load on their own, compose with each other and are offered for download on the website.

## Requirements

### Requirement: Each ontology stands alone
Every ontology in `ontologies/`, except `builtin`, which describes tg's own node types and is not part of the gallery, SHALL read without schema diagnostics, SHALL validate its own example notes without diagnostics, SHALL pass the TGS JSON Schema and SHALL export to SHACL, and `core` SHALL declare only the edge types several ontologies share.

#### Scenario: Ontology checked alone
- **WHEN** the `library` ontology's `Types/` and `Examples/` are loaded with `core`
- **THEN** there are no diagnostics and the SHACL export succeeds

### Requirement: Ontologies compose
Each type and edge type SHALL be declared by exactly one ontology; an ontology that needs another's types SHALL build on it (listed in `ontologies/requires.json`, shipped in its download) instead of declaring them again, and a type that other ontologies build on SHALL leave its outgoing `edges` open so their edge types can start at it. All ontologies placed in one schema folder SHALL produce no diagnostics, with a combined type count equal to the sum of the parts, and declaring a shared edge type a second time outside `core` SHALL be reported as a duplicate declaration.

#### Scenario: All composed
- **WHEN** every ontology is placed in one schema folder with a note labelled by two ontologies at once
- **THEN** no diagnostic is reported and the type count is the sum of each ontology's types

#### Scenario: Clash without core
- **WHEN** a second note declares an edge type that `core` declares
- **THEN** it is reported as a duplicate declaration

### Requirement: Mixins bridge ontologies
A mixin type that allows an edge to a type from another ontology SHALL grant that edge to notes labelled with both types, and the edge SHALL be reported as not allowed on notes without the mixin.

#### Scenario: Edge granted by mixin
- **WHEN** a mixin `Traceable` allows `fulfills: Requirement` and an agents-ontology note typed `[Prompt, Traceable]` has `fulfills:: [[Tokens expire after 15 minutes]]` to a requirements-ontology note
- **THEN** no diagnostic is reported, while the same note typed only `Prompt` is reported for a disallowed `fulfills` edge

### Requirement: Zettelkasten ontology
The Zettelkasten ontology SHALL give every note type a time-ordered `uid`, SHALL let permanent notes take an optional Luhmann id, SHALL give each note type a template that produces a valid note, and SHALL require a source on literature notes and highlights. Every note the website walkthrough names SHALL be an example note of the ontology appearing in one step only, and each step SHALL have text.

#### Scenario: Literature note without a source
- **WHEN** a `LiteratureNote` has no `cites` edge or a `Highlight` has no `highlighted_in` edge
- **THEN** each is reported as missing that required edge

#### Scenario: Walkthrough notes exist
- **WHEN** the walkthrough steps are checked against the examples
- **THEN** every named note exists in `ontologies/zettelkasten/Examples/` and appears in exactly one step

### Requirement: Manuscript ontology
The manuscript ontology SHALL type AsciiDoc chapters, parts and the master file and order them by their `include::` lines, SHALL require every review to name its reviewer, SHALL let a review name what it read apart from its comments, SHALL restrict review comment status, kind and severity to declared values, and SHALL give every type a template that produces a valid note, AsciiDoc for the manuscript, parts and chapters and Markdown otherwise.

#### Scenario: Review comment checked
- **WHEN** a `Review` has no `reviewed_by` edge and a `comments_on` edge with a status that is not declared
- **THEN** both are reported, while the example book reads in include order with no diagnostics

### Requirement: Technical book ontology
The techbook ontology SHALL build on `manuscript` and `zettelkasten`, SHALL type Markdown books and chapters as subtypes of `Manuscript` and `Chapter` with a workflow stage, gate result and overrides, SHALL let a thinking note grow into an idea, claim or chapter through the `BookSeed` label, SHALL tell agent reviewers from people, SHALL record the audience a review was read as, the origin of chapters and figures and the permission for borrowed material, SHALL accept a listing or example as evidence for a claim, and SHALL require every lesson to name the review it came from.

#### Scenario: From a note to a chapter
- **WHEN** the example book is queried through the `Chapter`, `PermanentNote` and `AgentReviewer` types
- **THEN** its chapters come back in reading order with their stage, the permanent note leads to the chapter it grew into, and the lesson leads to the agent whose review taught it

#### Scenario: Unsettled work of an editor
- **WHEN** the example book is asked for reviews without findings, unsettled major findings borrowed material without permission, exercises without a solution and the words to avoid
- **THEN** the clean technical review of chapter 1, the accepted finding in chapter 2 the figure with a requested permission and the avoided words of an idea come back, and no exercise does

### Requirement: OKF ontology exports conformant
The example notes of the `okf` ontology SHALL export as an Open Knowledge Format bundle that passes the conformance check, with typed edges kept as prose using bundle-absolute links.

#### Scenario: Export and check
- **WHEN** the `okf` examples are exported to an OKF bundle and checked
- **THEN** the check reports no errors and edge lines link with `/`-rooted paths

### Requirement: Gallery and tg share their files
The gallery's `core`, `code` and `team` schema notes and the code ontology's templates SHALL be byte-identical to the files `tg init` and `tg gen` write for the default schema folder, under the same names (`Types/core-types.md`, `Types/code-types.md`, `Types/team-types.md`), so copying a gallery ontology into a tg project replaces a file instead of declaring a name twice. Everything tg writes (the core, code, spec ontology for every framework and team schemas) SHALL compose with every gallery ontology with no diagnostic.

#### Scenario: Same bytes
- **WHEN** the gallery's `core/Types/core-types.md`, `code/Types/code-types.md`, `team/Types/team-types.md` and `code/Templates/*` are compared with the CLI's templates, their `{{schema-folder}}` and `{{templates-folder}}` placeholders filled with `Types/` and `Templates/`
- **THEN** they are identical

#### Scenario: Everything composes
- **WHEN** the core, code, spec and team schemas tg writes are placed in one schema folder with every gallery schema note
- **THEN** no diagnostic is reported, and a tg project with gallery types and sections labelled `[Person, Member]` and `[Agent, TeamAgent]` passes `tg ontology check`

### Requirement: Gallery downloads
The website build SHALL write one zip per ontology containing its `Types/`, `Examples/`, README, the shared `core-types.md` and the ontologies it builds on, an `all.zip` with every ontology composed into one vault, and each schema note as a single downloadable file.

#### Scenario: Per-ontology zip
- **WHEN** the gallery build runs
- **THEN** `site/ontologies/zettelkasten.zip` exists and contains `Types/core-types.md`, and `requirements.zip` also contains `Types/code-types.md`
