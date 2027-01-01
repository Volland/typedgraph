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
