## ADDED Requirements

### Requirement: Frontmatter edge properties
The system SHALL, when the frontmatter edges option is on, read a mapping that is a frontmatter property's value, or an item of its list, as edges with properties. The mapping's `_` key, or when it has none the key named like the property, SHALL hold the target link or a list of target links, each giving one edge with sign +1, line 0 and no source heading. Every other key SHALL be an edge property of each of those edges, with links in values kept as text. A mapping with neither key SHALL yield nothing and no finding. A target key without a link SHALL yield no edge and an `edge-syntax` finding; a property whose value is a mapping SHALL be dropped with an `edge-syntax` finding.

#### Scenario: List of edge mappings
- **WHEN** a note has `extends:` listing `{extends: "[[Typed Links in Practice]]", adds: ["[[Graph Databases]]", "[[Information Retrieval]]"]}`, `{extends: "[[Property Graphs 101]]", section: 2}` and `"[[Plain Link]]"`
- **THEN** it has an `extends` edge to `Typed Links in Practice` with `adds` holding both links, one to `Property Graphs 101` with `section: 2`, and one to `Plain Link` with no properties

#### Scenario: Underscore target key
- **WHEN** a `works_at` mapping is `{_: "[[Initech]]", works_at: remote}`
- **THEN** the edge goes to `Initech` and has the property `works_at: remote`

#### Scenario: Single mapping shorthand
- **WHEN** a note has `extends: {extends: "[[Typed Links in Practice]]", adds: ["[[Graph Databases]]"]}`
- **THEN** it has one `extends` edge to `Typed Links in Practice` with that `adds` property

#### Scenario: Several targets
- **WHEN** a `works_at` mapping is `{works_at: ["[[Acme]]", "[[Initech]]"], role: engineer}`
- **THEN** there are two edges, to `Acme` and to `Initech`, each with `role: engineer`

#### Scenario: Malformed mappings
- **WHEN** `works_at` lists `{role: engineer}`, `{works_at: Acme}` and `{_: "[[Acme]]", role: {title: engineer}, since: 2020}`
- **THEN** the first yields nothing, the second an `edge-syntax` finding and no edge, and the third an edge to `Acme` with only `since` and an `edge-syntax` finding for `role`

#### Scenario: Same as the inline form
- **WHEN** a note has `works_at: [{works_at: "[[Acme]]", role: engineer, since: 2020, id: bob-acme}]`
- **THEN** its graph edges equal those of the body line `works_at:: [[Acme]] {role: engineer, since: 2020, id: "bob-acme"}`

## MODIFIED Requirements

### Requirement: Frontmatter link edges
The system SHALL, when the frontmatter edges option is on, turn each wikilink or markdown link in a frontmatter property value, or in a list of values, into an edge from the note to the link target, typed by the property name, with sign +1 and no source heading; a plain link SHALL carry no properties. It SHALL ignore values without links, empty `[[]]` placeholders and the properties `tags`, `aliases`, `cssclasses`, `type` and `types`. The option SHALL be off by default. These edges SHALL be added to the edges written in the note body, SHALL follow edits to the note, and SHALL be checked by schema edge declarations like any other edge.

#### Scenario: Single and list values
- **WHEN** the option is on and a note has `requirement: "[[Login]]"` and `topics: ["[[Security]]", "[[Auth]]"]`
- **THEN** the note has one `requirement` edge to `Login` and two `topics` edges, to `Security` and to `Auth`

#### Scenario: Alias, subpath and markdown links
- **WHEN** a property value is `[[Security|sec]]`, `[[Auth#Flow]]` or `[Docs](docs/Guide.md)`
- **THEN** the edges record alias `sec`, subpath `Flow` and the vault path of `docs/Guide.md` respectively

#### Scenario: Values without links and skipped properties
- **WHEN** a note has `owner: bob`, `estimate: 3`, `feature: "[[]]"`, `tags: ["[[x]]"]` and `type: "[[Task]]"`
- **THEN** it has no frontmatter edges

#### Scenario: Off by default
- **WHEN** the option is not set and a note has `requirement: "[[Login]]"`
- **THEN** the graph has no `requirement` edge

#### Scenario: Alongside body edges
- **WHEN** a note has `related: "[[A]]"` in frontmatter and `related:: [[A]]` in its body
- **THEN** the graph has both edges, with distinct IDs

#### Scenario: Follows note edits
- **WHEN** a note's `requirement` property changes from `[[Ghost]]` to `[[Other]]`, or is removed
- **THEN** the edge to `Ghost` is replaced by an edge to `Other`, or removed, and the `Ghost` stub disappears

#### Scenario: Schema checks apply
- **WHEN** the option is on, `requirement` is declared as an edge type from `Task` to `Requirement`, and a Task's `requirement` property links to a Bug
- **THEN** validation reports a wrong-target-type finding at that note, and reports none when the option is off
