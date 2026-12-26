# Spec Delta

## ADDED Requirements

### Requirement: Markdown notes outside the docs folder
The CLI SHALL read the Markdown files matched by the `notes` entries of `.tg/config.json` as notes: one node per file, with its frontmatter as labels and properties and its typed edge lines and links as edges. An entry SHALL be a glob or a folder, an entry starting with `!` SHALL take files back out, and the last match SHALL win. Files in the docs, schema and templates folders SHALL NOT be notes.

#### Scenario: Typed note with properties
- **WHEN** `notes` lists `manuscript` and `manuscript/01-intro.md` has `type: Chapter` and `status: outline`
- **THEN** `MATCH (c:Chapter) RETURN c.status` returns `outline`

#### Scenario: Folder and exclusion
- **WHEN** `notes` is `["manuscript", "!manuscript/drafts"]`
- **THEN** every Markdown file below `manuscript/` is a note except those below `manuscript/drafts/`

#### Scenario: Links between notes and docs
- **WHEN** a note links `[[decisions#Short chapters]]` and a docs section links that note by its file name
- **THEN** both edges end at the existing section and note

#### Scenario: Docs names win
- **WHEN** a note and a docs file have the same name
- **THEN** a docs link by that name still resolves to the docs file and is not ambiguous

#### Scenario: Findings in notes
- **WHEN** a Markdown note has invalid frontmatter, links to nothing, or breaks the ontology
- **THEN** `tg check` reports the frontmatter as an error and the link as a warning, and `tg ontology check` reports the violation at its line

#### Scenario: Entries that match nothing
- **WHEN** the `notes` entries together match no file
- **THEN** `tg check` warns and names the entries
