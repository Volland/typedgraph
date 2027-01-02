---
type: Scenario
openspec: [tg-cli]
lat:
  require-code-mention: true
---
# MDX Notes Tests

Test specifications for `.mdx` files the CLI reads through the `notes` setting. See [[mdx]].

## JavaScript is left out

Headings, links and edges written inside ESM, JSX attributes, expressions and comments are gone from the converted text, and every line keeps its number.

## Markdown inside components

Indented Markdown between tags is read as at the margin, code fences are kept, and text after a tag on its line starts no heading and no edge.

## Escaped braces and comments

Escaped braces lose their backslash, an `@tg:` comment takes the HTML form, and other comments go.

## Broken syntax

A brace or tag nothing closes stays as text, and an unbalanced `export` ends at the first blank line, so the rest of the page is still read.

## Links and extensions

The resolver finds `.mdx` for bare and `.md` targets, prefers an existing `.md` for a `.md` target, and reports two pages of one name in a folder.

## Typed page

An `.mdx` page is a node with its labels, properties and edges, found by locate, section, search and context, and a clean project has no warning.

## Links from Markdown and MDX

Wiki links and Markdown links, with and without an extension, end at the MDX page, and a pair with one name is ambiguous.

## Findings name the line

Unescaped properties, a broken link and an ontology finding are reported at their line in the `.mdx` file.

## Annotations in MDX

An `.mdx` file is scanned for annotations, also when it is a note; a property comment there is no broken edge.

## Edges in comments

An edge in an `@tg:` comment is in the graph once, with and without the code layer and with the page in or out of `code`, and a missing target is reported once.

## Not in the docs folder

An `.mdx` file in the docs folder is reported as not Markdown.

## Hidden links

A role that hides a note does not show its name in the section, search or context output of an MDX page that links it, also through a component such as `<Card href>`.
