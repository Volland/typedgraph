# Tasks

Each requirement's code carries `@tg: implements:: [[openspec:explorer#<Requirement>]]` and each scenario's test `@tg: verifies:: [[openspec:explorer#<Requirement>#<Scenario>]]`, with a test spec in `lat.md/tests/tg-explorer.md`. A group is done when `tg trace explorer` shows its requirements without gaps.

## 1. Package

- [x] 1.1 `packages/explorer` with TypeScript, esbuild for server and browser app, and root `typecheck` and `build:explorer` scripts; verify with `npm run typecheck` and a build
- [x] 1.2 Keep its version in step in `scripts/version-bump.mjs` and publish it in `release.yml`; verify that `npm pack` holds only the bundle, README and license

## 2. Model

- [x] 2.1 In `core`, derive a requirement's design intent and a section's requirements with how each was found; tests for Design intent links and Design doc pages
- [x] 2.2 Build the explorer model from `Project`: OpenSpec requirements, sections, links by place and totals; tests for Overview page against `tg trace --json`, Requirement list and Pending requirements
- [x] 2.3 Name search over the model; test for Explorer search

## 3. Server

- [x] 3.1 Command with `--host`, `--port` and `--dir`; tests for Start command, Port choice and Network exposure
- [x] 3.2 Host check, methods, served files and response headers; tests for Foreign requests refused, Read only and Served files
- [x] 3.3 Check for changed files, rebuild and change events; tests for Live files, including a rebuild that fails

## 4. Pages

- [x] 4.1 Addresses, top bar, list with filters and search; browser tests for Requirement list, Explorer search and Addressable pages
- [x] 4.2 Overview, requirement page and source view; browser tests for Requirement page, Links are not results and Source view
- [x] 4.3 Design doc pages and safe Markdown; tests for Design doc pages and Safe pages
- [x] 4.4 Colored code, Markdown view and linked words; tests for all three
- [x] 4.5 Phone layout, keyboard use and dark colors; browser tests at 390 pixels and screenshots of both schemes
- [x] 4.6 Drag handles for the list and the right pane, with widths kept in the browser and a double click for the default
- [x] 4.7 Tooltips from the labels of buttons, icons and handles in place of `title`, with the look of the filter's explanations

## 5. Docs and checks

- [x] 5.1 `lat.md/explorer.md` (`type: Decision`, `openspec: [explorer]`) with the decisions above as sections with typed edges, listed in `lat.md/lat.md`; update [[architecture#Monorepo layout]] and [[cli#Packaging]]
- [x] 5.2 Package README, a section in the root README and a CHANGELOG entry; verify the documented command from an `npm pack` file in a fresh folder
- [x] 5.3 Run the full test suite, `tg check`, `lat check`, `tg ontology check` and `tg trace explorer --gaps`, and close every gap

## 6. Changes from the mockup

- [x] 6.1 Icons for types, symbols, tests, options and the status; tests for Icons by kind and Live files
- [x] 6.2 Aligned lists, the text around a link, and "Alternatives"; tests for Design doc pages and Typed parts of a section
- [x] 6.3 Counts that explain themselves or lead to their part; browser tests for Requirement list and Requirement page

## 7. Terminal output

- [x] 7.1 Color the command's output like `astro dev`; tests for Colored output

## 8. Second round of changes from the mockup

- [x] 8.1 Previews of what a link leads to; tests for Link previews and for the text around a link
- [x] 8.2 Search in parts, by kind and by words for several kinds, and a button that empties it; tests for Explorer search
- [x] 8.3 Overview figures, filters and their hints, and scenarios by test; browser tests for Overview page, Requirement list and Requirement page
- [x] 8.4 Buttons that copy code and paths, and the explanation of live files; browser tests for Copy text and Live files
- [x] 8.5 Sizes, colors and spacing of the pages as in the mockup, and an icon that shows the whole file; browser test for Source view

## 9. Requirements matched to the comments on the mockup

- [x] 9.1 Requirements say what the comments asked for and the pages do
- [x] 9.2 Entries of the right pane act as their link, and the copy button of a block changes under the pointer; browser tests for Entries of the right pane and Copy text
- [x] 9.3 Panes keep the room of their scrollbar; browser test for Scrollbars
- [x] 9.4 Panes glide within a page; browser test for Smooth scrolling
- [x] 9.5 A page for each capability, its entry and preview in the list; tests for Capability page, Requirement list and Link previews

## 10. Buttons beside a path

- [x] 10.1 Buttons beside every path, on its line only, and the whole file from the right pane; browser tests for Buttons beside a path

## 11. Width of tooltips

- [x] 11.1 Text of a tooltip at most 240 px wide, beside the filter it explains; browser test for Width of a tooltip
- [x] 11.2 Every preview starts with the type and the parent or name of what the link leads to; browser test for First line
- [x] 11.3 The buttons of a path that fills its line lie over its end, also above a title; browser test for No room beside the path

## 12. Shown source

- [x] 12.1 The declaration that is shown has its own color in a whole file; browser test for Shown declaration
- [x] 12.2 Links in the comments of shown source, with their previews; tests for Links in comments
- [x] 12.3 The icon of what is shown before its title in the right pane; browser test for Title in the right pane

## 13. Full-text search

- [x] 13.1 Search the text of requirements, docs sections and other documents, below the names; tests for Full-text search
- [x] 13.2 `--full-text-search` and `fullTextSearch` with `off` and `docs`; tests for Full-text search switch

## 14. Search help

- [x] 14.1 A line below the results that opens the help on search operators; browser tests for Search help
- [x] 14.2 Operators of the help go into the search field; browser test for Operator from the help
- [x] 14.3 `?` searches the help; tests for Search in the help

## 15. Independent scrolling

- [x] 15.1 Each pane keeps its scroll position when another one changes; browser tests for Independent scrolling
