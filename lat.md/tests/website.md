---
type: Scenario
lat:
  require-code-mention: true
---
# Website Tests

Test specifications for the built website. `site/test/` builds it once into `site/dist/` and checks the result. See [[website-build]].

## Former pages exist

Every address in `site/test/former-pages.json`, the pages published before Astro, is a file in the build.

## Nothing from other origins

No page loads a script, style sheet, icon, image or video from another origin.

## Missing address in a folder

Opened as `docs/cli/edgs.html`, `404.html` names that address, and its style, logo and links are files of the website. It has no navigation or footer, and search engines are asked not to list it.

## Article from Markdown

Every article that names a `page` in its frontmatter has that page, with its title, description and heading, and its links to other articles lead to pages instead of `.md` files.

## Unpublished article

An article without a `page`, such as `articles/intent-graph-not-generated.md`, appears on no page.
