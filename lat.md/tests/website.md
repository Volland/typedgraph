---
type: Scenario
lat:
  require-code-mention: true
---
# Website Tests

Test specifications for the built website. `site/test/` builds it once into `site/dist/` and checks the result. See [[website-build]].

## Former pages exist

Every address in `site/test/former-pages.json`, the pages published before Astro, is a file in the build.

## Nothing from other origins

No page loads a script, style sheet, icon, image or video from another origin.

## Pull request that changes the website

The Pages workflow has the same paths for pull requests as for pushes, they include every folder the website is made from, and its upload and deployment skip pull requests.

## Same frame on every page

Every page but `404.html` has the same navigation and footer links, each page in the navigation marks its own entry, and no page source brings a header, footer or `<head>` of its own.

## Missing address in a folder

Opened as `docs/cli/edgs.html`, `404.html` names that address, and its style, logo, links and search results are files of the website. It has no navigation or footer, and search engines are asked not to list it.

## Article from Markdown

Every article that names a `page` in its frontmatter has that page, with its title, description and heading, and its links to other articles lead to pages instead of `.md` files.

## Blog lists every article

`blog.html` has one card for each published article that is no guide, with its heading, date, tags and summary, newest first. Every card leads to an existing page.

## Ontology downloads

The build has a zip for each ontology with the shared core and what it builds on, `all.zip` with the examples of every ontology, and each schema note as a file with the bytes of its source.

## Unchanged downloads are kept

After an edit to one ontology, only its zip and those that hold its files are packed again. The download of a removed ontology goes away.

## Unpublished article

An article without a `page`, such as `articles/intent-graph-not-generated.md`, appears on no page.

## No section lost

Every anchor in `site/src/former-docs-anchors.json`, the headings of the former single `docs.html`, is on exactly one page below `docs/`.

## Overview lists every page

`docs.html` links every topic page with a description, each topic with an icon, in the groups of the sidebar, and `docs/` leads to it.

## Current page marked

On `docs/edges.html` the sidebar marks that page alone and lists its sections; the breadcrumb names its group, and the links lead to the pages before and after it.

## Sidebar keeps its place

After scrolling the sidebar, a followed link is as high as before, although the sections above it are gone. One that is out of view is scrolled into it, and an unscrolled sidebar stores nothing.

## Edit link

Every topic page and sub-page links to its own Markdown file in GitHub's editor, right above the previous and next links, and that file exists in the repository.

## Sub-pages

On `docs/cli/check.html` the sidebar shows the sub-pages of *Commands* and marks that one, and the breadcrumb leads to *Commands*. On `docs/edges.html` they are folded until the button is pressed.

On `docs/cli/topics/theming.html` two levels are unfolded and in the breadcrumb.

## Old link to a section

The script in `docs.html` sends every former anchor to the page that has it, for example `docs.html#roles` to `docs/roles.html#roles`.

## Unknown anchor

Without an anchor, or with one the former page never had, `docs.html` stays open.

## Links inside the site

Every link between built pages leads to a file in the build and, with an anchor, to an element with that id. Links to `trace/` are left out, because the workflow adds it later.

## Documentation read on GitHub

Links in `docs/user-guide/` and the query cheat sheet to each other and to articles name Markdown files that exist, and the built pages link to the matching pages instead.

## Links from the repository

READMEs, articles, templates and the demo vault name no anchor on `docs.html`, and every anchor they name on a page below `docs/` exists.

## Width from the heading

Each `##` section of `cheatsheet.md` is a box on the page, in the same order and with the width its heading's class says, and the links at the top lead to the boxes.

## Section without a width

A section of the cheat sheet with neither `.full-width` nor `.half-width`, or with both, makes the build fail with its title.

## Colors in running text

On the cheat sheet, variables, parameters, strings and functions have the same color in a table as in a block, also inside `{path: {{path}}}` and `tg cypher "…"`. Paths and plain names have none.

## Columns of code

The cells of *Variable*, *Becomes* and *Label* are marked as code and those of *Notes* and *Properties* are not. *Parameter* is marked too, although one cell says "any `$<name>`"; the name there, the labels and the properties have the color of names.

## Find a section

A search for `edge` lists the sections with that word in the title first and marks it in every excerpt. In a built page, `/` focuses the field, the arrow keys move, Enter opens the selected section and Esc closes the list.

## No match

A query without results says so and suggests trying a command or a type name.

## Query stays in the browser

Focusing the field and typing two queries makes one request, for the index, which holds neither query.

## Jump to a section

On `docs/edges.html` the button opens a list with the page and its sections, and the section being read is marked there and in the sidebar and named on the button. Choosing one leads to its anchor and closes the list, as do Esc and a tap outside.

## Unpinned button

Unpinning on `docs/edges.html` takes effect once the list closes and holds on `docs/queries.html`, opened with the same storage. Pinning again there clears the stored choice.

## Reduced motion

In the style sheet the rules for narrow screens with reduced motion take the button out of sticky position and hide the pin, and no part of the button has a transition.

## Wide screen

Without the rules for narrow screens the button is not displayed. A page without sections has none.

## Edge lines in color

On `docs/edges.html` the edge type, a negative edge, a link, a property name, a number and a text each have their color, the code's text is unchanged, and the style sheet defines every color for light and dark.

## Terminal sessions in color

On `agents.html` and `index.html` the commands after `$`, a query that spans lines and the links in the output have their colors, while the rest of the output has none. Every block in another language than plain text is colored.

## File name on top

The blocks of `docs/edges.html` have their file names above the code, and the shell commands of `docs/sidecar.html` have none.

## Copy a code block

The button of a block with a file name copies the code alone and then says "Copied".

Of a terminal session it copies the commands, also those that go on over several lines, but no prompts and no output. Without access to the clipboard there are no buttons.

## Same text as tg help

The section of each command holds the arguments, options, exit codes and related commands that `tg help` prints for it, with their descriptions. Arguments are under *Options*, and exit codes have their names.

## Order of the parts

The section of `tg check` has its usage, summary and description first, then the hand-written text, *Options*, *See also* and *Exit codes*, which is folded and names each code.

## From the usage to an option

Every argument and option in a usage line links to a table row that exists. A click on one highlights its row, moves the focus there and ends the highlight of the row before.

## Mouse over an option

With the mouse over `--json` in the usage of `tg check`, only the name in the row of `--json` is marked, and no longer once the mouse leaves.

## Help topics as pages

*Configuration*, *Finding codes* and *Theming* hold the introduction and every row that `tg help config-file`, `tg help diagnostics` and `tg help themes` print, and the same example file. The sections of a topic are the sections of its page.

## Links to help topics

Each `tg help <topic>` that the help of a command names, and each such topic in the list of `tg help`, links to the page of that topic if it has one.

## Exit codes on Commands

*Exit codes* on *Commands* lists each exit code of `tg` with its name and meaning, unfolded. A `tg-exit-codes` block with another code makes the build fail.

## Commands in tables

Each command in the table on *Commands* is marked as a command, and a command among other text in a table, as on *Agent writes*, is not. The style sheet has a color for commands and for finding codes.

## Every command documented

The commands the CLI declares and the `tg-help` blocks on *Commands* and its sub-pages are the same list, without repeats.

## Unknown command

A `tg-help` block with a command or sub-command that `tg` does not have makes the build fail with its name.
