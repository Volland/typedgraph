## MODIFIED Requirements

### Requirement: Maintain inverse edges
The system SHALL offer to write the missing end of each inverse or symmetric edge into the Markdown note at its other end, with the edge's properties, under a configurable heading (default `Relations`, created when missing), at the end of the note, or in its frontmatter, as chosen at run time. In frontmatter, an end without properties SHALL be a quoted link, and an end with properties a mapping with the target under the edge name, or under `_` when a property has that name, and its properties as the other keys; it SHALL be added to whatever the frontmatter property already holds (nothing, a link, a block or flow list, or a single mapping). A source of truth is either `declared`, the end written with the declared name, or `last-edited`, the end in the more recently modified note. Two sources of truth SHALL be chosen independently. When the two ends differ in properties, the end chosen by `propertyWinner` SHALL keep its properties and the other end's property block SHALL be rewritten; when the losing end is an entry of a frontmatter property, that entry SHALL be rewritten in place in the shape a missing end would be written, keeping a pinned `id`, and when it cannot be rewritten on its own (its entry lists several links, or it is not found) the pair SHALL be reported and neither end rewritten. `deletionWinner` is `keep`, `declared` or `last-edited`. With `declared` or `last-edited`, deletions are mirrored: a lone end that this source of truth finds left over SHALL be removed instead of completed, under `declared` an end written with the inverse name, and under `last-edited` an end whose other note was modified after its own. With the default `keep`, nothing SHALL be removed. Edits to frontmatter SHALL keep its YAML comments: those outside the entry written where they are, and in a rewritten entry each key's comments with that key, the comments of keys that are gone as comment lines. A frontmatter property written as a flow collection over several lines SHALL be reported and left alone. Written lines SHALL carry no marker. One run SHALL leave the vault consistent, applying every rewrite it plans, several in one frontmatter property included, so that a second run with the same options and no edits in between changes nothing.

#### Scenario: Missing end written under a heading
- **WHEN** Ada writes `worksAt:: [[Acme]] {role: engineer}` and Acme's note has no `hasEmployee` line
- **THEN** `- hasEmployee:: [[Ada]] {role: engineer}` is added under `## Relations` in Acme's note, and a second run changes nothing

#### Scenario: Placement chosen at run time
- **WHEN** the placement is `end` or `frontmatter`
- **THEN** the line is appended at the end of the note, or `hasEmployee: "[[Ada]]"` is added to its frontmatter

#### Scenario: Properties written in frontmatter
- **WHEN** the placement is `frontmatter`, Ada writes `worksAt:: [[Acme]] {role: engineer}` and Acme's frontmatter has `hasEmployee: "[[Bo]]"`
- **THEN** Acme's frontmatter becomes a list of `"[[Bo]]"` and the mapping `{hasEmployee: "[[Ada]]", role: engineer}`, and a second run changes nothing

#### Scenario: Frontmatter end rewritten
- **WHEN** Ada writes `worksAt:: [[Acme]] {role: engineer}`, Acme's frontmatter has `hasEmployee: "[[Ada]]"` and `propertyWinner` is `declared`
- **THEN** Acme's entry becomes `hasEmployee: {hasEmployee: "[[Ada]]", role: engineer}`, the rest of its frontmatter is unchanged, and a second run changes nothing

#### Scenario: Comments kept in frontmatter
- **WHEN** Acme's frontmatter has `hasEmployee:` with the item `- "[[Ada]]"  # since the merger`, a comment line above it, and Ada writes `worksAt:: [[Acme]] {role: engineer}`
- **THEN** the item becomes `- hasEmployee: "[[Ada]]"  # since the merger` with `role: engineer` below it, and the comment line above it stays

#### Scenario: One run reaches a consistent vault
- **WHEN** Acme's frontmatter has `hasEmployee: ["[[Ada]]", "[[Bo]]"]` and Ada and Bo both write `worksAt:: [[Acme]]` with properties
- **THEN** one run rewrites both entries, and a second run with the same options changes nothing

#### Scenario: Frontmatter end shared with other links
- **WHEN** Ada writes `worksAt:: [[Acme]] {role: engineer}` and Acme's frontmatter has `hasEmployee: {hasEmployee: ["[[Ada]]", "[[Bo]]"], role: cto}`
- **THEN** the sync reports a skip at Acme and changes neither note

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
