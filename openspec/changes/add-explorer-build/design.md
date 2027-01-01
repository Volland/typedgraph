# Design

## Context

See proposal.md for the motivation. Measured in this repository on 2026-12-31: 709 requirements, 1,865 doc sections and 928 files with text. Rendering all of it takes about 8 s and gives 34 MB in about 1,100 files, of which 25 MB is source.

GitHub Pages serves a project below `/<repository>/`, sends its own headers, has no rewrite rules, and redirects `/docs` to `/docs/` when there is a folder `docs`.

## Goals / Non-Goals

**Goals:**
- The same pages, addresses and answers as `dev`, from one implementation.
- One output that works in every folder of every static host, without an option for it.

**Non-Goals:**
- Pages that work without script or from `file://`.
- Replacing `tg trace --html`, which stays the small report of figures.

## Decisions

### Data files instead of pages

The build writes the answers of the server as JSON files, and the same browser app reads them. A finished HTML page per requirement, section and file was rejected: it needs a second renderer, and the panes, filters and search need the app anyway. Answers are grouped by capability and docs file, so one request serves many pages of the same kind, and there are about 1,100 files instead of 3,500.

### One set of answers

What depends on more than an id, such as the excerpt around a line, is a function that the server and the browser share. A test asks a server and a build the same questions and compares the answers. The alternative, storing an excerpt for each line that some page links to, would repeat the source several times.

### Relative addresses

Each page carries the way to the site's top folder (`../`), and the app builds its links from it. Vite's `--base` was rejected: people forget it, and a wrong one gives an empty page. Views are folders with an `index.html`, because every host serves those without a rule.

### Only an own folder is replaced

`build` writes only into a new or empty folder or over an earlier build, which a marker file shows, and removes only what a build holds. Asking for `--force` was rejected: with the marker there is nothing left that would need it.

The default is `.tg/dist/explorer`, beside the other files `tg` derives, where it cannot meet a project's own build output. `.tg/dist/` gets a `.gitignore` of its own, because the `.tg/.gitignore` of an existing project does not list the folder. Adding a line there was rejected: that file is committed, so each build could leave a change behind.

### A config file of its own

The project's options are in `.tg/explorer.json`, each named like the command line option that overrides it. A key in `.tg/config.json` was rejected: that file is shared by `tg` and the editors and its schema refuses unknown keys, while the explorer is a package of its own.

An unknown key is an error, as an unknown option is. Otherwise a typo would silently build into another folder. The folder must lie inside the project, because the file comes with a cloned repository.

## Risks / Trade-offs

- The site publishes the source of the project, also when the repository is private. The command says so after every build, and the README says so before it.
- Search loads all names at once, 160 KB compressed here, when it is first used.
- A build inside the project would show up in the next one. Folders with the marker are left out of the explorer, and its data holds no text that `tg` reads as an annotation.
