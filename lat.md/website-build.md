---
type: Decision
openspec: [website]
---
# Website Build

How typedgraph.org is built from `site/`. What its pages say and where their examples come from is in [[publishing#Website]].

## Astro keeps every address

`site/` is an Astro project. `npm run site:build` writes the website to `site/dist/`, `npm run site:preview` serves that folder, and `npm run site` serves the pages while editing. Pages keep the file names they had before Astro.

- motivated_by:: [[website-constraints#Published links cannot change]] {weight: primary}

`build.format: 'preserve'` in `site/astro.config.mjs` turns `src/pages/install.html` into `install.html`, and lets `docs.html` and `docs/index.html` exist side by side. `site/test/former-pages.json` lists the addresses from before the move.

The alternatives were to extend the script that rendered articles, which would have become a small site generator without layouts or a development server, and Starlight, which brings its own look, addresses and search field.

## Missing addresses

GitHub Pages answers every address without a file with `404.html`. `site/src/pages/404.astro` makes it: a full screen in the dark purple of the logo with a few links.

- motivated_by:: [[website-constraints#Only static files are served]] {weight: secondary}

The website is drawn as a small graph whose nodes are links, and the missing page as a dashed node, as Obsidian shows a link without a note. A script writes the address into the text.

The page has neither navigation nor footer, and the same colors in light and dark. The address can be in a folder, such as `docs/edgs.html`, where relative links would lead nowhere, so its links start at `/`. This page alone needs the website to be at the root of its domain.

## The website is a workspace package

`site/` is the private package `@typedgraph/site`. Its `package.json` holds the scripts and the dependencies only the website needs; the `site` scripts in the root `package.json` call them.

- motivated_by:: [[website-build#Astro keeps every address]] {weight: secondary}

In `site/` the scripts are `dev`, `generate`, `build`, `preview` and `ontologies`. From the root they are `site`, `site:generate`, `site:build`, `site:preview` and `site:ontologies`, which pass options on: `npm run site -- --port 3000`. npm runs package scripts in `site/`, so `site/build.mjs` and `scripts/build-ontologies.mjs` switch to the repository root first. Everything is a dev dependency, because nobody installs the package.

## Generated files stay out of Git

`site/public/` holds what Astro copies unchanged. Images and styles are committed there; the demo bundles, the specification, the namespace page and the ontology downloads are generated into it and ignored.

`npm run site` and `npm run site:build` both start with `npm run site:generate`, which makes these files, so the pages have their scripts in a fresh checkout too. The dev server does not scan for packages to pre-bundle: Vite would look for the scripts next to the page sources and report them as missing.

- motivated_by:: [[website-build#Astro keeps every address]] {weight: secondary}

`site/build.mjs` bundles the demo and calls `site/build-spec.mjs`, `scripts/build-ontologies.mjs` packs the downloads, and then Astro builds the pages. The Pages workflow adds the requirement trace to `site/dist/trace/` afterwards, so a local build has no `/trace/`.
