## 1. Astro

- [x] 1.1 Move the pages to `site/src/pages/` and the assets to `site/public/`, add `site/astro.config.mjs`, and let `npm run site:build` produce `site/dist/`; compare the output with the former site
- [x] 1.2 Publish `site/dist/` in `.github/workflows/pages.yml`; `@tg: implements:: [[openspec:website#One build for the website]]` and `[[openspec:website#Addresses stay]]`
- [x] 1.3 Make `site/` the workspace package `@typedgraph/site` with its own scripts and dependencies; the root `package.json` keeps `site` wrapper scripts
- [x] 1.4 Build the website without publishing it for pull requests that change what it is made from; `@tg: implements:: [[openspec:website#One build for the website]]`
- [x] 1.4 Pack the ontology downloads in an Astro content loader instead of a script, and let Astro reuse what has not changed; `@tg: implements:: [[openspec:ontology-gallery#Gallery downloads]]`

## 2. Markdown sources

- [x] 2.1 Shared layout with header, navigation and footer; `@tg: implements:: [[openspec:website#One frame for every page]]`
- [x] 2.2 Articles and guides rendered by Astro from frontmatter; remove `site/build-articles.mjs` and its output
- [x] 2.3 Convert the blog posts, legal pages and other text pages that exist only as HTML, and `docs.html`, to Markdown with unchanged text
- [x] 2.4 Fix mistakes in the content found on the way, in separate commits
- [x] 2.5 Turn the remaining HTML pages into Astro pages in the shared layout, with a layout for pages with a hero
- [x] 2.6 Make the list on `blog.html` from the articles' frontmatter; `@tg: implements:: [[openspec:website#Blog list from the articles]]`

## 3. Documentation pages

- [x] 3.1 Split the documentation into topic pages with unchanged anchors, and the overview; `@tg: implements:: [[openspec:website#Documentation split into pages]]`
- [x] 3.2 Sidebar, breadcrumb, previous and next links, folded page list on phones; `@tg: implements:: [[openspec:website#Documentation navigation]]`
- [x] 3.3 Sub-pages that fold in the sidebar, with one section per command below *Commands*; `@tg: implements:: [[openspec:website#Documentation navigation]]`
- [x] 3.4 Link from the end of each topic page to its source on GitHub; `@tg: implements:: [[openspec:website#Documentation navigation]]`

## 4. Old links

- [x] 4.1 Forward the former anchors from `docs.html`; `@tg: implements:: [[openspec:website#Old documentation links forward]]`

## 5. Links in the repository

- [x] 5.1 Point links in the site, READMEs, articles, demo vault, CLI templates and lat.md to the new pages; `@tg: implements:: [[openspec:website#Links reach their target]]`
- [x] 5.2 Link between the documentation's Markdown files by file name, so the links work on GitHub too; `@tg: implements:: [[openspec:website#Links reach their target]]`

## 6. Search

- [x] 6.1 Section index, ranking and the search field with keyboard control; `@tg: implements:: [[openspec:website#Documentation search]]`

## 7. Page contents on phones

- [x] 7.1 Floating "On this page" button with the list of sections; `@tg: implements:: [[openspec:website#Page contents on phones]]`

## 8. Code blocks

- [x] 8.1 Syntax highlighting, and file names on top of the blocks in the documentation; `@tg: implements:: [[openspec:website#Readable code blocks]]`
- [x] 8.2 The same highlighting on Astro pages, with terminal sessions; `@tg: implements:: [[openspec:website#Readable code blocks]]`
- [x] 8.3 A button that copies the code of a block; `@tg: implements:: [[openspec:website#Readable code blocks]]`

## 9. Command help

- [x] 9.1 Make the help of each command on the pages below *Commands* from the command line's own declarations, with a section for every command and sub-command; `@tg: implements:: [[openspec:website#Command help from the command line]]`
- [x] 9.2 Lay the help out with the usage first, one list of arguments and options, folded exit codes with their names, the colors of the command line, and links from the usage to each description, which also mark its name under the mouse

## 10. Query cheat sheet

- [x] 10.1 Make the query cheat sheet from `docs/query-cheatsheet/cheatsheet.md`, with the width of each box from its heading; `@tg: implements:: [[openspec:website#Query cheat sheet from Markdown]]`
- [x] 10.2 Give table columns that hold only code a background

## 11. Missing addresses

- [x] 11.1 Add `404.html`, a page that fills the screen with the colors of the logo, with the search and the website as a small graph; `@tg: implements:: [[openspec:website#Page for missing addresses]]`

## 12. Tests and records

Written along with each step above.

- [x] 12.1 A test for every scenario in `site/test/`, each with `@tg: verifies::` and an `@lat:` reference to a section in `lat.md/tests/website.md`
- [x] 12.2 Record the decisions and the constraints of the design in `lat.md/` as typed sections, and update [[publishing#Website]] with `website` in its `openspec:` frontmatter
- [x] 12.3 Run `tg check`, `lat check`, `tg ontology check` and `tg trace website --gaps`, and close every gap
