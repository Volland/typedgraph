# Spec Delta

## ADDED Requirements

### Requirement: MDX notes
The CLI SHALL read an `.mdx` file as a note when a `notes` entry that ends in `.mdx` matches it; a folder or another glob SHALL NOT add it, and a `!` entry of any form SHALL take it out. It SHALL be read as a Markdown note is: one node per file, with its frontmatter, sections, links and typed edge lines, in every command that reads notes. `.mdx` files in the docs folder SHALL NOT be read as sections.

#### Scenario: MDX page is a note
- **WHEN** `notes` lists `docs/**/*.{md,mdx}` and `docs/setup.mdx` has `type: Guide`, a heading and the line `- explains:: [[limits]]`
- **THEN** `tg cypher` returns the page as a `Guide` with its `explains` edge, and `tg section`, `tg locate` and `tg search` find its section

#### Scenario: MDX needs its own entry
- **WHEN** `notes` is `["docs/**"]`, and then `["docs/**/*.{adoc,md,mdx}"]`
- **THEN** the first reads the `.md` and `.adoc` files below `docs/`, and only the second reads the `.mdx` files too

#### Scenario: MDX in the docs folder
- **WHEN** an `.mdx` file stands in the docs folder
- **THEN** `tg check` reports it as not Markdown

#### Scenario: MDX page with code annotations
- **WHEN** an `.mdx` file holds `{/* @tg: implements:: [[openspec:auth#Login]] */}`, whether or not it is a note
- **THEN** the annotation is read as in any code file, and a `{/* @tg: {audience: admins} */}` comment is reported as no broken edge

### Requirement: Links to MDX notes
A link without an extension SHALL find an `.mdx` note; when `.md` and `.mdx` notes of that name exist in one folder, a wiki link SHALL be ambiguous. A link that ends in `.md` SHALL find the `.mdx` note of that name when no `.md` note matches.

#### Scenario: Links reach an MDX page
- **WHEN** a note links `[[setup]]`, `[Setup](./setup)` or `[Setup](./setup.mdx)` and only `docs/setup.mdx` matches
- **THEN** each link ends at `docs/setup.mdx`

#### Scenario: Same name as Markdown and MDX
- **WHEN** `docs/setup.md` and `docs/setup.mdx` both exist and a note links `[[setup]]`
- **THEN** `tg check` reports the ambiguous link, and `[[setup.mdx]]` ends at the MDX page

### Requirement: MDX syntax in notes
The CLI SHALL leave ESM blocks, JSX tags with their attributes, and expressions out of what it reads from an `.mdx` note, so that none of them makes a heading, an edge, a link or a property, and SHALL report findings at the line in the file. Markdown between JSX tags SHALL be read at any indentation.

#### Scenario: JavaScript makes no findings
- **WHEN** an MDX page holds heading-like, link-like and edge-like text in an `export`, a multi-line JSX attribute, an expression and a comment
- **THEN** the page has no section, link or edge from them

#### Scenario: Markdown inside components
- **WHEN** a heading and an edge line stand indented between `<TabItem>` and `</TabItem>`
- **THEN** the heading is a section and the edge line an edge, at their lines in the file

### Requirement: Edge properties and comments in MDX notes
A property block after an edge SHALL be read when its braces are escaped as `\{` and `\}`; when they are not, the edge SHALL be read without properties and `tg check` SHALL warn. A `{/* @tg: … */}` comment SHALL be read as the HTML comment `<!-- @tg: … -->` is read in a Markdown note. An edge in such a comment SHALL be in the graph once, also when the page is scanned for code annotations.

#### Scenario: Escaped property block
- **WHEN** an MDX page has `- explains:: [[limits]] \{since: "2.3"\}`
- **THEN** the edge has the property `since` with the value `2.3`

#### Scenario: Unescaped property block
- **WHEN** an MDX page has `- explains:: [[limits]] {since: "2.3"}`
- **THEN** the edge has no properties and `tg check` warns at that line how to write them

#### Scenario: MDX comment form
- **WHEN** an MDX page has `{/* @tg: {audience: admins} */}`
- **THEN** its readers get `<!-- @tg: {audience: admins} -->` on the same line, and other MDX comments are left out

#### Scenario: Edge in a comment
- **WHEN** an MDX note has `{/* @tg: explains:: [[limits]] */}`
- **THEN** `tg cypher` has one such edge, with and without `--code`, and `tg check` reports a missing target once
