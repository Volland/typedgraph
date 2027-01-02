# Spec Delta

## Purpose

Defines how `@typedgraph/explorer` writes its pages as a static site for hosts such as GitHub Pages, and how that site is looked at before it is published.

## ADDED Requirements

### Requirement: Commands
`@typedgraph/explorer` SHALL have the commands `dev`, `build` and `preview`, and SHALL run `dev`, the server that follows the project's files, when none is given.

#### Scenario: No command
- **WHEN** the explorer starts without a command, or with `dev`
- **THEN** it serves the project as [[openspec:explorer#Start command]] says

#### Scenario: Unknown command
- **WHEN** a command that does not exist, or an option that the command does not have, is given
- **THEN** it is named, nothing is written or served, and the exit code is 2

### Requirement: Build command
`build` SHALL write a static site with every page of the explorer into the folder given with `--out`, else the one of the config file, else `.tg/dist/explorer` in the project, which it SHALL keep out of git. The same project SHALL give the same files.

#### Scenario: Site written
- **WHEN** `build` runs in a project
- **THEN** the folder holds the site, and the command prints where it is, how much it holds and how to look at it

#### Scenario: Built twice
- **WHEN** `build` runs again with nothing changed
- **THEN** every file has the same content as before

#### Scenario: Kept out of git
- **WHEN** `build` writes to its default folder in a git repository
- **THEN** git lists no new files, and the project's own `.gitignore` files are unchanged

### Requirement: Config file
The explorer SHALL read the options of a project from `.tg/explorer.json`: `out`, the folder that `build` writes and `preview` serves, relative to the project's folder and inside it, `code`, `test` and `docs`, which [[openspec:explorer-static-site#Areas left out]] describes, and `fullTextSearch`, which [[openspec:explorer#Full-text search switch]] describes. An option on the command line SHALL win over the file.

#### Scenario: Folder configured
- **WHEN** `out` is set, and `build` and `preview` run without `--out` anywhere in the project
- **THEN** both use that folder, and with `--out` they use the one given there

#### Scenario: Broken config file
- **WHEN** the file is not a JSON object, holds a key or a level that does not exist, or names a folder that is not inside the project
- **THEN** the command names the file and the problem, writes nothing and exits 2

### Requirement: Same pages as dev
The pages of a static site SHALL show what `dev` shows for the same files, including the search by name but not that in the text, without a server that answers requests. They SHALL say that they are a static build.

#### Scenario: Same answers
- **WHEN** each requirement, pending version, section and file is opened in a build and in `dev`
- **THEN** both show the same content

#### Scenario: Search in a build
- **WHEN** the reader searches in a static site
- **THEN** the hits are those that `dev` finds by name, and choosing one opens its page

### Requirement: Works in any folder
A static site SHALL work on any host that serves files, in any folder of it, without an option for that folder or rules on the host. Its addresses SHALL be shareable, and its pages SHALL load nothing from other hosts.

#### Scenario: Below the repository's name
- **WHEN** the site lies in `/repo/` on a host
- **THEN** its pages, its links and a copied address work there

### Requirement: Output folder kept safe
`build` SHALL write only into a new or empty folder or over an earlier build, and SHALL remove only files of that build. The explorer SHALL NOT show a static build as part of the project.

#### Scenario: Folder with other files
- **WHEN** the output folder holds files and no earlier build
- **THEN** the command says so, changes nothing and exits 2

#### Scenario: Earlier build replaced
- **WHEN** a file was deleted from the project since the last build, and a `CNAME` was added to the output folder
- **THEN** the new build does not hold the deleted file, and the `CNAME` is still there

#### Scenario: Build inside the project
- **WHEN** the output folder lies in the project and is not ignored by git
- **THEN** its files are in no list, page or later build of the explorer, and `tg trace` finds the same links as before

### Requirement: Published content
A static site SHALL hold the text only of files that `dev` would serve with the same options, and `build` SHALL say that everyone who can open the site can read them.

#### Scenario: Ignored file left out
- **WHEN** the project has an ignored `.env`
- **THEN** no file of the build holds its content, and the command names what the site makes readable

### Requirement: Areas left out
`dev` and `build` SHALL take a level for each of the areas `code`, `test` and `docs`, from an option of that name, else from the config file, else `full`:

- `full` shows the area with its source.
- `stats` shows only how many places of the area are linked, such as "Code linked in 2 places" or "3 of 3 scenarios have a test".
- `off` shows nothing of it.

At `stats` and `off`, no file of a build and no answer of the server SHALL hold a name, path or text of the area's files. A file with both code and tests SHALL be shown only when both areas are `full`. The text of the requirements, and of areas that are `full`, SHALL stay as it is written.

#### Scenario: Absent from the site
- **WHEN** `build` runs with an area at `off` or `stats`
- **THEN** no file of the site holds a path, symbol, test name, section name or text from that area's files

#### Scenario: Absent from the server
- **WHEN** an area is at `off` or `stats`, and its files, sections and names are asked for by their exact address or searched
- **THEN** the server answers as it does for a file that does not exist, and no answer holds anything of them

#### Scenario: As if it were not there
- **WHEN** an area is at `off`
- **THEN** the site's data is the same as that of the project without that area's files

#### Scenario: Only counted
- **WHEN** an area is at `stats`, and its files are renamed and their text is changed while the number of links stays the same
- **THEN** the site's data stays the same, and holds the counts

#### Scenario: Fuller build replaced
- **WHEN** `build` runs with areas left out over a build that held them
- **THEN** nothing of them is left in the folder, and the command names what is only counted and what is left out

#### Scenario: Switches set
- **WHEN** a level is set in the config file, on the command line or in both
- **THEN** the command line wins, each area is set on its own, and a level that does not exist is named with exit code 2

#### Scenario: Changed while running
- **WHEN** the config file changes while `dev` runs
- **THEN** the pages follow it, and keep the last levels while the file is broken

#### Scenario: Area of a file
- **WHEN** a file is a test by its path, or holds tests next to code
- **THEN** it belongs to `test`, and in the second case to `code` as well

#### Scenario: Counts on the page
- **WHEN** a requirement is opened with every area at `stats`, and with every area at `off`
- **THEN** the first shows the three counts and no cards, sources or design docs, and the second says nothing about links

### Requirement: Preview command
`preview` SHALL serve the static site from its folder the way a static host does, with the port and network rules of `dev`, and SHALL read nothing else of the project but the config file.

#### Scenario: Build served
- **WHEN** `preview` runs after `build`
- **THEN** it prints a link under which the built site opens, and a path outside its folder is not found

#### Scenario: Nothing built
- **WHEN** the folder holds no static build
- **THEN** the command says to run `build` first and exits 2
