---
type: Decision
openspec: [tg-cli, symbol-provider, tg-annotations, code-layer, tg-write, tg-roles]
---
# MDX Notes

`.mdx` files matched by a `notes` entry that ends in `.mdx` are read like Markdown notes. These are the choices behind which MDX syntax tg reads and what it leaves out.

The CLI is the only host: the Obsidian plugin, VS Code and the sidecar do not read `.mdx` as notes, though the code layers of the plugin and VS Code read its annotations, and the docs folder stays Markdown-only because `lat check` rejects other files there. See [[cli#Markdown notes]] and the specs in [[tests/mdx-notes]].

## Converted before reading

[[packages/core/src/mdx.ts#mdxToMarkdown]] turns an MDX file into the Markdown its readers see and keeps every line number, so no reader of edges, sections, chunks or search text knows about MDX.

It takes out `import` and `export` blocks, JSX tags with their attributes, and `{expressions}`. What stands between tags is Markdown and is read as if it stood at the margin, because MDX has no indented code. Text after a tag on the same line is inline in MDX, so it starts no heading and no edge line. [[packages/core/src/mdx.ts#noteMarkdown]] applies it by extension. It is not idempotent, so a reader applies it once, to the text of the file.

- motivated_by:: [[cli#Markdown notes]] {since: "0.48"}

## Light reader instead of the compiler

The reader balances braces, strings and tags itself. The MDX compiler would add about a hundred packages to a bundled CLI and refuse a whole page for one syntax error.

What nothing closes is kept as text, and an `export` whose brackets do not balance ends at the first blank line, so a mistake never swallows the page. Checked against the compiler's parser on the 311 MDX pages of one large documentation set, it found the same headings at the same lines in all of them. A regular expression that holds a brace or quote can still mislead it.

- motivated_by:: [[mdx#Converted before reading]] {since: "0.48"}

## Edge properties escape their braces

MDX reads `{…}` as JavaScript, so an edge line in an MDX note writes its properties as `\{since: "2.3"\}`, which MDX renders as plain braces.

An unescaped block fails the site's build. tg reads such an edge without its properties, and [[packages/core/src/mdx.ts#mdxPropsDiagnostics]] warns with the code `mdx-edge-props`, so a page that passes `tg check` cleanly is one MDX can build.

- motivated_by:: [[edge-syntax#Inline edge form]] {since: "0.48"}

## Comments in the MDX form

MDX has no HTML comments, so `{/* @tg: … */}` is converted to `<!-- @tg: … -->`, also over several lines. Whatever tg reads from that comment in Markdown it reads in MDX.

So an edge in a comment that readers do not see ([[edge-syntax#Edges in comments]]) works in MDX too, with plain braces, because the whole comment is JavaScript already. An evidence block (`tg:evidence`) is converted the same way, and every other comment is left out. HTML comments stay as written, since Docusaurus accepts them.

- motivated_by:: [[mdx#Converted before reading]] {since: "0.48"}

## Links and ids

A link without an extension finds an `.mdx` page, and section ids keep the extension, so `setup.md` and `setup.mdx` in one folder never share an id.

A bare wiki link that matches both in one folder is ambiguous; in different folders the nearest wins, as among `.md` files. [[packages/core/src/edges/parse.ts#markdownTarget]] gives a Markdown link without an extension `.md`, so [[packages/core/src/graph/resolve.ts#pathResolver]] lets a `.md` target fall back to `.mdx` when no `.md` file matches. That also accepts a link written with `.md` to a page that is now `.mdx`.

- motivated_by:: [[asciidoc#Ambiguous across formats]] {since: "0.48"}

## Components behind a role

`tg section` shows a page as written, so a component that links a hidden note would give its name and title away. A tag with `href` or `to` that names one is redacted whole, as `<a href>` is.

[[packages/core/src/roles/redact.ts#redactLinks]] does it for Markdown notes too, which may hold the same tags. The props of a component that names no hidden note stay as written.

- motivated_by:: [[mdx#Links and ids]] {since: "0.48"}

## Notes that hold annotations

An `.mdx` file is scanned for code annotations whether or not it is a note, as `lat check` does. An edge in an `@tg:` comment counts once.

With the code layer on, [[packages/core/src/latmd/graph.ts#buildLatGraph]] takes it from the annotation. It stays an edge of the note when the layer is off, when `code` leaves the page out, when the comment spans lines the scan does not read, or when it links a whole note, which no annotation reaches; so no comment loses its edge. `tg check` reports the link of such a comment once, and accepts one that ends at a whole note.

[[packages/core/src/code/annotations.ts#scanAnnotations]] passes over `@tg: {…}` in MDX, which holds properties for readers of the note and is no edge. The `code` setting ([[cli#Code files]]) leaves pages out of the scan.

- motivated_by:: [[cli#Code files]] {since: "0.48"}

## MDX parts as code

Sections, elements with an `id` and exports of an `.mdx` file are code symbols, so an `@tg:` comment can say that one of them implements a requirement.

[[packages/core/src/code/mdx-parts.ts#scanMdx]] finds them with the reader that converts the file, so `docs/login.mdx#Login#Sign in` and `docs/login.mdx#^form` are the ids links already use. A comment attaches to the part right below it, else to the innermost part around it, else to the file. The file-level fallback warns in other languages, but not here, where a whole document is a sensible source.

- motivated_by:: [[mdx#Notes that hold annotations]] {since: "0.48"}

## Annotated note is one node

An `.mdx` note that holds annotations keeps its node, title and types, gains the label `CodeFile` and contains its annotated parts. Two nodes with one path would split its edges.

Edges from its annotations carry `code` on the graph edge, so the ontology check judges an edge line by the note's type and only a comment as code. A link to any part ends at the note. Roles treat it as a note: when it is hidden, [[packages/core/src/roles/visibility.ts#roleVisibility]] hides its parts, and `tg refs` and `tg section` leave its annotations out.

- motivated_by:: [[mdx#MDX parts as code]] {since: "0.48"}
