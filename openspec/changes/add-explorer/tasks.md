# Tasks

Each requirement's code carries `@tg: implements:: [[openspec:explorer#<Requirement>]]` and each scenario's test `@tg: verifies:: [[openspec:explorer#<Requirement>#<Scenario>]]`, with a test spec in `lat.md/tests/explorer.md`. A group is done when `tg trace explorer` shows its requirements without gaps.

## 1. Package

- [ ] 1.1 `packages/explorer` with TypeScript, esbuild for server and browser app, and root `typecheck` and `build:explorer` scripts; verify with `npm run typecheck` and a build
- [ ] 1.2 Keep its version in step in `scripts/version-bump.mjs` and publish it in `release.yml`; verify that `npm pack` holds only the bundle, README and license

## 2. Model

- [ ] 2.1 In `core`, derive a requirement's design intent and a section's requirements with how each was found; tests for Design intent links and Design doc pages
- [ ] 2.2 Build the explorer model from `Project`: OpenSpec requirements, sections, links by place and totals; tests for Overview page against `tg trace --json`, Requirement list and Pending requirements
- [ ] 2.3 Name search over the model; test for Explorer search

## 3. Server

- [ ] 3.1 Command with `--host`, `--port` and `--dir`; tests for Start command, Port choice and Network exposure
- [ ] 3.2 Host check, methods, served files and response headers; tests for Foreign requests refused, Read only and Served files
- [ ] 3.3 File watching, rebuild and change events; tests for Live files, including a rebuild that fails

## 4. Pages

- [ ] 4.1 Addresses, top bar, list with filters and search; browser tests for Requirement list, Explorer search and Addressable pages
- [ ] 4.2 Overview, requirement page and source view; browser tests for Requirement page, Links are not results and Source view
- [ ] 4.3 Design doc pages and safe Markdown; tests for Design doc pages and Safe pages
- [ ] 4.4 Phone layout, keyboard use and dark colors; browser tests at 390 pixels and screenshots of both schemes

## 5. Docs and checks

- [ ] 5.1 `lat.md/explorer.md` (`type: Decision`, `openspec: [explorer]`) with the decisions above as sections with typed edges, listed in `lat.md/lat.md`; update [[architecture#Monorepo layout]] and [[cli#Packaging]]
- [ ] 5.2 Package README, a section in the root README and a CHANGELOG entry; verify the documented command from an `npm pack` file in a fresh folder
- [ ] 5.3 Run the full test suite, `tg check`, `lat check`, `tg ontology check` and `tg trace explorer --gaps`, and close every gap
