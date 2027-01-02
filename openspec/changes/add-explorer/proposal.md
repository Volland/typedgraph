# Proposal

## Why

`tg trace` knows which code implements each OpenSpec requirement, which tests verify its scenarios and which docs explain it, but it prints lists of locations. Someone who wants to understand a requirement has to open the spec, the code, the test and the lat.md section one by one, and reading in the other direction (which requirements does this section or function serve?) takes separate commands. A local web page can put all of it next to each other and let the reader follow links both ways.

Existing tools cover parts of this, checked on 2026-12-31:

| Tool | What it covers | What it lacks here |
|---|---|---|
| [OpenSpec Explorer](https://github.com/marfago-labs/openspec-explorer) (MIT, `npx openspec-explorer`) | The closest match: requirements with tests, code, docs and pending changes | Links by text search for ids such as `LNK-03`, which no requirement here has; no `@tg:` links, no tests per scenario, no lat.md sections; also an editor |
| `lat ui` in [lat.md](https://github.com/vercel-labs/lat.md) (MIT) | lat.md sections, source pages, graph, search | No OpenSpec requirements |
| [Tracey](https://github.com/bearcove/tracey) (MIT/Apache-2.0) | The closest link model: `impl` and `verify` comments, live web view | Its own Markdown ids instead of OpenSpec; no design docs |
| [StrictDoc](https://github.com/strictdoc-project/strictdoc), [Sphinx-Needs](https://github.com/useblocks/sphinx-needs) | Mature traceability with web output | Their own document formats |
| `tg trace --html` | The same trace as a static report | No source, no sections, no reverse links, no search |

## What Changes

- New package `@typedgraph/explorer`: `npx @typedgraph/explorer [dev] [--host [<address>]] [--port <port>] [--dir <path>]` starts a read-only web server for the project and prints its link. `dev` is the default command; the change `add-explorer-build` adds `build` and `preview`.
- **Overview**: how many requirements are linked to code and tests, the capabilities with the most gaps, and the pending changes.
- **Requirements**: a list by capability with filters for gaps and pending changes; each requirement shows its text, each scenario with its tests, the implementing code and the design intent, with the source beside it. Each capability has a page with its purpose, its requirements in short and its design docs.
- **Design docs**: each lat.md or tg.md section, rendered, with the requirements it explains, the code that implements it and the sections that link to it.
- **Reading**: source with colored syntax, a switch from each page to its Markdown file, and links on the project's own words, given a list of them.
- **Search** over requirements, sections, files and symbols.
- Pages follow the files on disk without a restart.
- `--editor "local:<command>"` adds a button beside each file path that runs that command with the file, at most once in 10 seconds, with a red warning about who can run it. `--editor url:vscode`, `url:github:<owner>/<repository>` and `url:file` make it a link instead, which needs no warning. `--editor-title` changes what the button says.

Out of scope: other spec frameworks (Spec Kit, Kiro, BMAD, GSD, OpenFlow, ADRs), editing, test results, a graph drawing, hosting the explorer, and where the list of linked words comes from.

Planned for later: running the explorer in a VS Code dev container and opening it from VS Code, and showing the user documentation of a requirement next to its design docs once `tg` can link the two.

## Capabilities

### New Capabilities
- `explorer`: the command, its server and its safety rules, and what its pages show.

### Modified Capabilities

None.

## Impact

- New `packages/explorer` (server, browser app, build), published to npm next to `@typedgraph/cli`.
- `packages/cli`: `Project` is reused as it is; `packages/core`: link derivation shared by the pages, tested without a server.
- `scripts/version-bump.mjs`, `.github/workflows/release.yml`, root `typecheck` and build scripts.
- lat.md: a new `explorer.md`; [[architecture#Monorepo layout]] and [[cli#Packaging]], which today says that only `@typedgraph/cli` is published.
- Builds on [[openspec:tg-trace#Trace command]] and [[openspec:tg-trace#Requirement ids]], and follows the escaping rule of [[openspec:tg-trace#Safe HTML]].
