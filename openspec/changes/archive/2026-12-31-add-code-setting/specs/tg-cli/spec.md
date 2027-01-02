# Spec Delta

## ADDED Requirements

### Requirement: File lists in the project config
The entries of `notes` and `code` in `.tg/config.json` SHALL each name a file, a folder with everything below it, or a glob of files or folders, relative to the project root, with `*`, `**`, `?`, `[…]` and `{a,b}`. An entry starting with `!` SHALL take files back out, and the last match SHALL win. Either setting MAY be an object with `include`, `exclude` and `useGitignore`; a list SHALL mean the same as an object with only that `include`. Without `include`, `code` SHALL match every file and `notes` none.

#### Scenario: Files and folders
- **WHEN** `notes` is `["README.md", "packages/*/docs", "guide/**/*.{adoc,md}"]`
- **THEN** the notes are `README.md` files, the Markdown and AsciiDoc files below the `docs` folder of each package, and those below `guide/`

### Requirement: Code files setting
The CLI SHALL scan for code annotations and symbols only the files matched by the `code` entries of `.tg/config.json`; without them it SHALL scan every file, `.mdx` included. In both cases what [[openspec:tg-cli#Excluded files]] leaves out and nested projects with their own docs folder SHALL NOT be scanned. `tg check` SHALL warn when the entries together match no file.

#### Scenario: Only listed files are code
- **WHEN** `code` is `["src", "!src/generated"]` and annotations stand in `src/a.ts`, `src/generated/b.ts` and `docs/setup.mdx`
- **THEN** `tg edges` lists only the one in `src/a.ts`, and `tg check` reports no broken link in the others

#### Scenario: Diff outside the code files
- **WHEN** a diff removes an `implements` annotation from a file that `code` does not match
- **THEN** `tg impact` reports no lost coverage for it

#### Scenario: Code entries that match nothing
- **WHEN** the `code` entries together match no file
- **THEN** `tg check` warns and names the entries

### Requirement: Excluded files
The CLI SHALL leave out of `notes` and `code` the files that a `.gitignore` in the project ignores, unless `useGitignore` of that setting is `false`, and the files matched by its `exclude` entries, even when `include` names them. An `exclude` entry SHALL be a pattern with the meaning it has in the root `.gitignore`, also with `{a,b}`; one that matches a folder SHALL hold for everything below it, one starting with `!` SHALL bring files back, also ignored ones, and the last match SHALL win. Without `exclude`, dot files and folders at the top level SHALL be left out of both settings, and `lat.md/`, `tg.md/`, Markdown and AsciiDoc files also out of `code`; an `exclude` SHALL replace these defaults. `.git` and `node_modules` at any depth and `.tg` at the root SHALL be left out unless an entry is `!.git`, `!.tg` or `!node_modules`.

#### Scenario: Default excludes
- **WHEN** `code` is `["**", ".claude", "dist", "README.md"]` and annotations stand in `src/a.ts`, `.claude/hook.mjs`, `README.md` and the ignored `dist/out.js`
- **THEN** only `src/a.ts` is scanned

#### Scenario: Nested dot files by default
- **WHEN** the config has no `code` and annotations stand in `packages/a/.storybook/main.ts` and `packages/a/.tg/x.js`
- **THEN** both are scanned

#### Scenario: Everything as code
- **WHEN** `code` is `{"include": ["src", "docs"], "exclude": [], "useGitignore": false}`
- **THEN** every file below `src/` and `docs/` is scanned, Markdown, AsciiDoc and ignored files included

#### Scenario: Files brought back
- **WHEN** `dist/` is ignored and `exclude` is `["!dist/types"]`
- **THEN** the files below `dist/types/` are read and the rest of `dist/` is not

#### Scenario: Git folder
- **WHEN** `include` lists `.git` and `exclude` is `[]`
- **THEN** nothing in it is scanned, while with `["!.git"]` its files are

#### Scenario: Diff of an excluded file
- **WHEN** a diff deletes a file with an `implements` annotation that `code.exclude` matches
- **THEN** `tg impact` reports no lost coverage for it

#### Scenario: Unusable excludes
- **WHEN** `include` or `exclude` is not a list of strings, or `useGitignore` is not a boolean
- **THEN** `tg check` reports a config error that names the setting and the key

## MODIFIED Requirements

### Requirement: Markdown notes outside the docs folder
The CLI SHALL read the Markdown files matched by the `notes` entries of `.tg/config.json` as notes: one node per file, with its frontmatter as labels and properties and its typed edge lines and links as edges. Entries SHALL be written as [[openspec:tg-cli#File lists in the project config]] says. Files in the docs, schema and templates folders SHALL NOT be notes.

#### Scenario: Typed note with properties
- **WHEN** `notes` lists `manuscript` and `manuscript/01-intro.md` has `type: Chapter` and `status: outline`
- **THEN** `MATCH (c:Chapter) RETURN c.status` returns `outline`

#### Scenario: Folder and exclusion
- **WHEN** `notes` is `["manuscript", "!manuscript/drafts"]`
- **THEN** every Markdown file below `manuscript/` is a note except those below `manuscript/drafts/`

#### Scenario: Links between notes and docs
- **WHEN** a note links `[[decisions#Short chapters]]` and a docs section links that note by its file name
- **THEN** both edges end at the existing section and note

#### Scenario: Docs names win
- **WHEN** a note and a docs file have the same name
- **THEN** a docs link by that name still resolves to the docs file and is not ambiguous

#### Scenario: Findings in notes
- **WHEN** a Markdown note has invalid frontmatter, links to nothing, or breaks the ontology
- **THEN** `tg check` reports the frontmatter as an error and the link as a warning, and `tg ontology check` reports the violation at its line

#### Scenario: Entries that match nothing
- **WHEN** the `notes` entries together match no file
- **THEN** `tg check` warns and names the entries

### Requirement: Help topics
The CLI SHALL offer help topics, texts about something other than one command, as `tg help <topic>`. A help topic SHALL be declared as a sub-command of `help` that has a help text instead of something to run, and its aliases SHALL be accepted like its name. `tg help <topic>` SHALL print `Topic: <name>`, a blank line and the topic's text on stdout and exit 0; a command of the same name SHALL win over a topic, and words after a topic SHALL be a usage error. `tg help` SHALL list the topics, sorted by name, each with its summary, under `Additional help topics:` after the commands and the line about a command's options, in the commands' description column, and SHALL end with `Run tg help <topic> to show one of the additional help topics.`; without topics it SHALL show neither. `tg help help` SHALL list the topics under `Additional help topics:` instead of `Subcommands:`, and a topic SHALL have no usage line. An unknown word after `tg help` SHALL be matched against the commands and the topics for similar ones. `tg help topics` SHALL list the topics as `tg help` does, under `Additional help topics:` and followed by the same closing line. `tg help commands` SHALL list every command and sub-command under `Commands:` in one flat list, sorted by its path after `tg` (`ontology check`), each once with its summary, a main command under its parent's path, without aliases and without help topics. `tg help aliases`, also `tg help alias`, SHALL list every alias of a command or sub-command under `Command aliases:`, by its path with the alias in place of the name and with the path it stands for, and every global alias by the word alone with the path it stands for, and every alias of a help topic under `Help topic aliases:` with the topic it shows, each list sorted; with no command alias it SHALL say `No command declares aliases.` `tg help diagnostics`, also `tg help diagnostic`, SHALL list the finding codes of every command that reports findings (`tg check`, `tg ontology check`, `tg okf check`, `tg validate`, `tg drift`, `tg review`, `tg record` and `tg link`) in a section per command, each code with what it means, saying how each command shows its codes; every code those commands can report SHALL be listed. `tg help config-file`, also `tg help .tg/config.json` and `tg help config.json`, SHALL describe the config file: where it lives, that every key is optional, how a missing or broken file is handled and that command-line options win, then each key it supports with what it means and its default, and an example.

#### Scenario: Topic text
- **WHEN** a topic `guide` with the alias `guides` is declared and `tg help guide` or `tg help guides` runs
- **THEN** stdout shows `Topic: guide`, a blank line and the topic's text, and the exit code is 0, while `tg help guide extra` names `guide extra` as an unknown command and exits 2

#### Scenario: Topics in the overview
- **WHEN** `tg help` runs with topics declared
- **THEN** after the command sections and `Run tg help <command> or tg <command> --help for its options.` it lists each topic with its summary under `Additional help topics:`, and its last line is `Run tg help <topic> to show one of the additional help topics.`

#### Scenario: Topics in the help of help
- **WHEN** `tg help help` runs
- **THEN** it lists the topics under `Additional help topics:`, not under `Subcommands:`, and its usage line is `tg help [<command...>]` only

#### Scenario: Topics topic
- **WHEN** `tg help topics` runs
- **THEN** it lists every topic, `topics` among them, sorted by name with its summary under `Additional help topics:`, and ends with `Run tg help <topic> to show one of the additional help topics.`

#### Scenario: Commands topic
- **WHEN** `tg help commands` runs
- **THEN** it lists `check`, `ontology`, `ontology check` and every other command and sub-command once, sorted by path, with its summary, and no alias, main command key or help topic

#### Scenario: Aliases topic
- **WHEN** the sub-command `ontology check` has the alias `chk` and `tg help aliases` or `tg help alias` runs
- **THEN** it lists `ontology chk` for `tg ontology check` under `Command aliases:` and `alias` for `tg help aliases` under `Help topic aliases:`

#### Scenario: Diagnostics topic
- **WHEN** `tg help diagnostics` or `tg help diagnostic` runs
- **THEN** it lists, among others, `link` under `tg check`, `unknown-edge` under `tg ontology check`, `missing-edge` under `tg validate` and `stale-intent` under `tg drift`, each with what it means, and every kind of the finding types of those commands

#### Scenario: Config file topic
- **WHEN** `tg help config-file`, `tg help .tg/config.json` or `tg help config.json` runs
- **THEN** it names `.tg/config.json` and lists the keys `notes`, `code`, `schemaFolder`, `templatesFolder`, `parser` and `sync` under `Keys:`, each with what it means and its default, followed by an example
