## Why

The whole documentation is one page, `docs.html`, with 29 sections and no search. It is long to scan, hard to link into and hard to read on a phone. Each page of the site also repeats the same header and footer by hand, and most text is written directly in HTML, so splitting the page with the current setup would multiply that copying.

## What Changes

- **Astro:** `site/` becomes an Astro project that builds to `site/dist/`. Every page keeps its address and its content. The Pages workflow publishes that folder.
- **Markdown sources:** pages that are mostly text (articles, guides, legal pages, documentation) are written in Markdown and share one layout. Pages built from cards and panels are Astro pages in the same layout. Converting a page does not change its wording; fixes to the content are separate commits.
- **Split documentation:** `docs.html` becomes an overview. The sections move to 17 pages under `docs/`, such as `docs/install.html`, with a sidebar, a breadcrumb and links to the previous and next page.
- **Old links keep working:** `docs.html#roles` forwards to `docs/roles.html#roles`, and so does every other anchor the page had.
- **Links updated:** the site, the READMEs, the articles, the demo vault and the CLI templates link to the new pages.
- **Search:** a field at the top of the sidebar finds sections while you type. It works with the keyboard and asks no outside service.
- **"On this page" on phones:** a small floating button opens the list of sections on the current page. A pin in the list keeps it in view while scrolling or lets it scroll away.

- **Missing addresses:** a wrong or old address shows a page of the website with the search and links to its main parts, in place of GitHub's own error page.
- **Command help:** the text about each command comes from the same place as `tg help <command>`, with every argument and option described and a section for every command and sub-command, so the two cannot differ.

## Capabilities

### New Capabilities
- `website`: how the website is built and published, its Markdown sources, the documentation pages and their navigation, forwarding of old links, documentation search, the query cheat sheet, command help and the phone contents button.

### Modified Capabilities

None. `tgs-spec` and `ontology-gallery` keep publishing at the same addresses.

## Impact

- `docs/user-guide/`: the documentation, one Markdown file per page.
- `docs/query-cheatsheet/`: the query cheat sheet, one Markdown file.
- `site/`: an Astro project (`astro.config.mjs`, `src/pages/`, `src/layouts/`, `src/content/`, `public/`). `site/build-articles.mjs` and the HTML it generated go away; `site/build.mjs` and `site/build-spec.mjs` write into `site/public/`.
- `articles/`: page details move from `site/build-articles.mjs` into each article's frontmatter, and the blog posts that existed only as HTML join them as Markdown.
- `astro` is a new development dependency. Nothing in the published packages changes, except links in the CLI's README and its GitHub Action template.
- `.github/workflows/pages.yml` and the tests (`site/test/`, run by `npm test`).
- lat.md sections this touches: [[publishing#Website]], [[publishing#Roles guides]], [[publishing#Practical guides]], [[publishing#Query cheat sheet]], [[publishing#Ontology gallery]], [[rdf#Typed Graph Schema]].
- What binds the area: the privacy policy says the site loads nothing from third parties, sets no cookies and stores only the theme choice ([[publishing#Website]]). Search has to respect that.
- Requirements added: [[openspec:website#Addresses stay]], [[openspec:website#One build for the website]], [[openspec:website#One frame for every page]], [[openspec:website#Page for missing addresses]], [[openspec:website#Text pages written in Markdown]], [[openspec:website#Blog list from the articles]], [[openspec:website#Documentation split into pages]], [[openspec:website#Documentation navigation]], [[openspec:website#Old documentation links forward]], [[openspec:website#Links reach their target]], [[openspec:website#Documentation search]], [[openspec:website#Page contents on phones]], [[openspec:website#Command help from the command line]], [[openspec:website#Query cheat sheet from Markdown]].
