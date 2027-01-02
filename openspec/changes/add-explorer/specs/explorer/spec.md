# Spec Delta

## Purpose

Defines the `@typedgraph/explorer` command: a local, read-only web interface for exploring OpenSpec requirements and their links to code, tests and design docs.

## ADDED Requirements

### Requirement: Start command
`@typedgraph/explorer` SHALL find the project root as `tg` does, or use `--dir`, start a web server, print a link to it and run until it is interrupted.

#### Scenario: Started in a subfolder
- **WHEN** the command runs in a subfolder of a project that has `lat.md/` and `openspec/`
- **THEN** it prints an `http://localhost:<port>/` link that answers with the explorer of that project

#### Scenario: No project
- **WHEN** no parent folder has `lat.md/`, `tg.md/` or `.tg/`
- **THEN** it says to run `tg init`, starts no server and exits 2

#### Scenario: No OpenSpec requirements
- **WHEN** the project has a docs folder but no OpenSpec requirements
- **THEN** the server starts, the design docs can be read, and the requirements page says that `openspec/specs` has none

### Requirement: Port choice
The command SHALL use a fixed default port, take the next free one when it is in use, and use exactly the port given with `--port`.

#### Scenario: Default port in use
- **WHEN** another program listens on the default port
- **THEN** the server starts on a later port and the printed link names that port

#### Scenario: Given port in use
- **WHEN** `--port 5000` is given and port 5000 is in use
- **THEN** the command says so and exits 2

### Requirement: Network exposure
The server SHALL accept connections from this machine only, unless `--host` is given. `--host` alone SHALL listen on every address and `--host <address>` on that one; the command SHALL then print a link for each reachable address and warn that anyone who can reach it can read the project's specs, docs, code and tests, as far as they are shown.

#### Scenario: Local by default
- **WHEN** the command runs without `--host`
- **THEN** the server listens on a loopback address only

#### Scenario: Shared on the network
- **WHEN** the command runs with `--host` on a machine that has a network address
- **THEN** it prints the local link, a link with that address, and the warning

### Requirement: Colored output
In a terminal that shows color, the command SHALL print its name, `tg-explorer`, on a green background, links in cyan, warnings in yellow and errors in red, as `astro dev` does. It SHALL decide on color as `tg` does without `--color` or `--no-color`, separately for standard output and standard error, and the text SHALL be the same with and without color.

#### Scenario: Terminal with color
- **WHEN** the command runs with `--host` in a terminal that shows color
- **THEN** its name has a green background, the links are cyan and the warning is yellow

#### Scenario: Plain output
- **WHEN** the output goes to a pipe, or `NO_COLOR` is set, and `FORCE_COLOR` is not
- **THEN** it has the same text and no escape sequence

### Requirement: Foreign requests refused
The server SHALL refuse a request whose `Host` header is neither an IP address, `localhost` nor the name given with `--host`, so that a web page elsewhere cannot read the project through the reader's browser.

#### Scenario: Rebound name
- **WHEN** a request arrives with `Host: evil.example`
- **THEN** the answer is 403 and holds no project content

### Requirement: Read only
The server SHALL NOT write to the project and SHALL answer only `GET` and `HEAD` requests.

#### Scenario: Write request
- **WHEN** a `POST` request arrives
- **THEN** the answer is 405 and no file in the project changes

### Requirement: Served files
The server SHALL serve source only from the files `tg` reads for the project: its docs, OpenSpec specs and scanned source files. Any other path SHALL be answered as not found.

#### Scenario: Ignored file
- **WHEN** a request asks for the source of `.env`, which `.gitignore` lists
- **THEN** the answer is 404

#### Scenario: Path outside the project
- **WHEN** a request asks for `../secret.txt`, or for a link in the project that leads outside it
- **THEN** the answer is 404

### Requirement: Buttons beside a path
Each file path that a page shows as a place SHALL be followed by a button that copies it and, in the right pane only, one that shows the whole file. They SHALL show only for the pointer on that line or the keyboard on one of them, and always on touch, without moving anything. Where a line has no room for both, they SHALL lie over the end of the path, and SHALL not cause a line break. In a card or entry that is all link, they SHALL act without following it.

#### Scenario: Pointer on the line
- **WHEN** the pointer rests on the line with the path of a card
- **THEN** the buttons of that path show and no others, and they are gone when it moves to the title above

#### Scenario: No room beside the path
- **WHEN** a path fills its line, in a card, an entry or above the title of a page
- **THEN** its lines break as they would without buttons, which lie over its end instead of on a line of their own

#### Scenario: Button on a card
- **WHEN** the reader copies the path of a card with its button
- **THEN** the clipboard holds the path and the page stays as it is, while choosing the path itself opens the place

#### Scenario: Keyboard and touch
- **WHEN** the keyboard reaches a button, or the screen is a touch screen
- **THEN** the buttons of that path show without a pointer on them

#### Scenario: Whole file from the right pane
- **WHEN** the reader chooses "Show whole file" beside an entry of the right pane
- **THEN** the right pane shows all lines of that file, and no path in the middle of the page has this button

### Requirement: Safe pages
Pages SHALL show HTML in specs, docs and code as text, SHALL NOT run script from project content, and SHALL load nothing from other hosts, so that the explorer also works offline.

#### Scenario: Script in a requirement
- **WHEN** a requirement's text holds a `<script>` element and a link to `javascript:alert(1)`
- **THEN** the page shows the element as text and the link leads nowhere

### Requirement: Overview page
The overview SHALL show how many active requirements have linked code and a test for every scenario, those that lack one or both, the capabilities ordered by gaps, and each pending change with its requirement count. Pending requirements SHALL NOT count in the totals.

#### Scenario: Same figures as tg trace
- **WHEN** the project has active and pending requirements, some with gaps
- **THEN** the totals and the figures per capability equal those computed from `tg trace --json` for active OpenSpec requirements

### Requirement: Requirements behind a figure
Resting on a figure of the overview that counts requirements by what they have or lack, or on its part of the bar, SHALL list the requirements behind it until the pointer leaves, with the hint "Click to set filter" while no filter is set; choosing it SHALL keep the list until "Clear filter" or another figure is chosen.

#### Scenario: Part of the bar
- **WHEN** the reader chooses "58 lacking both", or the part of the bar that stands for it
- **THEN** the page lists these 58 requirements with their capability, code and tests in place of the capabilities, until the filter is cleared

#### Scenario: Only rested on
- **WHEN** the reader rests on "58 lacking both" and moves on without choosing it
- **THEN** the 58 requirements are listed with a hint that a click keeps them, and afterwards the capabilities are back

### Requirement: Requirement list
The requirements view SHALL list OpenSpec requirements, and none of other frameworks, by capability, each marked by shape and color as complete or with a gap, with filters for all, gaps and pending. Each capability SHALL open and close, with an arrow that shows its state. The one of the shown page SHALL be open, its entry in view when the list opens. An open one SHALL start with an "Overview" entry for its page. Each SHALL say on demand what its count means, and each filter what it shows.

#### Scenario: Gaps filter
- **WHEN** the reader chooses the gaps filter
- **THEN** only active requirements without linked code or with an untested scenario are listed

#### Scenario: Meaning of a count
- **WHEN** the reader points at the count of a capability, or moves to its name with the keyboard
- **THEN** a hint says "7 of 11 requirements are complete (i.e. code is linked, and every scenario has a test)", with the numbers of that capability

#### Scenario: Meaning of a filter
- **WHEN** the reader rests on the gaps filter, or moves to it with the keyboard
- **THEN** a hint says that it shows only requirements with no code linked, or with a scenario that has no test

#### Scenario: Far down the list
- **WHEN** the address of a requirement is opened whose entry is below the visible part of the list
- **THEN** the list shows that entry

#### Scenario: Other framework
- **WHEN** the project also has ADRs
- **THEN** the list holds no ADR

### Requirement: Requirement page
A requirement's page SHALL show its rendered text, file and line, each scenario with the tests that verify it, tests that verify the requirement as a whole, the code that implements it, and its design intent. Its counts of code, tests and sections SHALL lead to these parts of the page, where the page has them. The reader SHALL be able to show only the scenarios with or without a test, and to show all again with "Clear filter". Using this filter SHALL NOT move it.

#### Scenario: Linked requirement
- **WHEN** a requirement has an implementing function and one of its two scenarios has a test
- **THEN** the page shows the function with its file and line, the test under its scenario, and the other scenario as having no test

#### Scenario: Nothing linked
- **WHEN** no code implements a requirement
- **THEN** the page says so and, above the scenarios, offers the `implements` annotation for that requirement to copy

#### Scenario: Jump to a part
- **WHEN** the reader chooses "Code linked in 2 places" on a requirement's page
- **THEN** the page moves to its implementing code, and the keyboard goes on from there

#### Scenario: Only untested scenarios
- **WHEN** a requirement has one scenario with a test and two without, and the reader chooses "Untested"
- **THEN** only the two are shown, until the filter is cleared

#### Scenario: Filter stays in place
- **WHEN** the reader chooses, changes or clears the filter, also near the end of a scrolled page
- **THEN** its buttons keep their place and size

### Requirement: Capability page
Each capability SHALL have a page with the path of its spec, its purpose, how many of its requirements have code and of its scenarios a test, its requirements with the first paragraph and figures of each, and the design docs that name it or link to one of its requirements. Requirements that a change adds SHALL stand apart. The name of a capability above a requirement and in the overview SHALL lead to it.

#### Scenario: From the list
- **WHEN** the reader chooses "Overview" below a capability in the list
- **THEN** its page is shown with its requirements, and choosing one leads to that requirement

#### Scenario: Design docs of a capability
- **WHEN** one doc names a capability in its frontmatter and a section links to one of its requirements
- **THEN** both are listed, each with how it was found

#### Scenario: Whole spec as Markdown
- **WHEN** the reader chooses Markdown on the page of a capability
- **THEN** its whole spec is shown, without a marked part

#### Scenario: Only in a change
- **WHEN** only a change has requirements for a capability
- **THEN** its page names the change and shows these requirements, and the list shows it among the pending ones

### Requirement: Links are not results
The explorer SHALL describe an annotation as a link (code linked, has a test) and SHALL NOT state that a test passes or that a requirement is fulfilled.

#### Scenario: Linked test wording
- **WHEN** every scenario of a requirement has a verifying annotation
- **THEN** the page says how many scenarios have a test, not that they pass

### Requirement: Pending requirements
A requirement from an unarchived change SHALL be marked as pending with the change's name. An active requirement that a pending change modifies, removes or renames SHALL name that change.

#### Scenario: Modified by a change
- **WHEN** change `add-x` has `Check` under `## MODIFIED Requirements`
- **THEN** the page of the active `Check` names `add-x` and links to the pending version

#### Scenario: Version in the same view
- **WHEN** the reader goes from one version of a requirement to the other while its Markdown file is shown
- **THEN** the other version is shown as Markdown too, and as the rendered page when coming from that

### Requirement: Design intent links
A requirement's page SHALL list the docs sections that link to it, sections implemented by the same declaration as the requirement, and docs files whose frontmatter names it, and SHALL say for each how it was found. A file that names only the whole capability SHALL be listed apart from these.

#### Scenario: Shared declaration
- **WHEN** one function has `implements` annotations for a requirement and for a docs section
- **THEN** the requirement's page lists the section and names the function that connects them

#### Scenario: Capability in frontmatter
- **WHEN** a docs file names only the requirement's capability in `openspec:`
- **THEN** the page lists the file as explaining the whole capability

### Requirement: Source view
Choosing a code, test or docs link on a requirement's page SHALL show the source beside the requirement, at the linked line and with it marked, together with the other requirements and sections linked from the same place. Where only a part of the file is shown, a button SHALL show the whole file and lead back to the part. A page that shows a file on its own SHALL show all of it, at the linked line, without such a button.

#### Scenario: Code beside the requirement
- **WHEN** the reader chooses an implementing function that also implements a second requirement
- **THEN** its source is shown with the annotation's line marked, and the second requirement is a link

#### Scenario: Whole file
- **WHEN** the reader chooses "Show whole file" beside the path of a source shown in part
- **THEN** all lines of the file are shown, and the same button shows only the part again

### Requirement: Shown declaration
Where a whole file is shown for a function, class or other declaration, the lines of the declaration SHALL have a subtle yellow background. The marks of linked lines SHALL take precedence over it.

#### Scenario: Function in a whole file
- **WHEN** the reader shows the whole file of an implementing function that has a linked line in its body
- **THEN** the function's lines are yellow, the linked lines keep their own mark, and the lines of other functions have none

### Requirement: Links in comments
In shown source, each `[[link]]` in a comment SHALL lead to the page of its target and have that target's preview, as in a docs file. Links that lead nowhere and `[[` in code SHALL stay plain text. In a language without coloring, the links of annotations SHALL work.

#### Scenario: Link in an annotation
- **WHEN** source has the same link in an annotation, in a comment over several lines and in a string
- **THEN** the first two are links and the string is not

#### Scenario: Preview of an annotation's link
- **WHEN** the pointer rests on the link of an annotation beside a requirement
- **THEN** the preview of the linked requirement is shown, and choosing the link opens it

### Requirement: Colored code
Source SHALL be shown with its syntax colored for the languages `tg` scans, and as plain text when the language is not known. The annotation that a page offers to copy SHALL be colored too.

#### Scenario: Comment across lines
- **WHEN** a TypeScript file with a comment that spans three lines is shown
- **THEN** each of the three lines is colored as a comment and the code around it is not

### Requirement: Markdown view
The page of a requirement or section SHALL have a switch between the rendered page and the Markdown file it comes from, with an icon for each that is named "Rendered" or "Markdown". The file SHALL be lightly colored and numbered, and scroll in a box below the page's heading, starting at the shown part, which is marked. Links in it SHALL lead to the same pages as in the rendered page, and the address SHALL keep the choice.

#### Scenario: Switch to Markdown
- **WHEN** the reader chooses Markdown on a requirement's page
- **THEN** its spec file is shown as written, with the requirement's lines marked, and a `[[wiki link]]` in it opens its target

### Requirement: Linked words
Given a list of the project's words, the explorer SHALL link their plain-text occurrences in specs and docs, styled to stay in the reading flow. Choosing one SHALL show beside the page where the word is explained and which requirements and sections use it. Text in links, headings and code blocks SHALL stay as it is. The list comes from outside the explorer; without one, no words are linked.

#### Scenario: Word chosen
- **WHEN** `annotation` is on the list and the reader chooses `annotations` in a requirement's text
- **THEN** the requirement stays and the pane beside it shows the section the list names and the requirements that use the word

#### Scenario: Part of a name
- **WHEN** `trace` is on the list and a text holds `trace.ts`, `tg-trace` and a link named `trace`
- **THEN** none of the three gets a word link

#### Scenario: No list
- **WHEN** no list is given
- **THEN** the text has no word links

### Requirement: Design doc pages
The explorer SHALL show each section of the project's docs folder, rendered with its links working, with the requirements it explains, the code and tests linked to it, and the sections that link to it, each with what its link means and, on demand, the text around the link. Linked requirements and code SHALL come before the sections that link here; where there are none, a note after these sections SHALL say so.

#### Scenario: From a section to its requirements
- **WHEN** a section is implemented by a function that also implements a requirement
- **THEN** the section's page links to that requirement and to the function, above the sections that link to it

#### Scenario: Meaning of a link here
- **WHEN** one section has a `motivated_by` edge to the shown section and another only names it in a sentence
- **THEN** the first is listed as motivated by it, with the properties of the edge, and the second as mentioning it

#### Scenario: Text around a link
- **WHEN** the reader rests the pointer anywhere on the entry of a section that links here, or moves to its link with the keyboard
- **THEN** the sentence that holds the link is shown after the section's type and file, or for an edge the section's first sentence and the edge in words, with the link's name marked

### Requirement: Icons by kind
The explorer SHALL show an icon for the type of a docs section, requirement, capability or change and for the kind of a code symbol, test or file wherever it lists or titles one, except for a capability in the list of requirements and above the title on a narrow screen. The name of the type or kind SHALL stand beside the icon or be its label. All kinds of code symbols SHALL share one icon, and so SHALL the types that the project adds.

#### Scenario: Kinds apart
- **WHEN** a function, a decision and a section of a type of the project's own are listed
- **THEN** each has another icon, labelled with "Function", "Decision" and the name of the own type

### Requirement: Icon of what is shown
The title in the right pane SHALL have the icon of what it names in front, a test, a declaration, a docs section or a file. The path below SHALL start at the title's text.

#### Scenario: Title in the right pane
- **WHEN** the right pane shows a function, a test, a decision or a file
- **THEN** the icon of its kind stands before the title, and the path starts below the first letter of the title

### Requirement: Typed parts of a section
The explorer SHALL show an edge line as a row with its relation in words, its target as a link and its properties, and an element that the project's types declare, or that has an `id`, as a part of its own with its name in words. Options of a decision that were not chosen SHALL stand below the heading "Alternatives". "Chosen" and "Rejected" SHALL each have an icon beside the word. Any other HTML SHALL stay text.

#### Scenario: Edges and options
- **WHEN** a decision has two `motivated_by` edges and an `<option id="redis" outcome="rejected">`
- **THEN** the page lists both reasons as links with their properties, shows the option's text below "Alternatives", "Rejected" and `redis`, and shows no edge syntax or tags

### Requirement: Links to elements
A link to an element of a section SHALL lead to it. An element with an `id` SHALL offer a link to itself after the `id`, shown while the pointer is on the element or the keyboard on the link, and always on a touch screen. Choosing it SHALL put the element's address in the browser.

#### Scenario: Link to an element
- **WHEN** a reader follows `[[auth#^lockout]]`
- **THEN** the page of its section opens at that element, which is marked

#### Scenario: Element's own link
- **WHEN** the reader points at the option `redis` and chooses the link after its `id`
- **THEN** the browser's address is that of the option, and opening it elsewhere leads to the option again

### Requirement: Explorer search
The explorer SHALL find requirements, scenarios, docs sections, files, symbols and tests by the words in their names, from every page and with the keyboard alone. Hits SHALL stand in the parts Design docs, Requirements, Code and Tests, each with the number found, without empty parts. Each hit SHALL name its own kind. The empty field SHALL show the key that leads to it until it has the focus, and a button that clears it in its place once something is typed.

#### Scenario: Find by name
- **WHEN** the reader presses `/`, types `trace comm` and presses Enter
- **THEN** the page of requirement `Trace command` opens

#### Scenario: Parts of the project
- **WHEN** a word is in the names of 16 files and symbols and of one test
- **THEN** Code says that 16 were found and shows the first 10, and the test is in Tests

#### Scenario: Kind of a hit
- **WHEN** a search finds a function and a decision
- **THEN** they are marked as "Function" and "Decision", not as a symbol and a section

#### Scenario: Search cleared
- **WHEN** the reader chooses "Clear search"
- **THEN** the field is empty and the keyboard is still in it

### Requirement: Search by kind
A kind and a colon before the words SHALL limit the search to that kind, in full or shortened; `code:` SHALL stand for code files and symbols, `symbol:` for all symbols, `design:` for everything in Design docs and `file:` for every file, docs included. A kind of exactly the given name SHALL win over these words, and these over kinds that only start with it.

#### Scenario: Only one kind
- **WHEN** the reader types `function: trace`, `func: trace` or `code: trace`
- **THEN** the first two find only functions, and the third also classes, constants and code files

### Requirement: Full-text search
Below the hits by name, the search of `dev` SHALL show those in the text of requirements, scenarios, docs sections and the other documents that the explorer shows, in a part "In the text" with their number. Each SHALL show the text around the words, with the words marked. Hits found by name SHALL not be repeated. A kind before the words SHALL limit this part too. While it is out of sight below, a bar with its number SHALL lead to it. Code and tests SHALL not be searched.

#### Scenario: Word in a text
- **WHEN** a word is in the text of a requirement, a docs section and a decision record, in the name of another requirement and in a code comment
- **THEN** the first three are in "In the text" with the word marked, the other requirement stands only in Requirements, and the comment is not found

#### Scenario: Words apart
- **WHEN** the words of a query stand together in one text, apart in a second and only partly in a third
- **THEN** the first comes before the second, and the third is not found

#### Scenario: Way to the text
- **WHEN** the hits by name fill the list and the reader chooses the bar "In the text"
- **THEN** that part is in view with its first hit chosen, and the bar is gone

### Requirement: Full-text search switch
`dev` SHALL take `--full-text-search` with `docs`, the default, or `off`, which searches names only. The key `fullTextSearch` in `.tg/explorer.json` SHALL set the same for a project, and the option SHALL win over it. `code` and `all` SHALL be refused as not available yet, and any other value as unknown, each with exit code 2.

#### Scenario: Text search switched off
- **WHEN** it is set to `off` in the config file, on the command line or in both
- **THEN** only names are found, and with `docs` on the command line the text is found again

#### Scenario: Level not available yet
- **WHEN** `dev` starts with `code`, `all` or a word that does not exist
- **THEN** the command names it with the values that can be used, and exits 2

### Requirement: Search help
The results, also when nothing matches, SHALL end with one line that names operators and opens the help, a dialog "Help: Search syntax" over the dimmed page. It SHALL say how to use an operator, then list type operators and generic operators with what each matches, `file:` last. A click beside it, its close button and Esc SHALL close it and lead back to the field. A centered line at its foot, as high as that of the results, SHALL say so with Esc drawn as a key, but not on touch devices.

#### Scenario: Way to the help
- **WHEN** the reader moves from the field to the line below the results, opens the help and presses Esc
- **THEN** the page behind could not be used meanwhile, and the keyboard is in the field again with the same words

#### Scenario: Touch screen
- **WHEN** the help is opened on a phone
- **THEN** it fits the screen and does not mention Esc

### Requirement: Operator from the help
Choosing an operator in the help SHALL close it and put the operator first in the search field, in place of the one that is there. The words SHALL stay, except those of a search in the help. The keyboard SHALL be in the field and the results SHALL follow.

#### Scenario: Operator chosen
- **WHEN** the reader chooses `requirement:` while the field holds `token` or `function: token`
- **THEN** it holds `requirement: token` in both cases and shows requirements

### Requirement: Search in the help
A search that starts with `?` SHALL look only in the help, in `dev` and in a static site. A part "Help" SHALL list the sections of the help, with words after the `?` only those that have each word in their title, the help's title or their text, in any order. Sections with all words in the titles SHALL come first, and words found in the text SHALL be marked. Choosing a section SHALL open the help at its heading, set apart by color.

#### Scenario: Words in any order
- **WHEN** the reader types `?search type operators` or `?operators type search`
- **THEN** both find the section "Type operators" alone, and `?operators search` finds the generic ones too

#### Scenario: Section chosen
- **WHEN** the reader types `?first letters` and presses Enter
- **THEN** the help opens with the keyboard at the heading "Good to know"

### Requirement: Link previews
Resting on a link of a page or a capability in the list, or moving to it with the keyboard, SHALL show what it leads to beside it: first its type with its parent or its name, then the start of its text and its figures. It SHALL open and close after a brief wait, at once for the keyboard. It SHALL point at its link without covering it, SHALL open toward the middle of the page from a side pane that leaves room, SHALL stay while the pointer is on it or moves toward it, and SHALL close with Esc.

#### Scenario: Resting on a link
- **WHEN** the reader rests on a link to a requirement without code
- **THEN** its capability, the first paragraph of its text and "No code linked" are shown

#### Scenario: On the way to the preview
- **WHEN** the reader moves the pointer slowly from a link in a side pane to its preview, across other links
- **THEN** the same preview stays open, and no other is shown

#### Scenario: First line
- **WHEN** the reader rests on a link to a requirement, a section or a capability
- **THEN** the preview starts with "Requirement in" and its capability, the type of the section and its file, or "Capability ·" and its name

#### Scenario: Code described
- **WHEN** the reader rests on a link to a function that has a comment above it
- **THEN** the kind of the declaration, its file and the start of the comment are shown

### Requirement: Entries of the right pane
Each entry in the lists of the right pane SHALL act as its link over its whole area: resting anywhere on it SHALL show the link as under the pointer together with its preview, and choosing it anywhere SHALL lead where the link leads.

#### Scenario: Beside the link
- **WHEN** the reader rests on the file name or the relation in an entry, and then clicks there
- **THEN** the link is shown as under the pointer with its preview beside the entry, and its page opens

### Requirement: Tooltips
A button, icon or handle that shows no text SHALL say what it is or does in a tooltip that points at it, when the pointer rests on it and at once when the keyboard reaches it. A link that leads to no page SHALL say so the same way. The words SHALL be those that screen readers get. A tooltip SHALL stay inside the window, take no clicks, and close with Esc, a press or scrolling. There SHALL be none on touch, for labels of whole areas, or where a link preview is shown.

#### Scenario: Icon button
- **WHEN** the reader rests on a button that shows only an icon, or moves to it with the keyboard
- **THEN** its name is shown beside it, and is gone after Esc or when the reader leaves it

#### Scenario: Width of a tooltip
- **WHEN** the reader rests on a filter of the list while the list is wide
- **THEN** the text of the tooltip is at most 240 px wide, and the tooltip points at that filter

#### Scenario: Handle of a pane
- **WHEN** the reader rests on the drag handle of a side pane
- **THEN** the tooltip says how to use it, at the height of the pointer and within the window

#### Scenario: Link without a page
- **WHEN** the reader rests on a link in the text whose target does not exist
- **THEN** the tooltip says that there is no page for it

### Requirement: Copy text
A block of code in rendered text, and each path of a file, SHALL have a button that copies it and says that it did. The button of a block SHALL appear while the pointer is on the block or the keyboard is on the button, always on touch, and SHALL change its look under the pointer.

#### Scenario: Copied from the page
- **WHEN** the reader chooses the button of a code block
- **THEN** the clipboard holds the block's text as written

### Requirement: Live files
Open pages SHALL show changes to the project's docs, specs and code without a restart or a manual reload, SHALL say with words and an icon whether they are up to date, reading changed files or not connected, SHALL explain on demand that no reload is needed and when something last changed, and SHALL keep the last good content and say so when the files cannot be read.

#### Scenario: Annotation added
- **WHEN** an `implements` annotation for a requirement without code is saved while its page is open
- **THEN** the page shows the code within a few seconds and keeps its scroll position

#### Scenario: Reading shown
- **WHEN** a file of the project changes while a page is open
- **THEN** the page's status says "Updating…" until the new content is shown, and then that it is up to date

### Requirement: Addressable pages
Every capability, requirement, scenario, section and source location shown SHALL have its own address, built from its `tg` id, that opens the same view again and works with the browser's back button. The browser's title SHALL name the shown page and the project, with "Typed Graph Explorer" in place of the page until that is known, and alone until the project is known.

#### Scenario: Shared address
- **WHEN** the address of a requirement with an open source view is opened in a new tab
- **THEN** the same requirement and source are shown

#### Scenario: Unknown id
- **WHEN** an address names a requirement that no longer exists
- **THEN** the page says so and suggests the closest id

### Requirement: Resizable side panes
Where the panes stand side by side, the list and the right pane SHALL each have a drag handle on their edge that changes their width, and a double click on it SHALL bring back the default width. The widths SHALL be kept in the browser. Neither pane SHALL push the middle one below 360 pixels.

#### Scenario: Drag
- **WHEN** the reader drags the handle of the list or the right pane
- **THEN** that pane follows the pointer, the other one keeps its width, and the middle one takes the rest

#### Scenario: Reset
- **WHEN** the reader double-clicks a handle
- **THEN** its pane has its default width again

#### Scenario: Kept widths
- **WHEN** the reader opens another page or loads the page again after a drag
- **THEN** the panes have the widths the reader chose

#### Scenario: Keyboard
- **WHEN** a handle has the focus and the reader presses an arrow key
- **THEN** it moves that way, and Enter brings back the default width

### Requirement: Scrollbars
Every scrollbar SHALL show the background of its area behind its thumb. The one of a pane SHALL be thin and lie in the free space at the pane's edge, so that the text does not move when it appears.

#### Scenario: Scrollbar comes and goes
- **WHEN** the content of a pane grows until the pane has to scroll
- **THEN** its scrollbar appears at the edge, and the text keeps its place and width

### Requirement: Smooth scrolling
A pane SHALL glide to another place of what it already shows, unless the reader's system asks for reduced motion. Another page or source SHALL start in its place at once, and so SHALL a page that the reader goes back to.

#### Scenario: Within a page and to another
- **WHEN** the reader chooses "Code linked in 2 places" and then another requirement
- **THEN** the page glides to its implementing code, and the other requirement is shown from its top without gliding

### Requirement: Independent scrolling
Another source in the right pane SHALL change neither the scroll position nor the state of the middle pane, such as its filter, and SHALL keep the scroll position of the right pane as far as the new source is long enough. What happens in the middle or right pane, opening another page included, SHALL NOT scroll the list on the left, and opening, closing or filtering parts of that list SHALL NOT scroll the other two.

#### Scenario: Another source beside the page
- **WHEN** the reader has scrolled all three panes, shows only the untested scenarios and then chooses another place that implements the requirement
- **THEN** the right pane shows that place, all three panes are scrolled as before, and the filter is still on

#### Scenario: List left alone
- **WHEN** the reader has scrolled the list and follows a link in the page to another requirement or design doc
- **THEN** the other page starts at its top, and the list stays where it is

#### Scenario: Something else in the list
- **WHEN** the reader opens another capability in the list or chooses the gaps filter
- **THEN** the page and the source beside it stay where they are

### Requirement: Small screens and assistive use
The pages SHALL work from a width of 360 pixels, with the keyboard alone, and in light and dark color schemes. Whatever can be chosen SHALL change its look under the pointer. On a phone, the links to the other pages SHALL stay in sight, and the search SHALL be a button that opens the field over the header.

#### Scenario: Phone width
- **WHEN** a requirement with an open source view is shown at 390 pixels wide
- **THEN** the page does not scroll sideways and the list, the requirement and the source can each be reached

#### Scenario: Search on a phone
- **WHEN** the reader chooses the search button at 390 pixels wide
- **THEN** the field fills the header and takes what is typed, and the header comes back when the reader leaves it
