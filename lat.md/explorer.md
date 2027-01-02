---
type: Decision
openspec: [explorer, explorer-static-site]
---
# Explorer

`@typedgraph/explorer` serves a local, read-only web page on which each OpenSpec requirement stands next to its scenarios, tests, code and design docs, with links both ways.

`npx @typedgraph/explorer` runs `start` in `packages/explorer/src/command.mts`: `dev` serves the project and is the default, `build` writes a static site, and `preview` serves that site. The `Model` in `packages/explorer/src/model.mts` turns a project into plain data, the server hands it out as JSON, and a Svelte app in `packages/explorer/src/web/` draws it. The figures are those of [[cli#Requirement trace]]. Ideas for later are in [[roadmap#Ideas]].

## Separate npm package

The explorer is a second published package and not a `tg` subcommand, because its browser app would weigh on every CI run that downloads the CLI.

- motivated_by:: [[cli#Packaging]] {weight: primary, note: "the CLI is one small file that CI downloads often"}

A `tg` command could still start it later. Both packages are released with the same version. In this repository, `npm run explorer` builds the explorer and runs it on the repository itself; `npm run explorer -- build` passes a command or options on.

## Project read in process

The explorer bundles the CLI's `Project` instead of running the installed `tg`, so one read gives sections, links and source, and the pages do not depend on the version that is installed.

- motivated_by:: [[architecture#Monorepo layout]] {note: "a workspace package can import the reader directly"}

The price is that an older installed `tg` can disagree with the pages. Moving `Project` into another package was rejected for now: it touches every command for one more reader.

## Files checked, not watched

While a page is open, the times and sizes of the project's files are compared once a second. A change builds a whole new model, which replaces the old one only if that worked.

- motivated_by:: [[architecture#No parse cache yet]] {weight: primary, note: "a full read takes under a second, so nothing is updated in place"}

Folder watchers differ between systems and miss changes on container mounts, and one check of this repository's 2,000 files takes about 40 ms. Open pages hear of a change by server-sent events, first that it is being read and then that it was, and fetch again, which keeps their scroll position. Reading blocks the server, so the first message is sent a turn before it. When the files cannot be read, `LiveProject` in `packages/explorer/src/live.mts` keeps the last good model and the pages say so.

## Intent found through shared code

A section and a requirement that one declaration implements are shown as connected, naming the declaration. It is a finding, not an edge, so the graph does not hold it.

- motivated_by:: [[cli#Requirement trace]] {weight: primary, note: "most requirements are documented only by a file that names their whole capability"}

`lat.md/cli.md` alone names over 20 capabilities, so listing files says little about one requirement. [[packages/core/src/openspec/intent.ts#designIntent]] finds, in this order of trust, sections that link to the requirement, sections that share code with it, and files that name it in their frontmatter. Files that name only the capability are kept apart. It is a pure function in `core`, so `tg` commands can use it too.

## Only files tg reads

Source is served only from the docs, specs and source files that `tg` scans. Everything else, such as an ignored `.env` or a link that leads out of the project, is answered as not found.

- motivated_by:: [[explorer#Shared without a password]] {weight: primary}

The request's path is compared with the list of files and never joined to the root first, so there is no path to escape with. A static build holds the text of exactly these files, and the command says that whoever opens the site can read them. [[explorer#Left out in the model]] narrows the list further.

## Left out in the model

Code, tests and docs can each be shown in `full`, as `stats` or not at all (`off`). The model applies this before it names anything, so the server, the build and search never hold what is left out.

- motivated_by:: [[explorer#Data files instead of pages]] {weight: primary, note: "data files would still hold what only the pages hide"}

[[packages/explorer/src/show.ts#areasOf]] tells the area of a file by its path. A code file that also holds tests, as in Rust, belongs to both and is shown only when both are in full; when in doubt, a file is shown less. Spec files belong to no area. At `stats`, only numbers leave the model. Text that is shown stays as written, so a requirement that names a file still does. The tests search every file and answer for marked names, and compare builds with those of a project that lacks the files.

## Shared without a password

`--host` opens the explorer to the network without a password, as development servers do: it is off by default and prints a warning that names who can read what.

A token in the link protects little on plain http and breaks bookmarks at every restart.

## Terminal output like astro dev

The command's output follows `astro dev`: its name, `tg-explorer`, on green, a bar before each link, cyan links. Whether to color is decided by the same function as in `tg`.

- motivated_by:: [[cli#Color output]] {weight: primary, note: "both commands should obey the same variables"}

`shouldColorize` has a file of its own so that the bundle leaves out the CLI's themes. The few styles are in `packages/explorer/src/style.mts`, because `styleText` is missing in early versions of Node 20. There is no `--no-color` option; `NO_COLOR` and `FORCE_COLOR` work.

## Requests by a foreign name refused

A request is answered only when its `Host` header is an IP address, `localhost` or the name given with `--host`. Else a web page could point its own domain at this machine and read the project.

- motivated_by:: [[explorer#Shared without a password]] {weight: primary, note: "without a password, the name is what tells a rebound page apart"}

## Project text never runs

HTML in specs, docs and code is shown as text, links lead only to web pages and to the explorer, and the `Content-Security-Policy` allows script and style from the server alone.

[[packages/explorer/src/markdown.ts#renderMarkdown]] escapes everything it does not make itself. The policy is the second line of defense: text that slips through still runs nothing. It does not forbid framing, so that VS Code can show the pages later.

## Typed parts follow the ontology

An element gets a box when the project's types declare its tag or it has an `id`. Its name and attributes are put into words by one rule, so a project's own elements need no code here.

- motivated_by:: [[elements#Element and section declarations]] {weight: primary, note: "the types say which tags mean something"}
- motivated_by:: [[explorer#Project text never runs]] {weight: secondary, note: "any other tag stays text"}

[[packages/explorer/src/markdown.ts#renderMarkdown]] reads elements and edges with the scanner and parser of `tg`, so pages and queries agree. Only the `outcome` of an option and the `kind` of a consequence replace the tag's name, and given, when, then, input and output are rows. [[packages/explorer/src/edges.ts#describeProps]] words the properties for rows, boxes and the list of sections that link here. An edge line with other text on it stays as written, because a row would drop that text. The heading "Alternatives" is added before the first option when one was not chosen.

## Icons by type

Each type of section has one icon, and all kinds of code symbols share one, before the name in lists and under page titles. The icon carries the name as its label unless that stands beside it, so color and shape are never the only sign.

- motivated_by:: [[explorer#Project text never runs]] {weight: secondary, note: "the policy forbids inline styles, so a page holds each drawing once and refers to it"}

[[packages/explorer/src/icons.ts#typeIcon]] knows the types of the bundled ontology; any other type gets one general icon, because the schema notes have no field for one. The drawings are copied from Lucide, whose package holds far more than the thirty needed. The server and the browser use the same file, as some icons stand in rendered text.

## Text around a link

A section that links here is listed with what its link means; resting on it shows the sentence around the link. An edge has no sentence, so it shows the section's first one and the edge in words.

- motivated_by:: [[explorer#Previews from the answers]] {weight: secondary, note: "the quote stands in the same box"}
- motivated_by:: [[explorer#Project text never runs]] {weight: secondary, note: "a quote must not carry HTML"}

[[packages/explorer/src/quote.ts#quoteAt]] works on the server and hands out parts of plain text, which the browser marks up.

## Previews from the answers

Resting on a link shows what it leads to. The preview is made in the browser from the answer the link's page would get, so the server and a static site need nothing more.

- motivated_by:: [[explorer#One set of answers]] {weight: primary, note: "one more kind of answer would have to be written and compared twice"}
- motivated_by:: [[explorer#Project text never runs]] {weight: secondary, note: "only the words of rendered text are taken, never its HTML"}

[[packages/explorer/src/web/preview.ts#previewOf]] tells from the address what a link leads to. One box in `LinkPop.svelte` serves every link of the page, and the names of capabilities in the list. Only the requirements on the page of a capability have none, as their entries already say as much. The pointer has to rest for half a second, so that moving over a list shows nothing; the keyboard shows it at once. A pointer that comes nearer to an open box keeps it, whatever it crosses, until it turns away or rests: closing after a fixed time alone lost the box on a slow way from a side pane. A link in the left list has its box to the right and one in the right pane to the left, so that no other link is covered. An entry of the right pane counts as its link over its whole area: the link's `::after` is stretched over the entry, so the browser itself treats hovering, clicking and opening in a new tab as on the link, at the price that the entry's text cannot be selected. Every preview starts alike: the type and where it is, as in `Decision in lat.md/cli.md`, or the type and the name where there is no parent, as in `Capability · tg-check`. The preview of a pending change names its requirements, as `tg` does not read `proposal.md`, see [[explorer#Only files tg reads]].

## Tooltips from labels

A control without text has one set of words: its `aria-label` names it to screen readers and is shown as its tooltip. `title` is not used, as browsers show it late, never for the keyboard, and in their own style.

- motivated_by:: [[explorer#Previews from the answers]] {weight: secondary, note: "a link with a preview has no second box"}

One bubble in `Tooltip.svelte` serves the whole page. Where the use is not plain from the name, as on a drag handle, `aria-description` holds the hint and is shown instead. Only buttons, links and icons show their label; on regions, lists, groups, fields and the overview's bar it is for screen readers alone. A dead link is a disabled link with a description, because a plain `span` may not have a label.

The text of a tooltip is at most 240 px wide, so it stays easy to read in a wide pane. The tooltips of the filters sit on the side of their button, and the button draws the corner, so it points at the right one at every width.

## Kinds in search

`kind:` before the words searches one kind, as it is named in the hits. `code:`, `symbol:` and `design:` stand for several kinds, because nobody wants to name every kind of declaration.

- motivated_by:: [[explorer#One set of answers]] {weight: secondary, note: "the same search runs on the server and in a static site"}

[[packages/explorer/src/search.ts#NameSearch]] first looks for a kind of exactly that name, so a project's own type `Design` wins, then for the three words, then for kinds that start with it. The words must be written in full: `d:` means decisions, not all docs. `file:` holds docs files too, since "file" is what their hits are called. Hits stand in the fixed parts Design docs, Requirements, Code and Tests, ten of each at most, so that many files cannot push out the one requirement.

## Text after names

Hits in the text of documents form the last part of the search, below the hits by name. A name says more about what the reader looks for, and a common word is in hundreds of texts.

- motivated_by:: [[explorer#Kinds in search]] {weight: secondary, note: "the parts by name keep their places, and a kind limits the text as well"}
- motivated_by:: [[explorer#Left out in the model]] {weight: secondary, note: "only files that may be shown are read"}

`packages/explorer/src/text.ts` searches passages, one below each heading: requirements, scenarios, docs sections and the parts of the other documents that [[explorer#Only files tg reads]] allows, such as decision records. Proposals and designs of a change are not among them. All words must be in a passage, its name or its place, at least one of them in the text. A passage whose name is found already is not repeated. No index is needed: the texts of this repository are read once per version of the files and then searched in a few milliseconds.

Code is not searched yet. `--full-text-search` therefore takes a level, `off` or `docs`, and refuses `code` and `all` as planned instead of unknown. A static build searches names only, as it would have to publish and load all texts a second time.

## Help in the search

The help on search operators is a list in the browser's script, shown in a modal dialog and searched without a server, so that a static site has it too.

- motivated_by:: [[explorer#Kinds in search]] {weight: primary, note: "nobody guesses that a kind can stand before the words"}
- motivated_by:: [[explorer#Left out in the model]] {weight: secondary, note: "the help holds nothing of the project, so it may always be shown"}

[[packages/explorer/src/help.ts#helpFor]] and the dialog `SearchHelp.svelte` read the same sections, so what is found is what is shown. The help's own title counts as part of each section's title: "search operators" finds the sections on operators although none has the word "search". The dialog is a native `<dialog>`, for which the browser blocks the page behind and handles Esc; tooltips are popovers because only those can lie above it. There is no shortcut for the help, as the line below the results and `?` lead there from the field. Whether Esc is mentioned depends on the pointer, since a browser does not tell whether there is a keyboard.

## Svelte in the browser

Three panes that share a selection, live updates and search are drawn with Svelte 5, which is compiled and bundled with esbuild, so the published package has no dependencies.

The script is 140 KB, 51 KB compressed; with Preact, which the first version used, it was 40 KB. All panes read one shared place from `packages/explorer/src/web/router.svelte.ts`, so none can act on a page that was left. `svelte-check` checks the types of the whole package, because `tsc` alone does not read components.

Pages rendered by the server without script, as `tg trace --html` does, cannot keep the panes in place. The licenses of the bundled libraries are in `dist/THIRD-PARTY-LICENSES.txt`.

## Pane widths in the browser

The reader sets the widths of the list and the right pane by dragging, and the browser's storage keeps them, not the address or `.tg/explorer.json`.

A width suits a screen and a person: in the address it would reach whoever opens a shared link, and in the config everyone in the project. The grid in `packages/explorer/src/web/app.css` holds the least widths, so a smaller window narrows the panes without changing what is stored.

## Room for scrollbars

A pane always keeps the room of its scrollbar with `scrollbar-gutter: stable` and takes it from its own space at the edge, so the scrollbar seems to lie over the pane and moves no text.

CSS can neither lay a scrollbar over content nor tell its width, which depends on the system and is zero where it floats. `Panes.svelte` therefore measures a hidden box that always has one and passes the width on as `--bar`. What reaches to the edge of the right pane, as the lines of a source do, ends before the scrollbar.

## Smooth only within a page

The panes have `scroll-behavior: smooth`, so that a jump within a page is seen. Opening another page, going back and showing a source use `behavior: 'instant'`.

The property also holds for scrolling by script, so each new page would glide up from where the last one was left. It is set only without `prefers-reduced-motion`.

## Panes scroll by themselves

Only what a pane shows itself may move it: the middle pane follows the page's id and element, not the whole address, and the lists bring an entry into view only when they come or are filtered.

The source that is shown stays until the next one is there, as an empty pane would lose its position. `SourceView.svelte` then sets the position again, because the browser's scroll anchoring would follow a line that both sources have by chance. The price is that the marked line of the new source can be out of view.

## Colors by highlight.js

Source is colored on the server by highlight.js, bundled with only the languages needed. Markdown files get a small separate highlighter, because their links have to work.

Shiki was rejected: its grammars and engine are many times larger. `highlightLines` in `packages/explorer/src/highlight.mts` closes and reopens the tags of comments and strings that span lines.

## Links of comments only

A `[[link]]` in shown source is clickable only inside a comment, because `[[` also starts a nested list or a test's sample text. An annotation's link works in every file.

- motivated_by:: [[explorer#Colors by highlight.js]] {weight: primary, note: "the coloring tells what a comment is"}
- motivated_by:: [[explorer#Project text never runs]] {weight: secondary, note: "the links are added to text that is already escaped"}

`linkComments` in `packages/explorer/src/highlight.mts` finds its targets as the Markdown view does, so that a link leads to the same page in both and gets the same preview. In a whole file the declaration that is shown has a yellow background, from the lines `tg` scans for it. A test has none, as its end is not known. Linked lines keep their purple mark.

## Data files instead of pages

`build` writes the server's answers as JSON files next to the same browser app, so a static site needs no second renderer.

- motivated_by:: [[explorer#Svelte in the browser]] {weight: primary, note: "panes, filters and search need the app anyway"}

`buildSite` in `packages/explorer/src/build.mts` groups the answers by capability and docs file, which keeps the number of files near the number of source files. Each page carries the way to the top of the site, from which `own` in `packages/explorer/src/web/site.ts` builds every link, so one build works below any path and needs no option for it. A hash of the content is added to every request, or a browser could mix two builds. `tg trace --html` stays the small report of figures, see [[cli#Requirement trace#HTML report]].

## One set of answers

The app asks the same questions in both cases: the server answers them from the project, and `builtAnswers` from the files of a build. A test compares the two for every page of a project.

- motivated_by:: [[explorer#Data files instead of pages]] {weight: primary, note: "two sources for one app must not drift apart"}

What depends on more than an id is computed in the browser by the functions the server uses: [[packages/explorer/src/source.ts#excerpt]] cuts the part around a line out of the whole file, and [[packages/explorer/src/search.ts#NameSearch]] searches the names. [[packages/explorer/src/built.ts#builtAnswers]] gets a function that loads a file, so tests run it without a browser.

## Only an own folder is replaced

`build` writes into a new or empty folder or over an earlier build, which `explorer-build.json` shows. Of an earlier build it removes only what a build holds, so a `CNAME` stays.

The marker also keeps a build that lies in the project out of the explorer and of the next build. `tg` and `lat` do scan it, so its data files write `@` as `\u0040` and hold nothing that reads as an annotation. The default folder is `.tg/dist/explorer`, beside the other files `tg` derives. `build` adds a `.gitignore` to `.tg/dist/` when there is none, as a project's committed `.tg/.gitignore` may not list it.

## A config file of its own

`.tg/explorer.json` holds the explorer's options for a project: `out`, the folder of the static site, the levels `includeCode`, `includeTests` and `includeDesign`, and `fullTextSearch`. Each key is named like the option that overrides it.

- motivated_by:: [[explorer#Separate npm package]] {weight: primary, note: "a package of its own keeps its options apart from those of tg"}

`readConfig` in `packages/explorer/src/config.mts` checks the file. It is not part of [[architecture#Shared project config]], which the editors read and whose schema refuses unknown keys. An unknown key stops the command, as a typo would otherwise build into another folder unnoticed. `out` must lie inside the project, because the file comes with a cloned repository, and is then checked as in [[explorer#Only an own folder is replaced]]. `dev` reads the levels again when the file changes, see [[explorer#Left out in the model]].

The level of the design docs is not called `includeDocs`: that name is kept for the documentation written for users, which the explorer does not show as an area of its own yet.

## Buttons on the path's line

Every file path has a button to copy it, seen only with the pointer on its line, as a page full of them would be hard to read. The eye for the whole file is in the right pane only, where the file is shown.

They lie over the end of a long path instead of taking room from it, so that nothing moves when they appear. A card or an entry is a link as a whole, whose area covers the path, so `packages/explorer/src/web/FilePath.svelte` tells by the pointer's height whether it is on the line. A page that shows one file has room for all of it and needs no eye.

Above a title the path is part of a line of text. Its buttons take no width there and stick to the right end of the line when they would pass it, so they stand beside the path where there is room and over its end where not. Keeping them beside its last word, with breaks after slashes, was tried and dropped: the path then broke differently because of buttons that are mostly unseen. On a touch screen they always show, so there they take their room and cover nothing.

## Words come from outside

Words of the project's own language, such as "annotation", are linked wherever they occur, from a list the server is given. Which words belong on it is decided elsewhere; without a list nothing is linked.

Taking every `Concept` section as a word was rejected: several files are typed so for other reasons, and the text would fill with links. [[packages/explorer/src/words.ts#linkWords]] works on the rendered text and leaves links, headings and code blocks alone. No option or config key gives the list yet; `LiveProject` in `packages/explorer/src/live.mts` takes it as a parameter.
