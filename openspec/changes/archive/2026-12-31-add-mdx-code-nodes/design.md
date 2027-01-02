# Design

## Decisions

- **Parts are symbols.** Sections, elements with an `id` and exports come from the reader that already converts MDX, so ids equal section and element ids.
- **Below first, then around.** A comment above a heading means that heading, as above a function; elsewhere a page has a clear enclosing part, so nothing falls back to the file with a warning.
- **One node for an annotated note.** Two nodes for one path would split its edges. The note keeps its properties and gains the label `CodeFile`; edges from its annotations are marked, so the ontology check tells them from edge lines.

## Risks

- A comment that ends a section attaches to the heading below it. The documentation says so.
- A renamed heading or `id` breaks links to the part; `tg check` reports them.
