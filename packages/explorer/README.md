# Explorer for OpenSpec requirements

A local web page that shows each [OpenSpec](https://github.com/Fission-AI/OpenSpec) requirement of a project next to the tests, code and design docs linked to it.

```bash
npx @typedgraph/explorer
```

Run it in a project with a `lat.md/` or `tg.md/` folder ([`tg init`](https://www.npmjs.com/package/@typedgraph/cli) makes one), and open the link it prints. Needs Node 20 or newer.

## What you see

- **Overview**: how many requirements are linked to code and tests, the capabilities with the most gaps, and the pending changes. Choose a part of the bar to list its requirements.
- **Requirements**: the text, each scenario with the tests that verify it, the implementing code, and the design docs with how each was found. Choose code, a test or a section to read it beside the requirement. For a requirement without code, copy the comment that links it. "Overview" below a capability shows its purpose, all its requirements in short, and its design docs.
- **Design docs**: each section with the requirements it explains, the code and tests linked to it, and the sections that link to it.
- **Search**: press `/` on any page to find requirements, scenarios, sections, files, symbols and tests by name. What is in the text of requirements and documents follows below. Put a kind and a colon first to look only there, such as `function: login` or `decision: token`. `code:` takes all code files and symbols, `symbol:` all symbols, `design:` all design docs and `file:` all files. The line below the results lists them all: click one to use it. Start with `?` to search this help, such as `?operators`.

Rest the pointer on a link to see what it leads to.

The switch beside a page's title shows it rendered or as the Markdown file it comes from. Pages follow the files as you edit them, and every address can be bookmarked or shared.

The links come from comments such as these:

```ts
// @tg: implements:: [[openspec:auth#Token expiry]]
export function refreshToken() {}

// @tg: verifies:: [[openspec:auth#Token expiry#Expired token]]
it('refuses an expired token', () => {});
```

A link says that code or a test names the requirement. It does not say that the test passes.

## Commands

| Command | What it does |
|---|---|
| `dev` | Shows the project and follows its files as they change. Runs when no command is given |
| `build` | Writes a static site with the same pages |
| `preview` | Serves the site that `build` wrote, to look at it before publishing |

## Publish a static site

```bash
npx @typedgraph/explorer build
```

```bash
npx @typedgraph/explorer preview
```

The site is written to `.tg/dist/explorer`, which git ignores, or to the folder given with `--out` or in the [config file](#config-file). Any host that serves files can hold it, in any folder, so it needs no setting for `https://<user>.github.io/<repository>/`. An earlier build is replaced; a folder with other files is left alone.

By default the site holds the full text of the docs, specs and source files that `tg` scans. **Everyone who can open it can read them**, also when the repository is private. To publish less, see [Leave out code, tests or docs](#leave-out-code-tests-or-docs).

A GitHub Actions workflow that publishes it to GitHub Pages (choose "GitHub Actions" as the source in the repository's Pages settings):

```yaml
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  explorer:
    runs-on: ubuntu-latest
    environment: github-pages
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npx -y @typedgraph/explorer build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: .tg/dist/explorer
      - uses: actions/deploy-pages@v4
```

## Leave out code, tests or docs

`--include-code`, `--include-tests` and `--include-design` each take one of three levels, for `dev` and for `build`:

| Level | What the pages show |
|---|---|
| `full` | Everything, with the source. The default |
| `stats` | Only counts, such as "Code linked in **2** places", "**3 of 3** scenarios have a test" or "Explained in **1** section" |
| `off` | Nothing |

This site shows the requirements, and how far they are implemented and tested, without any source:

```bash
npx @typedgraph/explorer build --include-code stats --include-tests stats --include-design off
```

At `stats` and `off`, no path, name or text from those files is in the site, and a live server does not hand them out either.

- A file counts as a test by its path, such as `test/`, `login.test.ts` or `test_login.py`. Code files that also hold tests, as in Rust, are shown only when both `--include-code` and `--include-tests` are `full`. `--include-design` covers `lat.md/`, decision records and other Markdown files.
- The requirements are always shown, and text that is shown stays as written. A requirement that names a file, or a design doc that quotes code, still does so.

## Options

| Option | Meaning |
|---|---|
| `--host [address]` | `dev`, `preview`: listen on the network: on every address, or on the given one |
| `--port <port>` | `dev`, `preview`: use exactly this port. The default is 4830, or the next free one |
| `--include-code`, `--include-tests`, `--include-design` `<level>` | `dev`, `build`: show the code, the tests or the design docs in `full`, as `stats` or `off`. The default is `includeCode`, `includeTests` or `includeDesign` in the config file, else `full` |
| `--full-text-search <where>` | `dev`: search the text of requirements and documents too with `docs`, or names only with `off`. The default is `fullTextSearch` in the config file, else `docs`. `code` and `all` are planned. A static site searches names only |
| `--dir <path>` | The project's folder. The default is this folder or the nearest one above it |
| `--out <path>` | `build`, `preview`: the site's folder. The default is `out` in the config file, else `.tg/dist/explorer` in the project |

The output is colored in a terminal. Set `NO_COLOR` to turn colors off, or `FORCE_COLOR=1` to keep them in a pipe.

### Config file

`.tg/explorer.json` holds options for everyone who works on the project. Commit it with the project.

```json
{
  "out": "public/requirements",
  "includeCode": "stats",
  "includeTests": "stats",
  "includeDesign": "full"
}
```

| Key | Meaning |
|---|---|
| `out` | The folder `build` writes the site to and `preview` serves, inside the project and relative to its folder. `--out` overrides it. Add the folder to `.gitignore` if you don't want to commit the site |
| `includeCode`, `includeTests`, `includeDesign` | `full`, `stats` or `off`, see [Leave out code, tests or docs](#leave-out-code-tests-or-docs). `--include-code`, `--include-tests` and `--include-design` override them |
| `fullTextSearch` | `docs` or `off`, what the search of `dev` reads besides names. `--full-text-search` overrides it |

## Safety

The explorer changes nothing in the project except the folder `build` writes to, and shows only the docs, specs and source files that `tg` scans, as far as the [levels](#leave-out-code-tests-or-docs) allow; ignored files are left out. It listens on your machine only. With `--host`, anyone who can reach the machine can read these files, without a password.

The page loads nothing from the internet.
