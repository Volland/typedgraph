# Color preview

Runs the `tg` commands that print colored output on small fixtures and renders their real ANSI output to one HTML page, to review colors without a terminal.

| File | What it does |
|---|---|
| `make-fixtures.sh` | Creates a docs project (`tg check`, `tg ontology check`, `tg ontology`), a vault (`tg validate`) and an OKF bundle (`tg okf check`), each with findings; a traced project with an OpenSpec spec, a pending change, ADRs and annotated code (`tg trace`); and three folders for the diffs of `tg init --dry-run`, `tg migrate --dry-run` and `tg upgrade --dry-run` |
| `render.mjs` | Runs the commands with `FORCE_COLOR=1`, converts the SGR codes to styled spans and writes the HTML page. It renders the full `node:util` `styleText` syntax (every `inspect.colors` format, including underline, inverse, framed and backgrounds, and the 24-bit colors of `#rgb` and `#rrggbb`), plus 256-color codes, and ends with a reference run of every format |
| `picker.mjs` | Draws one frame of the `tg init` agent checklist into a fake terminal (called by `render.mjs`) |
| `screenshot.cjs` | Optional: screenshots the page with Playwright |

## Usage

From the repository root, after `npm run build:cli`, `npm run build:cli:color-preview` builds the fixtures in `.color-preview/fixtures/` and writes `.color-preview/tg-colors.html` (the folder is git-ignored). The steps it runs, with paths of your choice:

```bash
scripts/color-preview/make-fixtures.sh . /tmp/tg-color-preview
node scripts/color-preview/render.mjs . /tmp/tg-color-preview /tmp/tg-colors.html
node scripts/color-preview/screenshot.cjs /tmp/tg-colors.html /tmp/tg-colors.png
```

The clean `tg check` and `tg ontology check` runs and the help (`tg help`, `tg ontology --help`) use this repository itself. `picker.mjs` loads `packages/cli/src/tui.mts` directly, which needs Node 22.6 or later for `--experimental-strip-types`.
