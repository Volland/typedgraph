# Color schemes

Builds a single HTML page for trying color schemes on the colored `tg` output. It shows the real output of every command `scripts/color-preview` covers: `tg ontology`, a clean `tg check` and the help (`tg help`, `tg ontology --help`) on this repository, and `tg ontology check`, `tg check`, `tg validate`, `tg okf check`, `tg trace` and the diffs of `tg migrate`, `tg upgrade` and `tg init --dry-run` on the fixtures of `scripts/color-preview/make-fixtures.sh`, with every styled run tagged by the style key in `packages/cli/src/colors.mts` that colored it. In the page you can switch between schemes, add, duplicate, rename and delete your own schemes, restore a built-in one to its original state (its Delete button offers this, its name cannot be changed, and it shows " (modified)" while its styles differ from the shipped ones), compare two side by side (collapse the editor with the floating button at the bottom right to give both outputs the full width), try several terminal palettes, see nested runs (`` fmt.optional(`--flag ${fmt.value("abc")}`) ``) as a terminal shows them, the outer key's formats with the inner key's on top (the tooltip lists every key, a click edits the innermost), see which runs a key styles by hovering it in the editor (each run it styles, nested ones included, is outlined as if hovered) and which key styles a run by hovering the run (its key turns blue on the light page, orange on the dark one), and edit each key in `node:util` `styleText` syntax: a space-separated list of formats and hex colors (`#rgb` or `#rrggbb`, which `styleText` takes from Node 26.1 on and the page flags as such), another key's name to reuse its style, or nothing for plain text. Export gives the scheme as a `tg` theme file, the JSON format of `packages/cli/src/themes/*.json` (`name`, `description`, and `styles` with every key: a list of formats, another key's name, or `[ ]` for plain), to copy or download and use with `tg --theme ./my-theme.json` or save among the predefined themes. Such a file, pasted or loaded from disk into the box, can be imported two ways: Import replaces the styles of the selected scheme, and Import (as new theme) adds it as a new scheme named after the theme. Either way, keys it leaves out take the defaults and keys `colors.mts` does not have are skipped and named. Every button in the export section has a tooltip saying what it does.

The list of keys and one built-in scheme per predefined theme (`themes()` in `colors.mts`, named after `tg --theme <key>`) come from `colors.mts` when the page is generated, so they follow it. A key the page has not placed in a group yet appears under "Other keys"; the built-in schemes give it its current default until `page.html` names a style for it. Saved schemes drop keys `colors.mts` no longer has and take the default for new ones.

| File | What it does |
|---|---|
| `generate.mjs` | Bundles `capture.mts` with esbuild, builds the color-preview fixtures with it in a temporary folder, captures each command and writes the page |
| `capture.mts` | Stands in for `tg`: runs one command with every style key set to its own name and prints the output as JSON segments `{t, k, n}`: `k` lists the keys of the runs around the text, outermost first, since runs can nest, and `n` how many of the innermost ones start there (left out when all do); with `--themes` it prints the predefined themes (`themes()`) instead |
| `shim-util.mjs` | Stands in for `node:util` inside `colors.mts`: its `styleText` tags a run with its key instead of coloring it |
| `page.html` | The page; `generate.mjs` replaces its `/*DATA*/null` with the captured segments, and `/*THEMES*/null` with the predefined themes |

## Usage

From the repository root, after `npm install`, `npm run build:cli:color-schemes` writes `.color-preview/tg-color-schemes.html`. It bundles the CLI from source, so it needs no `npm run build:cli` first. The step it runs, with a path of your choice:

```bash
node scripts/color-schemes/generate.mjs . /tmp/tg-color-schemes.html
```

`.color-preview/` is git-ignored. The page needs no server; open the file in a browser. Schemes you edit are kept in the browser's local storage. The `tg init` agent picker is not on the page: `tui.mts` draws its own styles rather than using the style keys.
