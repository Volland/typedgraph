## ADDED Requirements

### Requirement: Annotated MDX notes behind a role
A role that hides an `.mdx` note SHALL hide its parts and the annotations in it too, although the page is also a code node. A page that is no note SHALL stay visible as code.

#### Scenario: Hidden page with annotations
- **WHEN** a role excludes `Guide`, and a `Guide` page has an annotated section that implements a visible requirement
- **THEN** queries, references and context for that requirement name neither the page nor the section

## MODIFIED Requirements

### Requirement: Code stays visible
Code files and symbols SHALL always be visible to a role, except an `.mdx` page that is a note, since roles choose which intent is shown and not which code can be read.

#### Scenario: Selecting intent only
- **WHEN** a role selects only Constraints
- **THEN** code nodes are not counted as hidden
