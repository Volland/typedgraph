# Design

## Context

See proposal.md for the motivation. Facts that shape the approach, measured in this repository on 2026-12-31:

- 687 OpenSpec requirements (620 active in 55 capabilities, 67 pending) with 1,509 scenarios. `tg trace` reads all of it in about 0.75 s, so the whole model can be rebuilt after a change.
- 676 of the 687 count as documented, almost all because a file names their whole capability. `lat.md/cli.md` alone names 22 capabilities. File-level links therefore say little about which design intent belongs to a requirement.
- Declarations often carry both kinds of links: `traceRequirements` implements [[openspec:tg-trace#Trace command]] and [[cli#Requirement trace]]. That pair connects a requirement to a section, and nothing shows it today.
- A requirement has up to 11 implementing places (median 1); one function implements up to 10 requirements.

## Goals / Non-Goals

**Goals:**
- One screen answers "what is this requirement, where is it, what proves it and why is it so", without leaving the page.
- The same answers as `tg trace` and `tg section`, from the same code.

**Non-Goals:**
- Replacing `tg trace --html`, which stays the report for CI and publishing.
- Interfaces that let other spec frameworks plug in. The ids already carry their scheme, so adding them later needs no new addresses.

## Interface

Three views share a top bar with search. The requirement view is the main one:

```text
+------------------------------------------------------------------+
| project   Overview  Requirements  Design docs   [ search      / ]|
+-------------+--------------------------------+-------------------+
| All|Gaps|Pen| tg-trace / spec.md:41          | Implements this   |
|             | Trace command                  | traceRequirements |
| tg-search   | Code linked in 2 places ...    | trace.ts:52       |
| tg-trace    | The system SHALL print ...     |                   |
|  o Reader   |                                |  50 // ...        |
|  o Trace c. | Scenarios and their tests      |  52 // marked     |
|  o HTML r.  |   Full trace   When / Then     |  54 function ...  |
| tg-upgrade  |   [ test name, file:line ]     |                   |
|             | Implementing code  [ ] [ ]     | Also linked here  |
|             | Design intent      [ ]         |   other links     |
+-------------+--------------------------------+-------------------+
```

- The test sits under the scenario it verifies, not in a separate list, because that is the link `tg` has and the other tools lack.
- The right pane keeps the requirement in sight while its code is read, and "Also linked here" is the way from code to other requirements.
- A gap is an open ring, a complete requirement a filled dot, so the difference does not rest on color.
- On a phone the list opens from a menu button and the source replaces the requirement, with a way back.
- Colors come from `site/assets/style.css`; the font is the system's, since nothing is loaded from elsewhere.

## Decisions

**1. A package of its own, not `tg explore`.** The browser app adds weight that every `npx @typedgraph/cli` run in CI would download. Rejected: a `tg` subcommand; it could later start this package. Motivated by [[cli#Packaging]], whose rule that only the CLI is published this decision amends.

**2. Read the project in process, not through `tg --json`.** The explorer bundles `Project` from `packages/cli/src/project.mts`. Rejected: running the installed `tg`, which would tie the pages to whichever version is there and lacks section and source data in one call. Rejected for now: moving `Project` to its own package, which touches every command for one more reader. Consequence: the explorer and an older installed `tg` can disagree, so both are released with the same version.

**3. Rebuild everything, swap when done.** While a page is open, the server compares the files' times and sizes once a second (about 40 ms for this repository's 2,000 files). After a change it builds a new model and replaces the old one only if that worked; open pages are told over server-sent events and fetch again. Rejected: updating the model in place, which is not worth its bugs at under a second. Rejected: watching folders, which differs between systems and misses changes on container mounts. Rejected: a Reload button, which leaves the reader unsure whether the page is current. Motivated by [[architecture#No parse cache yet]].

**4. Design intent found through shared code, labelled as such.** A section and a requirement implemented by one declaration are shown as connected, naming the declaration. Rejected: listing only frontmatter links, which would show `cli.md` for 22 capabilities. The derivation is a pure function in `core`, so `tg` commands can use it later. It adds no edge to the graph, because nobody wrote that edge.

**5. Svelte, built with esbuild.** Three panes that share a selection, live updates and search are awkward without a view library. Svelte components stay close to HTML, and state that several panes read is plain variables. The script is 127 KB (47 KB compressed), against 40 KB with Preact, which the first version used. Both Svelte and `marked` are bundled, so the published package has no dependencies. Rejected: server-rendered pages without script as in `tg trace --html`, which cannot keep the panes in place.

**6. Markdown rendered without raw HTML.** `marked` runs with a renderer that escapes HTML and accepts only http, https and explorer links; a `Content-Security-Policy` allows script and style from the server itself only, so a mistake in the renderer still runs nothing.

**7. `--host` shares without a password.** It follows the convention of Vite and similar tools: explicit, warned about, and limited by the served-files rule. Rejected: a token in the link, which protects little on plain http and breaks bookmarks at every restart.

**8. Linked words come from outside.** The server takes a list of words, each with its other forms and the section that explains it, and links them after rendering; which words belong on it is decided elsewhere. Rejected: taking every `Concept` section as a word, since here three files are typed so for other reasons and the text would fill with links.

**9. Colors by highlight.js, on the server.** It covers every language `tg` scans, has no dependencies, and only the 14 languages needed are bundled. Rejected: Shiki, whose grammars and engine are many times larger. Markdown gets a small highlighter of its own, because its links have to work.

**10. An editor only on request.** `--editor local:<command>` names the command that opens a file, since the server runs where the files are and the browser may not. Without it, pages copy `path:line`. It is an exception to "the explorer only reads", so each part is narrow: the command comes from the command line alone, as `.tg/explorer.json` arrives with a cloned repository; it runs in a shell, as the person wrote it, but the file's path is handed over as an argument that the shell never reads as a script; only files that the pages show are opened; only the explorer's own pages may ask, told by the `Origin` header; and it starts at most once in 10 seconds. `--editor url:…` is for where browser and editor are on one machine, or the files are on GitHub: the pen is then a plain link, the server runs nothing and no warning is needed. Values need their prefix, so that a command and an address are never mistaken for each other. Templates with variables such as `${file}` are planned and refused until then. Rejected: opening on `GET`, which any web page could set off with an image.

**11. Ready for VS Code.** Running in a VS Code dev container and connecting from VS Code is planned; so that VS Code can show the pages in a frame, the `Content-Security-Policy` does not forbid framing, and requests under a forwarded `localhost` port are accepted already.

## Risks / Trade-offs

- [`npx @typedgraph/explorer` works only after a first publish by an owner of the npm scope] → Until then it runs from a checkout or an `npm pack` file; the pull request says so.
- [Checking times costs a walk of the project every second] → Only while a page is open; otherwise before an answer.
- [A shared function can connect a section that has little to do with the requirement] → The page names the function, and sections that link directly come first.
- [Bundling `Project` pulls in CLI modules] → The build reports the bundle size; if it passes 1 MB, split out what is not needed.
