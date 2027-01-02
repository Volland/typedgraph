# Proposal

## Why

The explorer runs only where the repository and Node are at hand. Someone who wants to read the requirements from a link, such as a reviewer or a user of the project, needs a site that is already there. `tg trace --html` publishes figures and names, but not the text, the source or the design docs.

## What Changes

- `npx @typedgraph/explorer build [--out <path>] [--dir <path>]` writes a static site with the pages of the explorer. Any static host can serve it, in any folder, such as `https://<user>.github.io/<repository>/`.
- `npx @typedgraph/explorer preview [--out <path>] [--host [<address>]] [--port <port>]` serves that site to look at it before publishing.
- `npx @typedgraph/explorer dev` is the server there was so far. It stays the default without a command.
- `.tg/explorer.json` sets the output folder for a project with `out`, and has room for more options.
- `--include-code`, `--include-tests` and `--include-design`, for `dev` and `build`, and `includeCode`, `includeTests` and `includeDesign` in `.tg/explorer.json`, each take `full`, `stats` (only counts) or `off`, so that a site can show the requirements without the source behind them.

The pages of a static site do not follow the files, and say "Static build" where the others say that they are up to date.

Out of scope: publishing the site, leaving out single files or folders, links from the site to the repository's host, and one address per requirement that search engines can read.

## Capabilities

### New Capabilities
- `explorer-static-site`: the commands, what a build holds, where it works and what it may overwrite.

### Modified Capabilities

None. The `explorer` capability is still in the change `add-explorer`, whose requirement Read only now speaks of the server, since `build` writes its output folder.

## Impact

- `packages/explorer`: commands, build, a file server, and a data source for the browser app that reads files instead of asking the server.
- `packages/core`: `levenshtein` moves to its own file, so that the browser app can use it without the parser.
- Docs: [[explorer]], the package's README and the changelog.
