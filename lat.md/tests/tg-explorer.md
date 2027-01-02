---
type: Scenario
lat:
  require-code-mention: true
---
# Explorer Tests

Test specifications for `@typedgraph/explorer`: the command, its server, the data behind the pages and the pages in a browser. See [[explorer]].

## Command

How the command finds the project, picks a port and says where to open it.

### Started in a subfolder

Started in a subfolder, the command prints a localhost link that answers with the project above it.

### No project

Where no folder has a project, the command says to run `tg init` and exits 2.

### Options

Each option is read in both forms, `--help` and `--version` exit 0, and an unknown option or a bad port exits 2.

### Default port in use

When another program has the default port, a later one is used and printed.

### Given port in use

A port given with `--port` is never replaced: when it is in use the command says so and exits 2.

### Local by default

Without `--host` the server listens on the loopback address and prints no warning.

### Shared on the network

With `--host` the command prints the local link, one link per address of the machine, and the warning. Loopback names get no warning.

### Colored output

With color on, the name, links, warning and errors have their colors; without it there is no escape sequence, and the text is the same.

## Server

What the server refuses, and what it does when files cannot be read.

### Rebound name

A request by any name other than an address, `localhost` or the given host gets 403 without project content.

### Write request

Methods other than GET and HEAD get 405, and answering requests changes no file.

### Ignored file

An ignored, hidden or missing file is not found, whichever way its path is written.

### Path outside the project

Paths with `..`, absolute paths and symbolic links that lead outside the project are not found.

### Unreadable files

When the docs folder disappears, the last good content stays with an error, and the error goes when the folder is back.

## Editor

What `--editor` opens, for whom, and how often. A small script stands in for the editor and notes each start.

### File opened

The command gets its own arguments and then the file's whole path as one, which the shell does not read, also for a name with spaces, quotes and `$()`.

### No editor given

The request gets 405, `build` and `preview` refuse the option, and an `editor` key in the config file stops the command.

### Editor not found

A program that is not installed gives 500, and the answer says that it was not found.

### File not shown

An ignored file, paths that leave the project, a link out of it, a folder and a test that is only counted get 404, and nothing starts.

### Page elsewhere

A foreign, missing or `null` `Origin`, another port and a foreign name get 403, and other methods start nothing.

### Opened again too soon

Of two requests at once, one starts the editor and the other gets 429 with the seconds left. A refused file uses up no turn, and the option changes the time.

### Warned about

The red warning stands below the yellow one with `--host`, and alone without it.

### Command of several words

A script with a variable and two commands runs as in a shell. One that ends with an error is told, and one that still runs after a second counts as started.

### Nothing runs

With a `url:` value the index holds the address, the request gets 405 and no red warning is printed, also with `--host`.

### GitHub

The address holds the given or the checked-out branch and the project's folder in the repository. Without a branch the command stops.

### Addresses escaped

Spaces, `#`, `?` and `$` in folders, branches and file names are escaped, and a name that looks like a variable is not filled in.

### Forms of the option

`local:` keeps the command as written, and `url:` takes `vscode`, `file` and `github:`. A missing prefix, a template variable, an unknown address and a cooldown without `local:` exit 2.

### Link at the line

In a browser, the pen is a link to the file at the line shown, and there is no button.

### Title of the button

The button says "Edit in VS Code", "Edit on GitHub", "Edit file" or "Edit in <command> (local)", or what `--editor-title` gives. An empty title, one without `--editor` and one for `build` exit 2.

### Button beside the path

In a browser, the pen opens the file and says so, tells how long to wait when used again, and is absent without an editor.

## Content

What the answers behind the pages hold for a small project.

### Same figures as tg trace

Totals and figures per capability equal those of `tg trace --json`, and a pending change counts apart.

### Other framework

An ADR that `tg trace` knows is not among the requirements.

### Modified by a change

The active requirement names the change that modifies it, and the pending version has its own text and scenarios.

### Shared declaration

A section implemented by the same function as the requirement is listed with that function.

### Capability in frontmatter

A file that names the capability is listed apart from one that names the requirement.

### From a section to its requirements

A section shows the requirements its code implements, that code, the sections that link to it, and working links in its text.

### Design docs of a capability

Docs that name a capability or one of its requirements and sections that link to one are listed once, each with how it was found; a changed version of a requirement is not listed twice.

### Meaning of a link here

A section with an edge to the shown one is listed with the edge in words, and one that only names it as mentioning it.

### Text around a link

The sentence with the link is quoted without markup and with code and link apart; an edge is quoted in words after the section's first sentence.

### Kinds apart

Functions, decisions, plain sections and types of the project's own get different icons with their names, in answers, search hits and rendered text.

### Search ranking

Whole names come before names that start with the query, then word starts, then parts; a word may match the path.

### Parts of the project

Hits stand in the parts docs, requirements, code and tests, at most ten of each with the number found; a test is found by its name.

### Only one kind

A kind before a colon, in full or shortened, limits the hits, `code:`, `symbol:`, `design:` and `file:` take several kinds together, and a type of that name comes first.

### Code described

A place that opens a declaration says what kind it is and has the comment above it; a whole file says nothing.

## Text

How project text becomes HTML.

### Script in a requirement

Script elements, event handlers and `javascript:` links come out as text in rendered pages, Markdown files, code and linked words.

### Comment across lines

Each line of a long comment is colored by itself, no text changes, and every language `tg` scans is colored.

### Markdown lines

Markdown is colored line by line with working links, edge properties and element attributes stand out, and neither code nor frontmatter gets links.

### Edges and options

Edge lines become rows, and declared elements become parts with a name in words; evidence comments count as edges, nested parts work, and no syntax is left.

### Text that looks typed

Undeclared tags, unclosed elements, edges among other list items, and lines with more than an edge keep all their text.

### Markdown range

The Markdown view marks the lines from the requirement's heading to its last scenario.

### Part of a name

Words are linked with their plural and other forms, longest first, but not inside names, links, headings or code blocks.

### No list

Without a list the text has no word links and no word has a page.

### Uses of a word

A word shows its section, the requirements that use it and the other sections that do.

### Source excerpt

Source comes as an excerpt around its declaration with the marked line, or whole when asked for, and names the lines of the declaration.

### Links in comments

Targets in comments become links, also in files without coloring where they are annotations. Code, unknown targets and markup stay text.

## Static build

`build` and `preview`, run on small projects without a browser.

### Command choice

`dev` is the default, and an unknown command or an option of another command is named with exit code 2.

### Site written

A build holds the pages and the licenses, prints its folder and how to look at it, and is the same when made again.

### Same answers

For every requirement, version, section, file, line and search asked for, the build answers as the server does.

### Kept out of git

A build in the default folder shows up in no `git status`, changes no ignore file of the project, and keeps an ignore file that is already there.

### Folder configured

`out` in `.tg/explorer.json` is the folder of `build` and `preview` from anywhere in the project, and `--out` wins over it.

### Broken config file

Broken JSON, an unknown key or a folder outside the project is named with the file, exits 2 and writes nothing.

### Folder with other files

A folder with files that are not a build stays as it is, and the command exits 2.

### Earlier build replaced

A new build drops data of deleted files and keeps files that no build wrote.

### Build inside the project

A build in the project is in no search hit and not in the next build, and `tg trace` gives the same as before.

### Ignored file left out

The content of an ignored file is in no file of the build, and the command says who can read the rest.

### Build served

`preview` serves files and folders as a static host does, and nothing outside the folder.

### Nothing built

Without a build `preview` says to run `build` first and exits 2.

### Data file names

Names become paths that every host and file system takes, and two names never share one.

## Areas left out

What is left out of a build and of the server at each level of code, tests and docs.

### Absent from the site

With an area at `off` or `stats`, no data file of a build holds the marked paths, names and texts of that area, while those of the other areas are there.

### Absent from the server

With an area at `off` or `stats`, every address of the full project is asked for; the server answers as for a missing file and never with a marked name or text.

### As if it were not there

With an area at `off`, a build has the same data as a build of the project without that area's files.

### Only counted

With an area at `stats`, a build stays the same when that area's files get other names and texts, and it holds the counts that `off` lacks.

### Fuller build replaced

A build with areas left out over a full one leaves nothing of them in the folder, and the command names what is counted and left out.

### Switches set

The levels come from the config file, then the command line, for `dev` and `build`. Wrong levels and options are named with exit code 2, and the network warning names what is readable.

### Changed while running

A running `dev` follows the levels in the config file, and keeps the last ones while the file is broken.

### Area of a file

Paths tell tests, docs and code apart, also for names such as `latest.ts`; a code file with tests in it belongs to both.

## Pages

The pages in a real browser.

### Linked requirement

Each scenario shows its test or that it has none, and the code and design intent show where they are and how they were found.

### Nothing linked

A requirement without code offers the `implements` comment above its scenarios, and the button copies it.

### Jump to a part

Each count under a requirement's title moves the page and the keyboard to its heading; in the Markdown view it is plain text.

### Linked test wording

A requirement whose scenarios all have tests says so and never that they pass.

### Gaps filter

The gaps filter leaves only active requirements with a gap, and the pending filter only those of changes.

### Meaning of a count

The count of a capability explains itself on hover and keyboard focus, in words that fit the filter, and opens the group like its name.

### Meaning of a filter

Each of the three filters explains itself on hover and on keyboard focus.

### Quote beside a link

Resting on the link of a section that links here shows the text around that link with its name marked, leaving hides it, and the keyboard shows it too.

### First line of a preview

The preview of a capability, requirement, function, section, quoted section and design doc starts with its type and its parent, or with its type and its name.

### Resting on a link

Links to a section, a word, a capability, a requirement and a change, and the name of a capability in the list, show what they lead to without covering the link; the preview can be pointed at, Esc closes it, and the top bar has none.

### On the way to the preview

A slow way from a link in either side pane to its preview, across other links, keeps that preview, also after a click on it. Resting on another link on the way shows that link's preview, and turning away closes it.

### Capability page

It opens from the list, the title line and the table, has figures, requirements and docs, and each entry acts as its link.

### Whole spec as Markdown

In the Markdown view the page of a capability shows its spec from the first line, with no part marked.

### Capability only in a change

A capability without active requirements names its change, counts its pending requirements, and has its entry in the list of that change.

### Far down the list

With 60 other capabilities in the list, the entry of an opened capability or requirement is in view.

### Entry of the right pane

Resting beside the link of an entry underlines the link and shows its preview without covering the entry, and a click there opens the link's target; the same holds for the links below a source.

### Only untested scenarios

The two counts beside the scenarios show only those with or without a test until the filter is cleared, and say so when there are none.

### Filter stays in place

The two buttons keep their place and size when one is chosen, changed or cleared, also in a scrolled page that gets shorter and on a narrow screen.

### Part of the bar

Choosing a figure keeps its requirements listed without moving the page, and clearing it brings the capabilities back.

### Only rested on

Resting on a figure lists its requirements with a hint that a click keeps them; leaving it brings the capabilities back.

### Copied from the page

The buttons of a code block and of a source path copy the text and say so; the one of a block appears with the pointer on the block and changes its look under it.

### Code beside the requirement

Choosing the code shows it beside the requirement, colored and marked, and leads to the other requirement it implements.

### Whole file

The eye after the path shows every line of a long file, and then only the part again. The file's own page shows all of it at the line, without an eye.

### Pointer on the line

With the pointer on the line of a path, its buttons show and no others; nothing changes its height, and the rest of a card shows none.

### Path over two lines

At every width, the path above a title breaks only after a slash, and its file name stands before the buttons on their line.

### Button on a card

The copy button of a card copies the path and leaves the page as it is; choosing the path itself opens the place beside it.

### Keyboard and touch

Tab brings up the buttons of the path it reaches. On a touch screen they always show, and the page stays as wide as the screen.

### Whole file from the right pane

The eye of an entry in the right pane shows its whole file there, and paths in the middle of the page have no eye.

### Declaration in the whole file

In a whole file the lines of the shown function have a color of their own, and a linked line inside it keeps its mark. The part alone shows no such color.

### Link in shown code

A link in an annotation beside a requirement shows what it leads to and opens it.

### Version in the same view

The links between the current and the pending version keep Markdown or Rendered, whichever is chosen.

### Switch to Markdown

The switch shows the file in a box that starts at the marked requirement while the page stays, survives a reload, and its links open pages.

### Link to an element

A link to an element opens its section at that element, which is marked.

### Own link of an element

Pointing at an element with an `id` shows a link to itself, which puts its address in the browser and opens it again in a new tab.

### Back in the moment of drawing

Going back while a page is being drawn leaves the view switch acting on the page that is shown, not on the one that was left.

### Word chosen

Choosing a linked word shows its section and uses beside the page, and going back closes it.

### Find by name

Slash, a few letters and Enter open a requirement, and the arrow keys choose another hit.

### Kind of a hit

Hits for a function and a decision carry these words, and the key `/` is hidden while the search field has the focus.

### Search cleared

Arrow keys go from one part to the next, clearing empties the field and keeps the keyboard in it, and a name that does not exist says so.

### Annotation added

A link saved in the code appears on the open page within seconds, and the text being read stays in place when the text above it grows.

### Reading shown

After a file changes, the status says "Updating…" and then that the page is up to date, and resting on it tells when the change was loaded.

### Shared address

A copied address opens the same requirement with the same source, and the back button returns.

### Unknown id

An id that does not exist leads to a page with a link to the closest one, for a requirement as for a capability.

### No OpenSpec requirements

Without requirements the page says so and links to the design docs, which work.

### Narrow screens

At 360 and 390 pixels nothing scrolls sideways, and list, requirement, source and overview can be reached.

### Narrow header

At 360 pixels the header is one row, whose magnifier opens a field over it until the reader leaves that.

### Side pane order

A section's requirements and code are listed before the sections that link to it, and its code opens beside it.

### Icon button named

Resting on a button without text, or reaching it by keyboard, shows its name in a bubble inside the window; Esc, a press and leaving close it, and nothing on the page has a `title`.

### Tooltip width

In a list made wide, the text of each filter's tooltip is at most 240 px wide, and the box lies inside the list and below the middle of its button.

### Handle explained

The drag handle shows how to use it beside the pointer, and keeps its name for screen readers.

### Link without a page

A wiki link to nothing says that there is no page for it, and a link with a preview gets no second bubble.

### Scrollbar comes and goes

With scrollbars that take room, the content of each pane has the same place and width whether the pane scrolls or not, and the free space at its edge is no wider for it.

### Smooth within a page

A count glides to its heading, or jumps with reduced motion; the next requirement starts at its top, and going back jumps to where it was left.

### Dragged width

Dragging the edge of the list or the details resizes that pane alone, down to its least width, and the middle never gets below 360 pixels.

### Width kept and reset

Chosen widths hold on other pages and after a reload, and a double click on the edge brings back that pane's default.

### Width by keyboard

With the focus on an edge, the arrow keys move it and Enter brings the default back.

### Below a path

A static build in a folder of a host opens there, and its links, search, a copied address and an unknown id work without a request that fails.

### Counts on the page

With everything at `stats` a requirement shows its three counts and no cards, and the design docs are gone; at `off` nothing speaks of links.

### No errors

None of the pages above had a script error or asked another host for anything.
