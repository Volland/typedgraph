## Purpose

Defines how typedgraph.org is built and published, where its text lives, how the documentation is divided and navigated, and what keeps old links working.

## ADDED Requirements

### Requirement: Addresses stay
Every page address the website had before it moved to Astro SHALL still answer with that page, including the pages under `spec/`, `ns/`, `ontologies/` and `trace/`.

#### Scenario: Former pages exist
- **WHEN** the site is built
- **THEN** the output holds every `.html` page the site published before, at the same path

### Requirement: One build for the website
`npm run site:build` SHALL produce the complete website in `site/dist/`, except the requirement trace, and the Pages workflow SHALL publish that folder. For a pull request that changes what the website is made from, the workflow SHALL build it without publishing. The built pages SHALL load scripts, styles, fonts and images only from the site itself.

#### Scenario: Nothing from other origins
- **WHEN** the built pages are checked
- **THEN** no script, style sheet, font or image is loaded from another origin

#### Scenario: Pull request that changes the website
- **WHEN** a pull request changes a file the website is made from, such as one in `docs/user-guide/` or `articles/`
- **THEN** the Pages workflow builds the website and publishes nothing

### Requirement: One frame for every page
Every page SHALL take its head, top navigation and footer from one shared layout, except the generated pages under `spec/`, `ns/` and `trace/` and the redirect at `docs/`. The page for missing addresses SHALL take only its head from it. The navigation SHALL mark the entry of the page or of the part of the website it belongs to.

#### Scenario: Same frame on every page
- **WHEN** the built pages are compared
- **THEN** they have the same navigation and the same footer links, and each page the navigation lists has its own entry marked

### Requirement: Page for missing addresses
The website SHALL have a page of its own for addresses without a file, that fills the screen in the colors of the logo. It SHALL name the address, offer the documentation search, and link to the home page and the main parts of the website. It SHALL look and work the same at every address, and search engines SHALL NOT list it.

#### Scenario: Missing address in a folder
- **WHEN** a reader opens an address below `docs/` that has no file
- **THEN** the page shows with its style and logo and names that address, and its links and search results lead to existing pages

### Requirement: Text pages written in Markdown
Articles, guides, legal pages and documentation pages SHALL be written in Markdown with their page details in frontmatter.

#### Scenario: Article from Markdown
- **WHEN** an article in `articles/` names a page in its frontmatter
- **THEN** the site has that page, with the title, the description and the text of the article

#### Scenario: Unpublished article
- **WHEN** an article in `articles/` names no page
- **THEN** the site has no page for it

### Requirement: Blog list from the articles
The list on `blog.html` SHALL be made from the articles: each published article that is not a practical guide SHALL have a card with its title, date, tags and summary, newest first. The build SHALL fail when such an article has no summary or no tags.

#### Scenario: Blog lists every article
- **WHEN** an article in `articles/` names a page and is not a guide
- **THEN** `blog.html` has a card for it, placed by its date

### Requirement: Documentation split into pages
The documentation SHALL consist of an overview at `docs.html` and one page per topic under `docs/`. A large topic MAY have sub-pages in a folder with its name, such as `docs/cli/check.html`, and a sub-page MAY have its own. Each section SHALL be on exactly one page and SHALL keep the anchor it had on the single page. `docs/` SHALL lead to the overview.

#### Scenario: No section lost
- **WHEN** the anchors of the former single page are looked up in the topic pages
- **THEN** each one is on exactly one page

#### Scenario: Overview lists every page
- **WHEN** a reader opens `docs.html`
- **THEN** every topic page is linked with a short description, each topic with an icon, grouped as in the sidebar

### Requirement: Documentation navigation
Every documentation page SHALL show a sidebar with all pages in their groups, with the current page marked and its sections listed beneath it, the one being read marked as the reader scrolls, and every topic page SHALL show a breadcrumb, a link to edit the page on GitHub and links to the previous and the next page. On a narrow screen the page list SHALL be folded. Sub-pages SHALL be listed beneath the page they belong to, unfolded while that page or one of them is open, and a button SHALL fold and unfold them; without JavaScript they SHALL stay visible. The list of pages SHALL keep its scroll position from page to page, with the page that was followed at the same height, and SHALL show the current page.

#### Scenario: Current page marked
- **WHEN** a reader opens `docs/edges.html`
- **THEN** the sidebar marks that page, lists its sections, and the page links to the one before and the one after it

#### Scenario: Sidebar keeps its place
- **WHEN** a reader scrolls the list of pages and follows a page in it
- **THEN** that page is at the same height in the list on the page that opens, without a visible jump

#### Scenario: Edit link
- **WHEN** a reader follows *Edit this page on GitHub* at the end of a topic page
- **THEN** GitHub opens the Markdown file of that page for editing

#### Scenario: Sub-pages
- **WHEN** a reader opens `docs/cli/check.html`
- **THEN** the sidebar shows the sub-pages of *Commands* with that one marked, and the breadcrumb links to *Commands*; on `docs/edges.html` they are folded until the reader presses the button

### Requirement: Old documentation links forward
Opening `docs.html` with an anchor of the former single page SHALL lead to the page that now holds that section, at that anchor. An unknown anchor SHALL leave the reader on the overview.

#### Scenario: Old link to a section
- **WHEN** a reader opens `docs.html#roles`
- **THEN** the browser shows `docs/roles.html#roles`

#### Scenario: Unknown anchor
- **WHEN** a reader opens `docs.html#no-such-section`
- **THEN** the overview stays open

### Requirement: Links reach their target
Every link between pages of the built website SHALL lead to an existing page and, when it names an anchor, to an existing anchor. Links in the repository SHALL point to the page that holds a documentation section, not to the forwarding address. Links in the documentation's Markdown files SHALL also work when the files are read on GitHub.

#### Scenario: Links inside the site
- **WHEN** the built pages are checked
- **THEN** every internal link finds its page and its anchor

#### Scenario: Documentation read on GitHub
- **WHEN** a reader follows a link to another page in a file of `docs/user-guide/` on GitHub
- **THEN** GitHub opens the Markdown file of that page, and the same link on the website opens the page

#### Scenario: Links from the repository
- **WHEN** the Markdown files and templates of the repository are checked
- **THEN** none of them links to an anchor on `docs.html`

### Requirement: Query cheat sheet from Markdown
The query cheat sheet SHALL be made from `docs/query-cheatsheet/cheatsheet.md`. Each second-level section SHALL be a box, and the class `.full-width` or `.half-width` on its heading SHALL decide whether it takes the whole row or half of it. Links at the top SHALL lead to every box. Parts of queries in its text and tables SHALL have the colors they have in code blocks. A table column that holds only code, or the word "any" before it, SHALL have a background of its own, and plain names in such a first column and in a column headed "Properties" SHALL have the color of names.

#### Scenario: Width from the heading
- **WHEN** the heading of a section has the class `.half-width`
- **THEN** the page shows that section in a box of half the width, and the links at the top lead to it

#### Scenario: Section without a width
- **WHEN** the heading of a section has neither class, or both
- **THEN** the build fails and names the section

#### Scenario: Colors in running text
- **WHEN** the text or a table of the cheat sheet shows a part of a query, such as `{{path}}` or `"Plan.md"`
- **THEN** it has the same colors as in a `graph-query` block, while paths and names stay plain

#### Scenario: Columns of code
- **WHEN** every cell of a table column holds only code, such as the variables and what they become, or "any" and code, such as any `$<name>`
- **THEN** the whole column has a background, and columns with other text have none

### Requirement: Documentation search
Every documentation page SHALL offer a search field that lists matching sections while the reader types, each with its title, its page and an excerpt with the match highlighted. Matches in titles SHALL come before matches in the text. The field SHALL be usable with the keyboard alone: `/` focuses it, the arrow keys move, Enter opens and Esc closes. Searching SHALL send nothing the reader types to any server.

#### Scenario: Find a section
- **WHEN** a reader types `edge`
- **THEN** sections with that word in the title come first, and Enter opens the selected one at its anchor

#### Scenario: No match
- **WHEN** nothing matches
- **THEN** the list says so and suggests trying a command or a type name

#### Scenario: Query stays in the browser
- **WHEN** a reader types a query
- **THEN** no request contains it

### Requirement: Page contents on phones
On a narrow screen every topic page with sections SHALL show a button that stays visible at the top while scrolling, unless the reader unpins it, and opens a list with the page and its sections, with the section being read marked. The button SHALL be labelled *On this page* above the first section and with the name of the section being read from there on; the text SHALL crossfade and the width SHALL follow up to a maximum, with an ellipsis at the end of a longer name. A pin in the list SHALL decide whether the button stays visible, and the choice SHALL apply to every documentation page. For readers who prefer reduced motion the button SHALL NOT be animated and SHALL NOT stay visible while scrolling. Choosing a section, pressing Esc or tapping outside SHALL close the list.

#### Scenario: Jump to a section
- **WHEN** a reader on a phone opens the list and chooses a section
- **THEN** the page scrolls to that section, the list closes, and the button names that section

#### Scenario: Unpinned button
- **WHEN** a reader unpins the button and opens another documentation page
- **THEN** the button there scrolls away with the page until the reader pins it again

#### Scenario: Reduced motion
- **WHEN** a reader who prefers reduced motion scrolls a page
- **THEN** the button stays above the title, changes without animation and has no pin

#### Scenario: Wide screen
- **WHEN** the same page is open on a wide screen
- **THEN** the button is hidden, because the sidebar lists the sections

### Requirement: Command help from the command line
Every command and sub-command of `tg` SHALL have a section in the documentation, made from the same declarations as `tg help <command>`: its summary, description, usage, aliases, arguments, options, exit codes and related commands. Options that every command takes SHALL be listed once. *Commands* SHALL have a sub-page *Additional topics* with the sub-pages *Configuration*, *Finding codes* and *Theming*, made from the help topics `config-file`, `diagnostics` and `themes`, and a help text that names one of these topics SHALL link to its page. *Commands* SHALL also have a section *Exit codes*, which lists what each exit code means in general. Its table of commands SHALL show each command in the color commands have in their help. Arguments and options in the usage SHALL lead to their descriptions and mark their names there while the mouse is over them, and usage lines SHALL wrap between them on narrow screens.

#### Scenario: Order of the parts
- **WHEN** a reader opens the section of a command
- **THEN** the usage comes first, then the summary, the description if it has one and further text, one list of arguments and options, related commands and the exit codes with their names, which are folded

#### Scenario: Exit codes on Commands
- **WHEN** a reader opens *Exit codes* on *Commands*
- **THEN** every exit code is listed with its name and meaning, without unfolding anything

#### Scenario: Commands in tables
- **WHEN** a reader looks at the table of commands on *Commands*
- **THEN** each command is a link in the color and weight commands have in their help

#### Scenario: From the usage to an option
- **WHEN** a reader clicks an argument or option in a usage line
- **THEN** the page scrolls to its description if it is out of view and highlights it briefly

#### Scenario: Mouse over an option
- **WHEN** a reader moves the mouse over an argument or option in a usage line
- **THEN** its name in the list of arguments and options has the same background, only behind the text, until the mouse leaves

#### Scenario: Same text as tg help
- **WHEN** a reader opens the section of a command
- **THEN** it shows the arguments, options and exit codes that `tg help` prints for it, each with its description

#### Scenario: Help topics as pages
- **WHEN** a reader opens *Configuration*, *Finding codes* or *Theming* below *Additional topics*
- **THEN** the page has the same introduction, rows and example as `tg help config-file`, `tg help diagnostics` or `tg help themes`, with a heading for each section

#### Scenario: Links to help topics
- **WHEN** a reader follows `tg help themes` in the description of `--theme`, or `themes` in the list of help topics
- **THEN** the page *Theming* opens

#### Scenario: Every command documented
- **WHEN** the commands `tg` declares are compared with the sections below *Commands*
- **THEN** each command and sub-command has exactly one section

#### Scenario: Unknown command
- **WHEN** a documentation page names a command that `tg` does not have
- **THEN** the build fails and names it

### Requirement: Readable code blocks
Code blocks SHALL have syntax highlighting, including edge lines, links, embeds and query blocks, with colors for the light and the dark theme and without a script on the page. In the documentation a block that shows the content of a file SHALL have the name of an example file on top; commands and requests SHALL have none. Each highlighted block SHALL have a button in its upper right corner that copies its code.

#### Scenario: Edge lines in color
- **WHEN** a reader opens `docs/edges.html`
- **THEN** edge types, negative edges, links, property names and values have different colors, and the text of the block is unchanged

#### Scenario: Terminal sessions in color
- **WHEN** a block shows commands with their output
- **THEN** the commands are colored, and in the output only links, edge lines and tags are

#### Scenario: File name on top
- **WHEN** a code block names a file
- **THEN** the page shows that name above the code

#### Scenario: Copy a code block
- **WHEN** a reader presses the button in the corner of a code block
- **THEN** the code is on the clipboard without the file name and the button confirms it, and of a terminal session only the commands are copied, without prompts and output
