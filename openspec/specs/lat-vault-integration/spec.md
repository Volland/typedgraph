# lat-vault-integration Specification

## Purpose
Defines how a lat.md folder lives inside a vault and how vault content is exported to and imported from the lat.md format.

## Requirements

### Requirement: Read in place
The system SHALL read a `lat.md/` or `tg.md/` folder inside the vault, at the vault root or nested below it, without modifying any of its files, and SHALL resolve nested-heading and code links through the lat resolver. A link to a source target SHALL be reported to the user with its file and symbol and SHALL NOT open or create a note.

#### Scenario: Nested heading link
- **WHEN** a note links `[[architecture#Monorepo layout#core]]`
- **THEN** the plugin opens that section and the files stay byte-identical

#### Scenario: Code link
- **WHEN** a note links `[[src/config.ts#getConfigDir]]`
- **THEN** the plugin reports the source target `src/config.ts#getConfigDir` and does not open or create a note

#### Scenario: Nested lat.md folder
- **WHEN** the lat.md folder is `docs/lat.md/` inside the vault and a note links `[[architecture#Monorepo layout]]`
- **THEN** the link opens that section of `docs/lat.md/architecture.md`

#### Scenario: tg.md folder
- **WHEN** a note in `docs/tg.md/` links a nested heading
- **THEN** the plugin resolves it through the lat resolver as it does in a `lat.md/` folder

### Requirement: Export projection
The system SHALL export a vault subset to a lat-conformant folder, flattening typed edges to plain links, dropping edge properties and normalizing links, and SHALL verify the result with the same rules as `tg check`.

#### Scenario: Typed edge flattened
- **WHEN** a note has `knows:: [[Bob]] {since: 2020}`
- **THEN** the exported file links `[[Bob]]` without the property block and the report lists the loss

#### Scenario: Valid output
- **WHEN** export finishes
- **THEN** `lat check` and `tg check` both pass on the output

### Requirement: Loss report
The system SHALL report every construct dropped or flattened by export as a count per kind with examples, and SHALL state that round trip is not guaranteed. `.adoc` notes are not exported, and the report SHALL count them as left out.

#### Scenario: Report shown
- **WHEN** a subset containing property blocks and embeds is exported
- **THEN** the report counts each dropped construct by kind

#### Scenario: AsciiDoc notes left out
- **WHEN** a vault with `a.md` and `book/ch03.adoc` is exported
- **THEN** only `a.md` is exported and the report lists `book/ch03.adoc` as left out

### Requirement: Safe export target
The system SHALL refuse to overwrite a non-empty export target unless `--force` is given. An export target or import destination that is an existing file SHALL be refused with a message that says so, also with `--force`.

#### Scenario: Non-empty target
- **WHEN** the target folder already contains files
- **THEN** export exits with code 2 and changes nothing

#### Scenario: Target is a file
- **WHEN** `tg export notes.txt` or `tg import ../project --into notes.txt` runs and `notes.txt` is a file
- **THEN** it says that the path is a file, not a folder, exits 2 and leaves the file as it is

### Requirement: Import
The system SHALL adopt an existing `lat.md/` into a vault by copy, or by mount when requested, and SHALL never move or delete the source. The path SHALL be a docs folder or a project that holds one, by the names and rules of project root discovery: a folder named `lat.md` or `tg.md` that is not itself a git repository. Any other path SHALL be refused with exit code 2 and nothing copied. Without `--into`, the destination SHALL be the docs folder the project uses, or `lat.md/` when it has none, and a destination that is not empty SHALL be refused. An empty destination folder SHALL be filled by a copy and replaced by the link of a mount. The output SHALL point to `tg check` only when the destination lies in the docs folder that `tg check` reads, and otherwise say that it does not read it.

#### Scenario: Copy
- **WHEN** `tg import ../project/lat.md` runs
- **THEN** the files are copied into the vault and the source is unchanged

#### Scenario: Not a docs folder
- **WHEN** `tg import ../app` runs and `../app` has no `lat.md/` and no `tg.md/`, or does not exist
- **THEN** it says that the path is not a docs folder and holds none, exits 2 and creates nothing

#### Scenario: Project with tg.md
- **WHEN** `tg import ../project` runs without `--into` in a project whose docs are in `tg.md/`
- **THEN** it refuses because `tg.md/` is not empty, exits 2 and creates no `lat.md/`

#### Scenario: Into another folder
- **WHEN** `tg import ../project --into notes` runs
- **THEN** the files are copied into `notes/` and the output says that `tg check` reads them only when a `notes` entry in `.tg/config.json` names them

#### Scenario: Mount onto an empty folder
- **WHEN** `tg import ../project --mount` runs in a project whose `lat.md/` is empty
- **THEN** `lat.md` becomes a link to the source and the command exits 0

### Requirement: Ambiguous lat links
When a lat link's short id matches several sections, the plugin SHALL list the candidates to the user and SHALL NOT open any of them.

#### Scenario: Two candidates
- **WHEN** a note links `[[Overview]]` and both `lat.md/cli.md` and `lat.md/sidecar.md` have an `Overview` section
- **THEN** the plugin shows both candidate ids and opens nothing

### Requirement: lat.md findings in plugin diagnostics
The plugin SHALL report broken links and leading-paragraph violations of an in-vault lat.md folder in its diagnostics list, and SHALL leave index-file and source-code checks to `tg check`.

#### Scenario: Broken lat link listed
- **WHEN** `lat.md/cli.md` links `[[architecture#Missing]]`
- **THEN** the plugin diagnostics list that link with its file and line
