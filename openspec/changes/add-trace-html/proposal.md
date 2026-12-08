## Why

`tg trace` answers "is every requirement implemented, verified and documented?" only for someone at a terminal. Product owners, auditors and outside contributors need the same answer as a page they can open and link. A static report built in CI and published with GitHub Pages costs nothing to host, and it is the evidence Phase B's gate asks for on outside projects.

## What Changes

- `tg trace --html <dir> [--repo-url <url>] [--ref <sha>] [--title <text>]` writes a static site: an index with coverage per capability and one page per capability with each requirement, its scenarios and the tests that verify them, the code that implements it and the docs that explain it.
- **Self-contained and safe:** inline CSS, no JavaScript required, no external requests, every spec and doc text HTML-escaped, links only to the repository at `--ref`.
- **Deterministic:** same project and arguments, same bytes; no timestamps unless `--ref` names the commit.
- **Owns its folder only:** writes into an empty folder or one holding its own `.tg-trace-html` marker, and refuses anything else.
- Status filters as plain links (all, gaps) and a JSON file next to the pages for other tools.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `tg-trace`: adds the HTML report, its safety rules and its output folder rules.

## Impact

- `packages/cli`: `src/trace-html.mts` rendering from the trace engine's data; the `--html` option on `tg trace`.
- An example Pages job in the `add-github-action` README and in this repository's `pages.yml`.
- lat.md: [[cli#CLI]] trace section, test specs.
- Requirements added to `tg-trace`: [[openspec:tg-trace#HTML report]], [[openspec:tg-trace#Safe HTML]], [[openspec:tg-trace#HTML output folder]].
