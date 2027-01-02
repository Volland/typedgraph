# Design

## Context

See proposal.md for the motivation. Notes are read by several line-based readers: edges, sections, headings, chunks and search text. Each would need its own idea of what MDX is.

## Goals / Non-Goals

**Goals:**
- An `.mdx` note gives what the same text as `.md` gives, without false findings from its JavaScript.
- A page that tg reads fully still builds with MDX.

**Non-Goals:**
- Running components or following imported snippets.
- Links in component attributes, such as `<Card href="/setup">`.
- `.mdx` files in the docs folder, which `lat check` rejects.
- Other hosts: Obsidian, VS Code, the sidecar.

## Decisions

**1. MDX is converted to Markdown before any reader sees it.** One function takes the JavaScript out and keeps every line number, so findings point at the right line and no reader knows about MDX.
- Rejected: MDX rules in each reader. They would drift apart.

**2. A light reader, not the MDX compiler.** It balances braces, strings and tags.
- Rejected: `@mdx-js/mdx`. It adds about a hundred packages to a bundled CLI and refuses a whole page for one syntax error, where a check should still read the rest.

**3. Edge properties are written with escaped braces.** `\{since: "2.3"\}` is MDX's own way to show a brace, and the page shows what a Markdown page would.
- Rejected: reading `{since: "2.3"}`. MDX fails to build the page, so tg would approve a page nobody can publish. The edge is read, its properties are not, and `tg check` warns.

**4. Text after a tag on the same line starts no heading and no edge line,** because MDX reads it as inline text.

**5. Section ids keep `.mdx`,** as AsciiDoc ids keep `.adoc`, so `setup.md` and `setup.mdx` cannot share an id. Lookups work without the extension.

**6. A `.md` link falls back to `.mdx`.** A Markdown link without an extension is read as `.md` before it is resolved, and such links are the usual form on documentation sites. The fallback applies only when no `.md` file matches.

**7. Behind a role, a component that links a hidden note is redacted whole.** MDX pages link through `<Card href>` and `<Link to>`, and `tg section` shows the page as written, so the redaction of `<a href>` now covers any tag with `href` or `to`.

**8. MDX needs an entry that ends in `.mdx`.** Existing folder entries keep their meaning, so an upgrade brings no new findings.
- Rejected: folders that take in `.mdx` as well. A docs site would get findings for pages nobody asked tg to read.

**9. `.mdx` files stay code.** Annotations in MDX were read before, and `lat check` reads them too. A page can be a note and hold annotations: its edge lines come from the note, its `@tg:` comments from the scan. The `code` setting can leave pages out.
- Rejected: leaving MDX notes out of the scan. An annotation would vanish when its page becomes a note.
