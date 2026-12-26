---
type: Scenario
openspec: [tg-cli]
lat:
  require-code-mention: true
---
# Markdown Notes Tests

Test specifications for Markdown files outside the docs folder that the CLI reads through the `notes` setting. See [[cli#Markdown notes]].

## Typed note with properties

Each matched Markdown file is one node with its frontmatter as labels and properties, and a clean project passes `tg check` without a warning.

## Folders and exclusions

An entry may be a folder, `!` takes a folder back out, and docs, schema notes and templates are never notes.

## Links between notes and docs

Typed edges connect notes to notes, notes to docs sections and docs sections to notes.

## Docs names win

A note named like a docs file does not make docs links ambiguous.

## Findings in notes

Links to nothing are warnings, invalid frontmatter is an error, and ontology findings name the line in the note.

## Entries that match nothing

`tg check` warns when the entries match no file, so a wrong path is not mistaken for a clean graph.

## Lookup

`tg section`, `locate`, `search` and `context` reach notes, also one without headings.
