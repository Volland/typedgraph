# Spec Delta

## MODIFIED Requirements

### Requirement: Link resolution across formats
A bare link target SHALL resolve to a note with either the `.md` or `.adoc` extension. When both exist, the link SHALL be reported as ambiguous and left unresolved; a target with an explicit extension SHALL resolve to that file only, except that a `.md` target with no such file may find an `.mdx` note ([[openspec:tg-cli#Links to MDX notes]]).

#### Scenario: Markdown note links a chapter
- **WHEN** `Concepts/Metagraph.md` has `appears_in:: [[ch03]]` and only `book/ch03.adoc` matches
- **THEN** the edge targets `book/ch03.adoc`

#### Scenario: Ambiguous target
- **WHEN** both `Metagraph.md` and `Metagraph.adoc` exist and a note links `[[Metagraph]]`
- **THEN** `tg check` reports the ambiguous link and no edge to either file is created

#### Scenario: Explicit extension
- **WHEN** both exist and a note links `[[Metagraph.adoc]]`
- **THEN** the edge targets `Metagraph.adoc`
