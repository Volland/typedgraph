# Proposal

## Why

The `notes` setting of `.tg/config.json` read only `.adoc` files. A project that listed Markdown globs, such as a book in `manuscript/**/*.md`, got an empty graph with no word about it: `tg check` passed and every query returned no rows.

## What Changes

- `notes` reads Markdown as well as AsciiDoc files, so notes outside the docs folder are typed nodes with their properties, as in a vault.
- An entry may name a folder, and `!` takes files or folders back out.
- Links resolve between notes, and between notes and docs sections, in both directions. A name used in the docs folder stays the docs folder's.
- `tg ontology check` covers notes, AsciiDoc ones included.
- `tg check` warns about links from Markdown notes to nothing, and when the entries match no file.

## Capabilities

### New Capabilities

### Modified Capabilities
- `tg-cli`: adds Markdown notes outside the docs folder.
- `asciidoc-notes`: the CLI notes entries may be folders.

## Impact

`packages/core` (section index, graph), `packages/cli` (project, check, ontology check, context, help), `spec/tg-config.schema.json`. An existing entry without an extension, such as `book/**`, now also reads the Markdown files there, and `tg ontology check` may report findings in `.adoc` notes it did not look at before.
