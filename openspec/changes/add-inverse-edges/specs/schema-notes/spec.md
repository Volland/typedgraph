## ADDED Requirements

### Requirement: Inverse edge declarations
An edge type declaration MAY name its reverse direction with `inverseEdge`: an edge type name, or a mapping with `name` and optional `uri` (IRI or CURIE of the inverse direction), `visualization` (alias `style`, for edges written with the inverse name; attributes it leaves out come from the edge type's) and `description`. The name form is short for a mapping with only `name`. An edge written with that name from B to A SHALL be the declared edge from A to B, with the same properties. An `inverseEdge` equal to the declaring edge type's own name SHALL make the edge type symmetric: an edge from A to B also holds from B to A. An inverse name that is also declared as an edge type repeating it (`from` and `to` swapped, the same properties, no other inverse) SHALL be reported as `inverse-duplicate`, and that declaration SHALL be ignored. An inverse name declared as a different edge type, or one that two edge types share, SHALL be reported as `inverse-conflict`, and that `inverseEdge` SHALL be ignored. An `inverseEdge` that is neither a name nor a mapping with a `name` SHALL be reported as `invalid-declaration`. Edge type names (the keys under `edgeTypes`) and inverse names that are not names an edge line can carry (a letter or `_`, then letters, digits, `_` or `-`) SHALL be reported as `invalid-name`, and the edge type and its inverse SHALL still be read, because edge notes and frontmatter edges can carry such names.

#### Scenario: Inverse name declared
- **WHEN** a schema note declares `worksAt: {from: Person, to: Company, inverseEdge: hasEmployee}`
- **THEN** `hasEmployee` is the inverse name of `worksAt`, and `hasEmployee` is not an edge type of its own

#### Scenario: Inverse with its own uri and visualization
- **WHEN** `works_at` declares `inverseEdge: {name: has_employee, uri: "schema:employee", visualization: {line: dashed}}` and its own `visualization: {color: "#0ea5e9"}`
- **THEN** `has_employee` has the uri `schema:employee`, and edges written as `has_employee` are drawn dashed in `#0ea5e9`

#### Scenario: Names an edge line cannot carry
- **WHEN** an inverse name or an edge type name starts with, ends with or contains `:`, `/` or `.`, or starts with `-`, such as `schema:employee`, `has.part`, `a/b` or `-x`
- **THEN** reading does not fail, `invalid-name` is reported for that name, and the edge type, its inverse and the rest of the note are still read; names such as `x-` and `a-b` raise nothing, and `x-:: [[Acme]]` is an edge of type `x-`

#### Scenario: Symmetric edge type declared
- **WHEN** a schema note declares `friendsWith: {inverseEdge: friendsWith}`
- **THEN** `friendsWith` is symmetric, and a `uri`, `visualization` or `description` in a mapping form of its `inverseEdge` is reported as `invalid-declaration` and ignored

#### Scenario: Inverse name declared twice
- **WHEN** `has_part` declares `inverseEdge: part_of` and `part_of` is declared as an edge type with other properties
- **THEN** an `inverse-conflict` diagnostic names both, and `has_part` has no inverse

#### Scenario: Inverse name declared again the same way
- **WHEN** `has_part: {from: Whole, to: Part, inverseEdge: part_of}` is declared and `part_of: {from: Part, to: Whole}` is declared with the same properties
- **THEN** an `inverse-duplicate` diagnostic is reported, the `part_of` declaration is ignored, and `part_of` stays the inverse of `has_part`

### Requirement: Edges read from either end
An edge SHALL have a name at each end. At its declared source the name is its type. At its declared target the name is the inverse name, or the type for a symmetric edge type. An edge whose type has no inverse SHALL have a name only at its source.

#### Scenario: Name from each end
- **WHEN** Ada worksAt Acme is read from Acme
- **THEN** its name there is `hasEmployee`

### Requirement: Inverse edge validation
Validation SHALL check endpoints, edge properties and edge counts on the canonical edges (see [[openspec:graph-model#Canonical edge view]]), and a type's `required` and `many` edge rules SHALL count the edges of a node by the names they have at that node. A type's rule for an inverse name SHALL constrain the other end of the edge. Which names a note may write SHALL be checked on the edges as written. When the two written ends of one edge differ in a property, or one end asserts the edge while the other denies it, validation SHALL report `inverse-mismatch` at the second end. An edge of an inverse or symmetric type written at one end only SHALL be reported as `missing-inverse` at that end, except for edges in edge notes, self-loops and edges to stubs.

#### Scenario: Other end satisfies a required edge
- **WHEN** Person requires `worksAt` and only Acme's note writes `hasEmployee:: [[Ada]]`
- **THEN** Ada has no `missing-edge` diagnostic

#### Scenario: Ends disagree
- **WHEN** Ada writes `worksAt:: [[Acme]] {role: engineer}` and Acme writes `hasEmployee:: [[Ada]] {role: manager}`
- **THEN** one `inverse-mismatch` diagnostic is reported at Acme's line, naming `role`

#### Scenario: Endpoints checked in the declared direction
- **WHEN** a Company writes `hasEmployee:: [[Globex]]` and Globex is a Company
- **THEN** `wrong-source-type` reports that `worksAt` starts at Person

#### Scenario: Lone end reported
- **WHEN** Ada writes `worksAt:: [[Acme]]` and Acme's note has no `hasEmployee:: [[Ada]]`
- **THEN** `missing-inverse` is reported at Ada's line

### Requirement: Maintain inverse edges
The system SHALL offer to write the missing end of each inverse or symmetric edge into the Markdown note at its other end, with the edge's properties, under a configurable heading (default `Relations`, created when missing), at the end of the note, or as a frontmatter link (without properties), as chosen at run time. A source of truth is either `declared`, the end written with the declared name, or `last-edited`, the end in the more recently modified note. Two sources of truth SHALL be chosen independently. When the two ends differ in properties, the end chosen by `propertyWinner` SHALL keep its properties and the other end's property block SHALL be rewritten. `deletionWinner` is `keep`, `declared` or `last-edited`. With `declared` or `last-edited`, deletions are mirrored: a lone end that this source of truth finds left over SHALL be removed instead of completed, under `declared` an end written with the inverse name, and under `last-edited` an end whose other note was modified after its own. With the default `keep`, nothing SHALL be removed. Written lines SHALL carry no marker, and a run on a consistent vault SHALL change nothing.

#### Scenario: Missing end written under a heading
- **WHEN** Ada writes `worksAt:: [[Acme]] {role: engineer}` and Acme's note has no `hasEmployee` line
- **THEN** `- hasEmployee:: [[Ada]] {role: engineer}` is added under `## Relations` in Acme's note, and a second run changes nothing

#### Scenario: Placement chosen at run time
- **WHEN** the placement is `end` or `frontmatter`
- **THEN** the line is appended at the end of the note, or `hasEmployee: "[[Ada]]"` is added to its frontmatter

#### Scenario: Declared direction wins
- **WHEN** Ada writes `{role: engineer}` and Acme writes `{role: manager}` and `propertyWinner` is `declared`
- **THEN** Acme's line is rewritten to `{role: engineer}`

#### Scenario: Last edited wins
- **WHEN** the same mismatch is synced with `propertyWinner` `last-edited` and Acme's note is newer
- **THEN** Ada's line is rewritten to `{role: manager}`

#### Scenario: Deletion mirrored
- **WHEN** Acme writes `hasEmployee:: [[Ada]]`, Ada's note no longer has `worksAt:: [[Acme]]`, and `deletionWinner` is `declared`
- **THEN** Acme's line is removed

#### Scenario: Sources of truth chosen separately
- **WHEN** `propertyWinner` is `last-edited` and `deletionWinner` is `declared`
- **THEN** mismatched properties follow the newer note while lone ends are judged by the declared side
