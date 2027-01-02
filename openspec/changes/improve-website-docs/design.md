## Context

`site/` holds 46 flat HTML files that repeat one header and footer, two scripts that generate HTML (`build-articles.mjs`, whose output is committed, and `build-spec.mjs`, whose output is not) and a bundle step for the live demo. `.github/workflows/pages.yml` copies the files it knows about. The documentation is one 74 KB page that about 100 links in the repository point into.

Constraints that bind the design:

- The privacy policy (`datenschutz.html`) promises no third-party requests, no cookies and no storage besides the theme choice. It binds search and everything the build adds.
- GitHub Pages serves static files only, so forwarding an anchor cannot happen on a server. It binds the forwarding of old links.
- Published links cannot be changed: old READMEs on npm, articles elsewhere and bookmarks. They bind all page addresses and documentation anchors.

## Goals / Non-Goals

**Goals:**
- Documentation in pages a reader can scan, find by searching and read on a phone.
- One layout and Markdown for text, so a page is added by adding a file.
- Every address and anchor in use today keeps working.

**Non-Goals:**
- New wording. Each section keeps its text; a topic page gains only a title and a one-line introduction.
- A new look for the other pages, or moving card-based pages (home, agents, teams and similar) to Markdown.
- Search over the blog, the guides or the specification.
- Versioned documentation.

## Decisions

**1. Astro with the `preserve` page format.** Astro builds static files, takes existing HTML pages unchanged as pages, and renders Markdown collections with layouts. `build.format: 'preserve'` keeps `install.html` as `install.html`, and allows both `docs.html` and `docs/index.html`. Rejected: extending `build-articles.mjs` by hand, because it would grow into a small site generator without layouts or a development server; Starlight, because it brings its own look, page addresses without `.html` and a different search field than the approved mockup. `motivated_by` the published addresses.

**2. HTML pages move first, then become Markdown.** The first step moves the files and changes only how they are built, so its output can be compared with the old site. Only then are text pages converted, and the rendered text is compared again. Mistakes in the content that come up are fixed in commits of their own.

**3. Articles stay in `articles/`, with their page details in frontmatter.** An article that names a `page` is published there; one that does not stays unpublished. The documentation lives in `docs/user-guide/`, beside the decisions and research in `docs/`, so readers of the repository find it without knowing how the website is built. Rejected: one table of pages in a script, as today, which is easy to forget when a file is added.

**4. Anchors are written down in the Markdown.** A heading may end with `{#anchor}`. Without it the anchor comes from the heading text. Existing anchors are explicit, so rewording a heading does not break a link. `motivated_by` the published links.

**5. Old anchors are forwarded by a script in the overview.** The build writes the table of former anchors into `docs.html`, and a small script there replaces the address before the page is drawn. Without JavaScript the reader lands on the overview, which links every page. Rejected: keeping the full text at `docs.html`, which would leave two copies for readers and search engines.

**6. Search is a small index built with the site.** The build writes one JSON file with the title, page and text of every section. The browser loads it when the field is first used and searches it locally. Rejected: a hosted search service, which the privacy policy rules out; Pagefind, which ranks pages rather than the sections readers look for and adds a WebAssembly bundle for an amount of text that fits in one small file. `motivated_by` the privacy policy.

**7. `site/public/` holds what is copied as it is.** Images and styles move from `site/assets/` to `site/public/assets/`. The specification, the namespace page and the demo bundles are generated there and not committed. The ontology downloads are an Astro content collection, so Astro keeps them between builds.

## Risks / Trade-offs

- [Astro rewrites a page in a way nobody notices] → The old and new output are compared page by page while converting, and the tests check addresses, anchors and links on every run.
- [Building the site in the tests costs time] → One build, shared by all website tests.
- [Astro adds many development packages] → They are used only to build the site. Nothing published to npm or Obsidian depends on them.
- [Old links without JavaScript lose their anchor] → They still reach the overview.

## Migration Plan

Each step leaves a working site and is its own commit. Going back means reverting the merge, as every address stays valid in both versions.
