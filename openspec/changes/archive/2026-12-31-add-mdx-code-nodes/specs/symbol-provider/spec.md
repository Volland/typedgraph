## ADDED Requirements

### Requirement: MDX page parts
For an `.mdx` file the system SHALL return as symbols its sections, named by their heading path and reaching to the next heading of their level; the JSX elements that start a line and have a plain string `id`, named `^id`; and what its `export` blocks declare. Headings and tags inside code, expressions and comments SHALL be no symbols.

#### Scenario: Parts of a page
- **WHEN** an MDX page holds `## Sign in` below `# Login`, `<Form id="form">` and `export function Demo()`
- **THEN** the symbols `Login`, `Login#Sign in`, `^form` and `Demo` are returned with their line ranges
