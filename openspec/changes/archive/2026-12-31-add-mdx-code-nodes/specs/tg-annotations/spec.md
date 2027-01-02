## ADDED Requirements

### Requirement: Edge source in MDX pages
In an `.mdx` file an annotation SHALL attach to the section, element or export that starts right below its comment, with at most three blank lines and any other comments between; else to the innermost part around it; else to the file, without a warning.

#### Scenario: Comment above a heading
- **WHEN** `{/* @tg: implements:: [[reqs#Lockout]] */}` stands above `## Sign in`
- **THEN** the edge source is the section `Login#Sign in`

#### Scenario: Comment inside a part
- **WHEN** the comment stands in the text of a section or inside an element with an `id`
- **THEN** the edge source is the innermost of them

#### Scenario: Comment before the first heading
- **WHEN** the comment stands above the introduction of a page, before any heading
- **THEN** the edge source is the file and no warning is recorded
