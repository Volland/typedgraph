---
type: Constraint
source: "GitHub Pages, and the privacy policy of typedgraph.org"
openspec: [website]
---
# Website Constraints

Rules the website has to respect whatever it is built with. See [[website-build]].

## Published links cannot change

READMEs on npm, articles elsewhere and bookmarks link to pages and anchors of typedgraph.org. Nobody can update them, so an address that was published has to keep working.

- constrains:: [[website-build#Astro keeps every address]] {strength: must, note: "requirement Addresses stay in the website spec"}

## Nothing leaves the reader's browser

The privacy policy (`datenschutz.html`) says the website loads nothing from third parties, sets no cookies and stores only a few display settings, which it lists. A feature that breaks this needs a new policy first.

- constrains:: [[website-build#Generated files stay out of Git]] {strength: should, note: "requirement One build for the website in the website spec"}

## Only static files are served

GitHub Pages serves files and runs no code, so the website cannot answer a request differently depending on who asks or redirect an address on the server.

- constrains:: [[website-build#Astro keeps every address]] {strength: must}
