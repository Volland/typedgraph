---
type: Decision
openspec: [website]
---
# Website Build

How typedgraph.org is built from `site/`. What its pages say and where their examples come from is in [[publishing#Website]].

## Astro keeps every address

`site/` is an Astro project. `npm run site:build` writes the website to `site/dist/`, `npm run site:preview` serves that folder, and `npm run site` serves the pages while editing. Pages keep the file names they had before Astro.

- motivated_by:: [[website-constraints#Published links cannot change]] {weight: primary}

`build.format: 'preserve'` in `site/astro.config.mjs` turns `src/pages/install.astro` into `install.html`, and lets `docs.html` and `docs/index.html` exist side by side. `site/test/former-pages.json` lists the addresses from before the move.

The alternatives were to extend the script that rendered articles, which would have become a small site generator without layouts or a development server, and Starlight, which brings its own look, addresses and search field.

## Text lives in Markdown

Articles, guides, legal pages, the documentation and the query cheat sheet are Markdown; pages that are mostly layout, such as the home page, are Astro pages in `site/src/pages/`.

- motivated_by:: [[website-build#Astro keeps every address]] {weight: secondary}

`articles/*.md` name their page in frontmatter (`page`, `pageTitle`, `description`, `date`, `guide`, `summary` and `tags` for the blog's list, and `related` or `next` for the last line); without `page` an article is not published. They stay in `articles/` so they can be read on GitHub, where they link to each other by file name; `site/markdown.mjs` turns those links into page links and fails the build on one to an unpublished article. The documentation does the same, and links to pages without a Markdown file by their full address, which the build makes relative. Other text pages are in `site/src/content/`. `site/src/content.config.ts` checks the frontmatter, `site/src/pages/[page].astro` makes the pages.

`site/src/pages/blog.astro` lists the articles newest first, each with its heading, `date`, `tags` and `summary`; `order` sorts those of one day. An article without `summary` or `tags` fails the build, so none is missing from the list. Articles with `guide: true` are on `guides.html` instead and share one entry, which is written in `blog.astro`. A page in `site/src/content/pages/` with a `summary`, such as the example vault, comes last. The shorter cards on the home page and the audience pages are written by hand.

Smart punctuation is off, so quotes stay as typed. A heading gets a fixed anchor with `{#anchor}`; otherwise the anchor comes from its text, as on GitHub. GitHub does not know `{#anchor}` and shows it, so only headings whose published anchor differs from their text have one.

## One frame for every page

`site/src/layouts/Site.astro` holds the head, the top navigation and the footer of every page, so a new entry or link is added in one place.

- motivated_by:: [[website-build#Astro keeps every address]] {weight: secondary}

The pages had copies of the header and footer, and the copies had drifted: four footers with different links, and *Teams* unmarked in the navigation. Other layouts build on this one: `Landing.astro` puts sections below a hero, `Text.astro` is a column of text, and `Docs.astro` adds the list of pages. `DemoVideo.astro` holds the markup of the short clips. Only the live demo replaces the first text of the footer, to say that nothing is uploaded.

Astro reads `{` as the start of an expression, so a `<Code>` block that shows braces has `is:raw`; without it the build fails or the braces vanish.

## Missing addresses

GitHub Pages answers every address without a file with `404.html`. `site/src/pages/404.astro` makes it: a full screen in the dark purple of the logo with the docs search and a few links.

- motivated_by:: [[website-build#One frame for every page]] {weight: secondary}

The website is drawn as a small graph whose nodes are links, and the missing page as a dashed node, as Obsidian shows a link without a note. A script writes the address into the text. The search field is `DocsSearch.astro`, which the documentation pages have too.

The page has neither navigation nor footer, and the same colors in light and dark. The address can be in a folder, such as `docs/edgs.html`, where relative links would lead nowhere. `Site.astro` has the `bare` option for it: only the head and the content, with links that start at `/`. So this page alone needs the website to be at the root of its domain.

## One documentation page per topic

`docs.html` is an overview, and each topic has a page at `docs/<topic>.html`. A section keeps the anchor it had when everything was on one page.

- motivated_by:: [[website-constraints#Published links cannot change]] {weight: primary}

The texts are in `docs/user-guide/`, next to the other documents of the repository rather than inside `site/`. Their `README.md` leads readers on GitHub to the website and to `site/`, and is not a page; `site/src/docs.ts` holds their order and groups, and the build fails when it and the folder disagree. Titles and section lists come from the rendered headings, so a page is described in one place. A page that was a single section carries that section's anchor on its title.

Below its text each topic page links to its Markdown file in GitHub's editor, on `main` of `Volland/typedgraph`. The overview has no such link, as it is put together from the pages.

A topic that grows too long gets sub-pages in a folder with its name: `cli/check.md` becomes `docs/cli/check.html` and belongs to `cli.md`. They fold beneath it in the sidebar, are linked from its card on the overview, and follow it in reading order. *Commands* has them, with a section for each `tg` command. *Additional topics* among them is divided once more.

Each topic names its overview icon in its frontmatter (`icon: download`). The icons are from Lucide; only the files in use are copied to `site/src/icons/`, with their license, because the package adds 70 MB to every install.

`site/src/layouts/Docs.astro` shows the list of pages with the sections of the current one beneath it. A bar on the line beside them marks the section being read; it is one element that slides from section to section, and jumps when the reader asks for reduced motion. On phones the list is folded behind *All pages*; without scripts it stays open. `site/src/docs-page.ts` holds what the pages do in the browser. `site/build.mjs` bundles it rather than Astro, because Astro would load it from an absolute address and the site's links are relative.

The list keeps its place from page to page: the page that was clicked stays under the mouse. The number of pixels alone would not do, as the sections of the page before are gone from the list. So a page leaves the height of every link in `sessionStorage`, unless the list is at its top, and the next one puts its own link there. A page that is out of view, for example after a search, is scrolled into it. The script is in `Docs.astro`, right after the list, so that the list never jumps.

## Cheat sheet boxes come from headings

`query-cheatsheet.html` is made from `docs/query-cheatsheet/cheatsheet.md`: each `##` section is a box, and a class on its heading, `.full-width` or `.half-width`, sets how wide it is.

- motivated_by:: [[website-build#Text lives in Markdown]] {weight: primary}

`cheatSheet` in `site/markdown.mjs` builds the boxes, puts `###` sections side by side, and makes the links at the top from the headings. What follows the last `---` stands below the boxes, and a quote is a note. The build fails on a section without a width, so a new one is not placed by accident. `site/src/pages/query-cheatsheet.astro` is the page around it. Code in its text and tables is colored too, by `inlineCode` in `site/highlight.mjs`, because there it is mostly parts of queries; paths, flags and plain names stay uncolored. A table column with nothing but code, or "any" before it, gets the class `code-only`, and with it a background; plain names in such a first column, like the labels, and under "Properties" have the color of YAML keys. The `README.md` beside the text explains this to writers on GitHub, where the classes show as text.

## The overview forwards old anchors

Links such as `docs.html#roles` are in published READMEs and articles, so the overview sends them on, here to `docs/roles.html#roles` with a small script in its head.

- motivated_by:: [[website-constraints#Only static files are served]] {weight: primary}
- motivated_by:: [[website-build#One documentation page per topic]] {weight: secondary}

A server never sees the part after `#`, so only a script can do this. `site/src/former-docs-anchors.json` lists the former anchors. [[site/src/docs.ts#movedSections]] finds the page of each one during the build and fails when a section is gone. Links in this repository point to the new pages directly.

## Search runs in the browser

The docs have their own small search: the build writes the text of every section to `assets/docs-search.json`, and the browser loads it when the field is first used.

- motivated_by:: [[website-constraints#Nothing leaves the reader's browser]] {weight: primary}
- motivated_by:: [[website-constraints#Only static files are served]] {weight: secondary}

[[site/src/docs-search.ts#search]] keeps the sections that hold every word of the query, in the title, the page or the text. Sections with all words in the title come first, and equal ones keep the order of the docs. `site/src/docs-page.ts` handles the field and the keys.

A hosted service would receive what readers type. Pagefind ranks pages rather than sections and brings a WebAssembly bundle for an amount of text that fits in one file of about 60 KB.

## Phones get a contents button

On narrow screens the list of pages is folded and far above the text, so a small button beside the breadcrumb stays in view and lists the page's sections.

- motivated_by:: [[website-build#One documentation page per topic]] {weight: primary}

Above the first section the button says *On this page*, and from there on it names the section being read. Two texts lie on top of each other, each with its own chevron, so one fades in while the other fades out. Both stay at the right end, and a script sets the width of the new one, which the style sheet animates, so only the left edge moves. The button is at most about 230px wide, and longer names end in an ellipsis. Of the three lines beside the name, the longest is the section being read; they move by one with every new section. The list looks like the sections in the sidebar, with the same line and sliding bar, but has larger areas to tap and a background behind the section being read. Pages without sections have no button.

The pin in the list decides whether the button stays in view. Unpinned, it stays above the title once the list is closed, and `localStorage` remembers this for every documentation page; pinned is the default and stores nothing. With reduced motion nothing on the button is animated, it never stays in view and the pin is hidden, because a button the text moves past is motion too.

## Command help comes from the CLI

A `tg-help` block on a documentation page names a command, and the build puts that command's help there, from the declarations `tg help` prints.

- motivated_by:: [[website-build#One documentation page per topic]] {weight: primary}

The hand-written text had fallen behind: options were missing and no argument was described. `commandHelp` in `packages/cli/src/cli/help.mts` gathers what the help says, `tg help` lays it out for a terminal, and [[site/src/cli-help.ts#helpHtml]] as HTML. `site/build.mjs` bundles the latter to `site/.generated/`, because Astro's configuration cannot load the CLI's sources; restart `npm run site` after changing a command. The block also takes the help topics in `TOPICS` there, whose text is data (`TopicContent`). Each has a page below *Additional topics*, where the sections of the topic are headings, and a mention such as `tg help themes` in any command's help links to that page. The build fails on a command `tg` does not have, and a test fails when one has no section. A `tg-exit-codes` block lists what each exit code means in general, in the table commands have for theirs.

The sub-pages follow the groups of `tg --help`. A sub-command's section stands below its parent's, with a smaller heading, and is not in the sidebar. They are a reference; topic pages such as `docs/changes.html` explain when to use a command.

Options every command takes are listed once, on *Commands*. What `tg help` has no room for, such as the nodes a query can use, stays hand-written below the block. On the page that text ends up between the summary and the tables, as `site/markdown.mjs` puts the tables after it. A changed command makes Astro render the pages again, see [[website-build#Build cache]].

## Layout of the command help

Each command starts with its usage line, which readers look for first, then says what it does, lists its options and ends with the exit codes, folded.

- motivated_by:: [[website-build#Command help comes from the CLI]] {weight: primary}

Arguments and options share one *Options* table, because in the usage line they stand side by side too. The colors follow the styles of the terminal (`cliFlag` becomes the class `cli-flag`) and use the colors of the code blocks. Exit codes carry the names the CLI's source gives them, such as `0 (EXIT_OK)`, only here and not in `tg help`. In a table cell with nothing but links to commands, as in the list on *Commands*, these have the color of commands too.

Each argument and option of a usage line is a link to its row; `site/src/docs-page.ts` scrolls there only as far as needed and highlights the row for a moment. While the mouse is over the link, the name in that row has the link's background, only behind its text. Rows have ids like `tg-check--json` and `tg-check-arg-scope`, where `arg` keeps an argument apart from a sub-command's heading. The usage of a parent command also lists its sub-commands, whose links lead to their sections. The style sheet wraps usage lines like the terminal does, between options and with later lines below the first argument, so phones need no sideways scrolling.

## Code blocks are highlighted in the build

Shiki, which Astro ships with, colors the code blocks while the site is built, so readers load no script for it.

`site/highlight.mjs` adds a grammar for what tg writes into Markdown and code comments: edge lines, `[[links]]`, embeds and `graph-query` blocks. It also extends Cypher with note variables, parameters and a few keywords, and colors the query in a `tg cypher "…"` command. Its theme names variables of the style sheet instead of colors, so a block follows the light and the dark theme. The text of a block has the size set on `pre`; the `code` inside inherits it. A fence with `title="People/Alice.md"` shows that example file name on top; in the documentation every block that shows a file has one.

`site/public/assets/site.js` adds the button that copies a block, because it does nothing without a script. A block that starts with a `$` prompt is a terminal session: only its commands are copied. Blocks without a language, such as menu paths and the usage of commands, have no button.

Astro pages use `site/src/layouts/Code.astro`, for example `<Code lang="bash">tg init</Code>`. Its language `session` is for terminals: commands after `$` are colored as shell, and in their output only links, edge lines and tags are. Blocks that hold no code, such as a menu path, stay a plain `<pre>`. Examples write `&#64;tg:` for `@tg:`, because `tg check` reads `.astro` files and would take them for annotations.

## The website is a workspace package

`site/` is the private package `@typedgraph/site`. Its `package.json` holds the scripts and the dependencies only the website needs; the `site` scripts in the root `package.json` call them.

- motivated_by:: [[website-build#Astro keeps every address]] {weight: secondary}

In `site/` the scripts are `dev`, `generate`, `build` and `preview`. From the root they are `site`, `site:generate`, `site:build` and `site:preview`, which pass options on: `npm run site -- --port 3000`. npm runs package scripts in `site/`, so `site/build.mjs` switches to the repository root first. Everything is a dev dependency, because nobody installs the package.

## Generated files stay out of Git

`site/public/` holds what Astro copies unchanged. Images and styles are committed there; the demo bundles, the specification and the namespace page are generated into it and ignored.

`npm run site` and `npm run site:build` both start with `npm run site:generate`, which makes these files, so the pages have their scripts in a fresh checkout too. The dev server does not scan for packages to pre-bundle: Vite would look for the scripts next to the page sources and report them as missing.

- motivated_by:: [[website-build#Astro keeps every address]] {weight: secondary}

`site/build.mjs` bundles the demo and calls `site/build-spec.mjs`, and then Astro builds the pages and the ontology downloads. The Pages workflow adds the requirement trace to `site/dist/trace/` afterwards, so a local build has no `/trace/`.

## Pull requests build the website

The Pages workflow also runs for pull requests that change what the website is made from. It builds the website and its requirement trace, and publishes nothing.

- motivated_by:: [[website-build#Generated files stay out of Git]] {weight: secondary}

One list of paths in `.github/workflows/pages.yml` serves pushes and pull requests. Besides `site/` it names the texts, the specification, the ontologies, and the packages, because the demo and the command help are made from their sources. A new source folder has to be added there. `npm run verify` also builds the website, as part of its tests, but without the trace. Only the deployment has the permission to publish, and a pull request has a concurrency group of its own, so it never cancels one.

## Build cache

Rendered Markdown and the ontology downloads are Astro content collections, which Astro caches and makes again only when their sources change.

- motivated_by:: [[website-build#Astro keeps every address]] {weight: secondary}

[[site/src/ontology-downloads.ts#ontologyDownloads]] is a content loader that reads `ontologies/` and packs each zip with `fflate`, so no `zip` command is needed. Each download has a digest of its files and is packed again only when that changes. The dev server watches the folder, and the next download has an edit. `site/src/pages/ontologies/[...file].ts` serves the files, and the build writes them to `site/dist/ontologies/`.

Astro renders a Markdown file again when it or the configuration changes, but a page also depends on the commands' help, the Markdown plugins and which pages exist, for its links. `cacheKey` in `site/markdown.mjs` puts a hash of those into the configuration. Before, builds ran with `--force`, which empties the whole cache. `npx astro build --force` in `site/` still does. The Pages workflow starts from a fresh checkout and builds everything.
