## ADDED Requirements

### Requirement: Edges in tg comments
Edge lines in an HTML comment that starts a line and opens with `@tg:` SHALL be read like edge lines in its place, with the same source, so an edge need not show in rendered Markdown. The comment MAY hold several edge lines, one per line. `tg check` SHALL check their targets in docs and notes. The comment SHALL NOT be part of a requirement's or element's text. Other text in the comment SHALL make no edge, and neither SHALL a comment inside fenced code or any other comment.

#### Scenario: Hidden edge
- **WHEN** a section has the comment `<!-- @tg: motivated_by:: [[constraints#Session limit]] {since: "2.3"} -->`
- **THEN** the section has a `motivated_by` edge to that section with the property

#### Scenario: Several hidden edges
- **WHEN** a comment opens with `@tg:` and holds two edge lines on lines of their own
- **THEN** both are edges, each with its own line

#### Scenario: Hidden edge in an element
- **WHEN** such a comment stands inside an element with an `id`
- **THEN** its edge starts at the element, in docs and in spec files

#### Scenario: Hidden link to nothing
- **WHEN** a hidden edge in a lat.md section names a section that does not exist
- **THEN** `tg check` reports a broken link at its line

#### Scenario: Comments without edges
- **WHEN** an edge line stands in a comment without `@tg:`, or in an `@tg:` comment inside fenced code
- **THEN** it is no edge

#### Scenario: Comment in a requirement
- **WHEN** a requirement in a spec file has an `@tg:` comment with an edge line above its text
- **THEN** the requirement's text is the same as without the comment
