---
type: Decision
openspec: [code-layer, lat-resolver, lat-vault-integration, schema-notes, spec-frameworks, symbol-provider, tg-agent-integration, tg-annotations, tg-check, tg-cli, tg-context, tg-drift, tg-impact, tg-review, tg-roles, tg-search, tg-trace, tg-upgrade, tg-validate, tg-write, tg-sessions, tg-harvest]
---
# CLI

The `tg` command line (package `@typedgraph/cli`) is a drop-in replacement for lat.md that also links code into the typed graph. Parts land as OpenSpec changes named `add-tg-*`; sections below say what exists.

## Compatibility contract

`tg` reads the same `lat.md/` folder as lat.md: same section ids, `[[wiki]]` and source links, `@lat:` comments, leading-paragraph rule and `require-code-mention` frontmatter.

"Drop-in" is defined by verdicts: `tg check` and `lat check` must report the same findings on this repository and on real lat.md projects. A differential suite enforces it in CI and gates the release. Typed edges and Cypher are additions on top, never changes to the lat.md format. Specified in `add-tg-check-commands` and `add-tg-lat-resolver`.

## Docs folder

A project keeps its docs in `lat.md/` or, for teams not using lat.md, in `tg.md/`; an existing `lat.md/` always wins, so lat.md projects and `lat check` parity are unchanged.

`existingDocsDir` in `packages/cli/src/root.mts` picks the folder and `findRoot` stops at either (or `.tg/`); a `lat.md/` or `tg.md/` folder that is its own git repository, such as a clone of the lat.md tool, is not a docs folder. `tg init` never searches upward: it sets up the folder it is run in or given. `Project` (`packages/cli/src/project.mts`) exposes it as `latDirName`, which `check`, `export`, `hook` and every lattice command pass to [[packages/core/src/latmd/check.ts#checkLattice]], so section ids start with the folder name (`tg.md/auth#Auth#Login`) and the root index is `tg.md/tg.md`, as `lat.md/lat.md` is for lat.md. Neither folder is scanned as source code. Hook reminders and stale-docs checks name the folder in use. `tg init` uses the existing folder; with none it takes `--docs lat.md|tg.md`, else asks in a terminal (single choice through `Io.select`), else creates `lat.md/`, and `forDocs` in `packages/cli/src/commands/init.mts` rewrites the `lat.md/` paths in the bundled instructions, skills and ontology guide to the chosen folder. The Obsidian plugin reads `tg.md/` folders in place like `lat.md/` ones, and the VS Code extension accepts either as set up.

## Project root

A command works on the nearest project above the current directory or the folder of `--dir`; one that needs no project works on the folder it is given, else `--dir`, else the current directory.

`run` in `packages/cli/src/cli.mts` puts the root in `Ctx.root` and the folder of `--dir` in `Ctx.dir`, null when the option is not given. `validate`, `sync`, `export`, `ontology export`, `ontology import`, `okf check` and `migrate` work on any folder, so they call `targetFolder` in `packages/cli/src/root.mts`: their folder argument or `--vault` wins, and without it and `--dir` they stay in the current directory and never search upward. Paths typed as arguments, such as the output folder of `tg export`, are relative to the current directory whatever `--dir` says. The requirement is "Project root discovery" in the `tg-cli` spec; see [[tests/cli-core#Project root discovery#Folder of a command without a project]].

## Own implementation

`tg` re-implements lat.md instead of wrapping its npm package, so the parsed sections and code links can feed the existing graph, Cypher engine and styling.

The section tree and link resolver live in `core` with no heavy dependencies, because the plugin bundles `core` and the CLI must start fast in agent hooks. Symbols come from a regex finder behind a `SymbolProvider` interface; tree-sitter is an optional later package, not a base dependency. See [[architecture#Monorepo layout]].

## Resolver

[[packages/core/src/latmd/index.ts#LatIndex]] holds every parsed section and resolves ids and links exactly as lat.md does: case-insensitive, short file stems, implicit h1, tiered fuzzy locate.

Markdown is read by [[packages/core/src/latmd/markdown.ts#parseMarkdown]], a line scanner (no remark) that yields the section tree, wiki links outside code and the `require-code-mention` option; [[packages/core/src/latmd/markdown.ts#leadingParagraphIssue]] applies the 250-character rule. Intentional differences from lat.md: `.mts`, `.cts`, `.mjs` and `.cjs` are accepted as source targets. Edge targets already drop `#subpath`, so nested-heading links never make stub nodes; code targets in edges arrive with the code layer.

### Speed on large projects

`tg` runs in agent checklists and on every pull request, so a command must take seconds on a project with hundreds of sections and over a thousand annotated edges.

The suggestion of a `missing` result compares the target with every section, and a graph build resolves each `openspec:` link through [[packages/core/src/latmd/index.ts#LatIndex#resolve]] only to learn that it is no section. So `suggestion` is a getter, worked out when it is read, and the edit distance stops once it exceeds the best match. A file is scanned for symbols once however many links point into it ([[packages/core/src/code/symbols.ts#scanFile]]), and `tg drift` splits each file, and fingerprints each declaration in the diff, once. `tg review` reads the diff once and hands it to impact and drift.

On a project with 732 sections and 979 such links, `tg drift --since` went from 84 s to 1.6 s and `tg review` from 251 s to 2.4 s, with the same output.

<option id="go-rewrite" outcome="rejected">

Rewriting the hot parts in Go. A port of the original section comparison took 23 s on one core where Node took 72 s, so the language alone would have left the commands slow. Not doing the comparison costs nothing in either language, and what is left is spread over starting git, reading files and parsing, with no single part worth a second toolchain and a binary per platform.

</option>

## Commands

`tg locate`, `section`, `refs`, `expand` and `check` (`packages/cli/src/commands/`) read the lattice through `Project` (`packages/cli/src/project.mts`) and validate with [[packages/core/src/latmd/check.ts#checkLattice]].

`check` runs lat.md's four checks in its order: links (including source links verified on disk), code references with `require-code-mention` coverage, directory index files and the leading-paragraph rule; `@tg:` annotations are validated too, and a `@tg:` target counts toward coverage. Output mirrors lat (`- file:line: message`), `--json` gives findings, warnings and file counts, and `check md|code-refs|index|sections` runs one. In a terminal it colors the location, each `[[link]]` in a message, the error count and the success line (styles `location`, `wikiLink`, `error`, `success`, `warning`, `summary` in `packages/cli/src/colors.mts`); colors only wrap parts of the lat-style lines, so the parity gate runs `tg check --no-color` and compares the same text. Locate, section, refs and expand print lat-style previews.

### Parity gate

A vitest suite runs the pinned reference `lat check` (0.12.2, an exact dev dependency) and `tg check` on this repository, a seeded fixture and a snapshot of the upstream lat.md project, and compares the normalized finding sets.

The tests run the copy `npm install` puts in `node_modules` (`packages/cli/test/support/lat.ts`), never the `lat` on the PATH: other versions word findings differently, and 0.13 does. They never skip, so bumping the reference means changing that one version. The one intentional difference is that `.mjs`, `.cjs`, `.mts` and `.cts` links are source links for tg and unresolved for lat, so their message text is normalized. The upstream snapshot lives in `packages/cli/test/fixtures/upstream-lat-md` (MIT, with its license) and has over two hundred findings, so it exercises every message kind.

## Help

`tg --help` lists the global options and the commands; `tg <command> --help` and `tg help <command>` show one command's usage, summary, description and options.

Each `Command` declares its options as `flags: Record<string, FlagInfo>` (`packages/cli/src/cli/command.mts`), and `parseArgs` in `packages/cli/src/cli/args.mts`, where `FlagInfo` is declared, reads the same table ([[cli#Typed options]]). A `FlagInfo` carries what the parser checks (`kind`, `choices`, `separator`) and, for help only, a `description`, a value `placeholder`, and a `default` that help shows and the parser applies; an optional-bool option reads `--[no-]name`; a string, int or choice option shows its `placeholderRaw` as is (`--schema-folder Types`), else `<placeholder>`, else a choice option's `choices` as `a|b` without brackets, since an option's value is always required once the option is given, else its default as is (`--size 5`), else `<value>`, and an option whose `separator` lets one value hold several adds `[,...]` (`--agent claude|codex|...[,...]`). `choices` lists the values an option or argument accepts; the parser enforces it for options, not for positional arguments, so `check` still validates its scope argument itself, against the same `SCOPES` table its `choices` come from. `hiddenChoices` are accepted but never shown in help (aliases such as `--only openspec` for `specs`). Keys that share one `FlagInfo` object are aliases and share a line (`-h, --help`). A current option may name a `group`, the heading of its own help section: `optionSections` lists the options without one under `Options:`, then a section per group, the groups sorted by name and the options in declaration order, all before `Deprecated options:`; a deprecated option, a positional argument and a global option in a command's help, which stands under `Global options:`, ignore their group, while `tg --help` lists grouped global options under their groups. No option declares a group yet. An option marked `deprecated: true` is still accepted but superseded: a command's help lists it in a `Deprecated options:` section after the command's options, or in `Deprecated global options:` after the global options for a global one, usage lines leave it out, and its description names what replaces it (`tg init --no-ontology`: same as `--skip ontology`). `tg init` is the only command with such options: `--write`, `--no-ontology`, `--no-openspec` and `--skills-only`. Both start with the `Usage:` lines and follow them with the summary, without a `tg ontology: ` prefix and wrapped at `LINE_WIDTH` like descriptions but starting in the first column, so the first thing on screen is how to call it. A command may add a `description`, one paragraph between the summary and the first section, for what it reads and writes and when to use it; lists of commands show the summary only, so that stays short. A main command's description wins over its parent's. `commandHelp` in `packages/cli/src/cli/help.mts` gathers what a command's help says, which the website shows too ([[website-build#Command help comes from the CLI]]), and `commandHelpText` prints it: the command's own options, then the global ones it does not override, aligned in one column like the main help, which `helpText` builds from the same global table; both take the commands and global options from `cli.mts` as arguments, so `help.mts` imports nothing from it at run time. An option's `default` is applied by the parser ([[cli#Typed options]]); an argument's is documentation only. `SCHEMA_FOLDER_FLAG`, `TEMPLATES_FOLDER_FLAG`, `VAULT_FLAG` and `FRONTMATTER_EDGES_FLAG` in `packages/cli/src/config.mts` describe `--schema-folder`, `--templates-folder`, `--vault` and `--[no-]frontmatter-edges` once for every command that takes them. The `help` command (`packages/cli/src/commands/help.mts`) and `--help` share `printHelp`, so an unknown command is exit 2 on stderr either way. `unknownCommandMessage` in `packages/cli/src/cli/suggest.mts` words it (`tg: unknown command "xx"; run tg --help`) and, like git, lists the most similar commands below: a command the word is a prefix of scores 1, any other the edit distance with git's weights (swap 0, substitution 2, insertion 1, deletion 3) plus 1, and the best score is listed unless it reaches `SIMILARITY_FLOOR` (7). The candidates are the top-level commands and the help topics, or the sub-commands of the last command found; a candidate scores its best word among its name and aliases and is suggested by its name.

A command also declares its positional arguments as `args: ArgInfo[]` (an `ArgInfo` is a `FlagInfo` with a `name` and `variadic`; `required` defaults to false) and its sub-commands as `subCommands`. Words beyond the declared arguments are a usage error ([[cli#Typed options]]); `subCommands` drive dispatch ([[cli#Sub-command dispatch]]), and each sub-command declares only its own `flags`. A fixed word that selects behavior is a sub-command (`ontology check`, `okf check`, `ontology export`, `hook claude Stop`); free text, folders and targets are arguments, and so is a word that only narrows what the command does (`check [md|code-refs|index|sections]`). Usage lines are generated, never written by hand: `usageLines` in `packages/cli/src/help.mts` gives a command a line of its own when it has no sub-commands, else one per sub-command, the main command (`subCommands['']`, see [[cli#Sub-command dispatch]]) first under the command's own path (`tg ontology`), each `tg`, the path, the argument labels and every option of the command (global ones left out) with its value as in the `Options:` section, bracketed unless `required`, aliases joined with `|`. The help header and the usage errors of commands print the same lines through `usageText`, which wraps each line between tokens (the path, an argument label, an option) so that after the 7-column `Usage: ` or `usage: ` prefix none is wider than `LINE_WIDTH`, continuation lines starting under the first token after the path; `usageLines` keeps one unwrapped line per command. A `Command` may name a `group`, which selects the help section that lists it: `commandSections` puts the commands without one under `Commands:` (`Subcommands:` in a command's help), then gives each group a section of its own. `ALL_GROUPS` in `packages/cli/src/cli/groups.mts` fixes the order of the groups and gives each a summary, and a section is headed by its group's summary (`Search and read the graph:`); a group missing from `ALL_GROUPS` is headed by its name and comes right after the ungrouped commands, such groups sorted by name. `tg --help` also sorts the commands of each section by name, while a command's help keeps its sub-commands in declared order. The top-level commands fall into, in this order, `Agent integration` (`hook`, `mcp`), `Setup` (`init`, `upgrade`, `migrate`, `export`, `import`), `Setup / Low-level` (`gen`), `Ontology` (`ontology`, whose alias is `schema`), `Validation` (`check`, `validate`, `okf`), `Queries` (`cypher`, `edges`), `Editing` (`record`, `link`, `sync`), `Search and read` (`locate`, `section`, `refs`, `expand`, `search`, `reindex`) and `Traceability` (`trace`, `impact`, `context`, `drift`, `review`); only `help` stays under `Commands:`. The only sub-commands with a group are `ontology export` and `ontology import`, which `tg help ontology` lists under `Import and export:` (`IMPORT_EXPORT_GROUP`, headed by its name since `ALL_GROUPS` leaves it out). `optionLines` lays out every such section and the global options and the command lists of `tg --help`, where options, deprecated options and commands share one column at least eight characters wide: each row is indented by `ROW_INDENT` (3) spaces, the label column is as wide as the widest label within `MAX_LABEL_WIDTH` (22), a wider label stands on its own line with its description below, and descriptions wrap at word boundaries to `LINE_WIDTH` (80), continued under the description column; the width is fixed, not the terminal's, so the output is the same everywhere. A command's help lists `Subcommands:`, each by its path after `tg` (`ontology check`, `hook claude Stop`) and its main command first under the command's own path (`ontology`), a section per sub-command group, `Arguments:`, `Options:`, a section per option group, `Deprecated options:`, `Global options:`, `Deprecated global options:` and `Exit codes:`, each only when it has rows, in one column, the arguments, options and exit codes of a command with a main command being the main command's (a command declares exit codes on itself when its main command does not); `Command.exitCodes` maps each exit code (`EXIT_OK`, `EXIT_FINDINGS`, `EXIT_ERROR`) to what it means, and `exitCodeRows` lists them in ascending order, each code in the `cliEnum` style. Every command that runs declares them right before its `run`: `0` and `2` always, since the dispatcher in `run` returns `2` for usage errors, a missing project and thrown errors, and `1` where the command reports findings or no match; an argument reads `<name>` when required, else `[<name>]`, with its placeholder in place of the name; a raw placeholder, and choices without a placeholder, read as is when required, else in brackets (`check [md|code-refs|index|sections]`); `...` follows a variadic one and its default in the description. `printHelp` follows sub-command names: `tg help` refuses one it cannot follow, while `--help` stops at the first word that is no sub-command, since the rest are arguments.

### Colored help

With color on, help is styled through the run's formatter with style keys of its own, so a theme can color help apart from other output.

- motivated_by:: [[cli#Color output]]

`helpText`, `commandHelpText`, `usageText` and `optionLines` in `packages/cli/src/cli/help.mts` build their text as styled text ([[cli#Styled text]]); layout pads and wraps the `plain` text, and `render` styles the parts only at the end, so colored help lines up like plain help and strips back to it. Headings (`Usage:`, `Options:`, `Commands:`, ...) take `cliHeading`, which the base styles alias to `header`; command names, the `tg ...` path of usage lines take `cliCommand`; option names (`--json`, `-h`) take `cliFlag`; `<placeholder>`s and argument names take `cliPlaceholder`; a raw placeholder is a `StyledText`, styled as its declaration says (`SCHEMA_FOLDER_FLAG` gives `Types` `cliDefault`) and plain when it is a string, and one that stands for a value the option takes when not given, as a `default` would, is declared in `cliDefault`, so it looks like a default (`--heading Relations` of `tg sync` too), while one that stands for something else may take other keys; and so does the `...` of a variadic argument inside `<` and `>` (`<capability...>`), while after a label read as is (`a|b...`) it takes `cliModifier`; the `[` and `]` around anything optional take `cliModifier`, and so does all of `[,...]`; each choice of an option or argument (`auto|per-type|single`) takes `cliEnum`, a help topic's name in the lists of `tg help` and `tg help topics` `cliTopic`, and a default shown as an option's value (`--size 5`) `cliDefault`; summaries and descriptions take `cliDescription`. A summary (`Command.summary`), description (`FlagInfo.description`), exit code description (`Command.exitCodes`) and topic text is a `StyledText`, written with the `st` template tag (`` st`run ${st.flag('--write')}` ``): its plain text takes `cliDescription`, and each piece it names takes the key of its `st` helper; `wrapStyled` wraps it between words like plain text, each word keeping its style. The `|` between choices and aliases and other separators stay plain. `tg --help` resolves `--theme` and the color decision itself, since it returns before a command's `Ctx` exists, and passes the formatter to `printHelp`; the `help` command passes `ctx.fmt`. Usage errors on stderr stay plain.

### Help topics

`tg help <topic>` prints a help topic: a text about something other than one command, such as the diagnostic codes or the config file.

A topic is a `Command` with `help(fmt)` in place of `run` (`isHelpTopic` in `packages/cli/src/cli/command.mts`); `command()` refuses one that also declares `run` or `subCommands`. Topics are the sub-commands of `help` next to its main command (`help.subCommands['']`), listed in `HELP_TOPICS` in `packages/cli/src/commands/help.mts`; `helpTopics()` in `packages/cli/src/cli.mts` collects them. `tg help <word>` runs the main command, and `printHelp` looks the word up among the commands first and then among the topics and their aliases, so a topic never hides a command; a path that ends at a topic (`tg help help <topic>`) prints it too, and words after a topic are a usage error. `printHelp` prints a topic through `topicHelpText`, which starts it with `Topic: <name>` and a blank line. `helpText` lists the topics under `Additional help topics:` (`TOPICS_HEADING`) after the command sections and the line about a command's options, in the same column, each name in the `cliTopic` style (`topicRows`), and ends with `topicHint`: `Run tg help <topic> to show one of the additional help topics.` `commandHelpText` lists the topics among a command's sub-commands under that heading instead of `Subcommands:`, and usage lines leave them out, so `tg help help` keeps the single usage line `tg help [<command...>]`; a main command alone among the sub-commands is not listed either. A topic builds its text with `topicText`: the summary, then sections laid out like a command's help. Each topic lives in `packages/cli/src/commands/help-topics/`: `topics` lists the topics as `tg help` does; `commands` lists every command and sub-command by path in one sorted list (`commandPaths`), main commands under their parent's path, without aliases or topics; `aliases` (also `alias`) lists each alias of a command, by its path with the alias in place of the name, and of a help topic, with what it stands for; `diagnostics` (also `diagnostic`) lists the finding codes of each command from the tables in `packages/cli/src/diagnostics.mts`, each typed by the command's own code type so a new code without a description does not compile, and `tg validate` takes its SARIF rule descriptions from there; `config-file` (also `.tg/config.json` and `config.json`) describes the config file and each of its keys, from `CONFIG_KEYS` in `packages/cli/src/config.mts`, typed by `TgConfig` so a new key needs a description; `embeddings` (also `environment`) lists the environment variables that turn on the vector part of `tg search`.

### See also

A command or help topic can name related commands and help topics in `Command.seeAlso`, and its help ends with a `See also:` section listing them.

Each entry is a `HelpTopicLink` (`packages/cli/src/cli/command.mts`): a `type` (`HelpTopicKind`, `'command'` or `'topic'`) and a `target`, the command path after `tg` (`['ontology', 'check']`) or the topic's name (`['aliases']`). `seeAlsoRows` in `packages/cli/src/cli/help.mts` lists a command as `tg <path>` in the `cliCommand` style and a topic as `tg help <topic>`, the topic in `cliTopic`, each with the summary of what it points at, in the order declared. `commandHelpText` puts the section (`SEE_ALSO_HEADING`) after `Exit codes:`, in the shared column, taking a main command's entries over its parent's like exit codes; `topicHelpText` appends it after a topic's text, in a column of its own since a topic's text is already rendered. The help functions do not know the registry, so `printHelp` passes them `resolveHelpLink` from `packages/cli/src/cli.mts`, which finds a command by name or alias and then each sub-command by key or alias, or a topic by name or alias; an entry it cannot find keeps its label without a description, and a test walks every registered command so that none ships.

The links declared so far: `tg init`, `tg upgrade` and `tg gen` link to each other, and `tg init` and `tg migrate`; an export command links to the import command that is its inverse and back (`tg export` and `tg import`, `tg ontology export` and `tg ontology import`); every command that reports finding codes (`tg check`, `tg ontology check`, `tg okf check`, `tg export`, `tg validate`, `tg drift`, `tg review`, `tg record`, `tg link`) links to `tg help diagnostics`; and the topics `commands` and `aliases` link to each other. `tg help topics` lists every topic already, so nothing links to or from it.

- motivated_by:: [[cli#Help#Help topics]] {note: "a topic and a command point at each other the same way"}

## Typed options

Options are declared once, as data, and that one declaration drives parsing, validation, help and the static type of the values a command reads.

`parseArgs` in `packages/cli/src/cli/args.mts` reads `--name value`, `--name=value` and single-letter `-x` against the selected command's table plus the global options; `--` ends the options. Each `FlagInfo` says how its value parses:

- `kind: 'bool'`: given alone it is `true` and never takes the next word; `--name=false` (or `off`, `no`, `0`, `true`, `on`, `yes`, `1`) spells the value out; other spellings, `On` or `y` among them, are rejected. A false bool is left out of the parsed options, as if not given, so `flags.has(name)` reads it correctly; a later `--name=false` drops an earlier `--name`.
- `kind: 'optional-bool'`: read like a bool, and also as `--no-name` (false) and `--no-name=true|false|on|off|yes|no|1|0` (the opposite of the value). Unlike a bool it has no value unless given (`flags.get` returns `undefined`, typed `boolean | undefined`), and false counts as given, so a command can tell "off" from "not given", for example to override a configured setting either way. Only optional-bool options take `--no-`; an option declared as `no-name` keeps its own name. Help labels it `--[no-]name`, and usage `[--[no-]name]`.
- `kind: 'int'`: the value must be an integer and arrives as a number (`--limit 5`).
- `kind: 'string'`: the value as given.
- `kind: 'choice'`: one of the declared `choices` or `hiddenChoices`; any other value is rejected. `choices` are required for this kind and refused on every other, so a `FlagValues` built from a `choice` option without them, or from a `string`, `int` or `bool` option with them, throws (`declarationProblem`).
- `kind: 'choice-bool'`: a `choice` whose value is optional. Given alone it is its `defaultChoice` and, like a bool, never takes the next word; `--name=value` is one of its `choices` or `hiddenChoices`. After `=`, a bool word that is none of its choices also works: `true`, `on`, `yes` and `1` give the `defaultChoice`, and `false`, `off`, `no` and `0` leave it unset (dropping an earlier value), so `--json=false` keeps working. `FlagValues.written(name)` says whether the last value was a choice written after `=` rather than the `defaultChoice` (`--json`, `--json=true`); `outputFormat` uses it to tell `--json` alone from `--json=pretty` ([[cli#JSON output#Conflicting output options]]). Not given it has no value (`undefined`, typed as the union of its choices or `undefined`) unless it declares a `default`. It needs `choices` and a `defaultChoice` among them, takes no `separator`, and no other kind may declare a `defaultChoice` (`declarationProblem`). Help labels it `--name[=a|b]`, or `--name[=<placeholder>]` with a placeholder, and usage `[--name[=a|b]]`. The global `--json` is the one such option ([[cli#JSON output]]).
- `separator` (on a `string` or `choice` option): the value is split, each part trimmed and checked, and arrives as an array (`--agent claude,cursor`).
- `errorMessage(value, flag)` replaces the default message for a rejected value.
- `default`: written as on the command line and parsed like a given value (`default: '3'` on an `int` option reads as `3`). `flags.get(name)` returns it when the option was not given; `flags.has(name)` stays false, so a command can still tell a given value from the default. A bool option without a `default` reads as `false`, as if declared with `default: 'false'`. A bool given as `false` overrides a `default` of `true`. An invalid default throws when the options are parsed. The parsed options are a `FlagValues` map: as a `Map` it holds only the options given.

An unknown option, a missing value or a rejected value is a usage error: `run()` prints every message and exits 2 before the command runs, so a command only ever sees valid values. `required` of an option is not applied by the parser, and the values of positional arguments are not parsed yet: `run` still gets them as strings, and the command checks them.

`run()` refuses arguments a command does not declare (`extraArgs` in `args.mts`), naming them above the usage lines, so a forgotten `--type` or a misspelled sub-command never passes for success. A `required` argument left out is refused the same way (`missingArg`), and a blank word counts as left out, so `tg refs "$UNSET"` does not look for a section named nothing. `Command.ignoresExtraArgs` turns this off for `tg hook` and its sub-commands: Claude Code reads exit 2 from a hook as a block.

How to declare options so that the types follow:

- Write a command as `command({ name, summary, args, flags, run })` (`packages/cli/src/cli/command.mts`). `run` then gets `flags` typed as `ParsedFlags<F & typeof GLOBAL_FLAGS>`: `flags.get('limit')` is `number | undefined` for an `int` option, a union of the choices (and hidden choices) for a `choice` option, an array for one with a `separator`, `boolean` (never `undefined`) for a bool, and never `undefined` when `required: true` or a `default` is declared. A misspelt option name is a type error.
- Declare a table used by more than one command or helper with `flags({ ... })`, and a single shared option with `flag({ ... })` (`SCHEMA_FOLDER_FLAG`); both keep the literal types (`kind`, `choices`) that a plain object type would widen to `string`. A helper takes the parsed values as `ParsedFlags<typeof EXPORT_FLAGS>`.
- Let the declaration validate: declare a `choice` option with its `choices` (and `hiddenChoices` for accepted aliases) for a value from a fixed set, even a set of one (`tg ontology export --format shacl`), use `int` for numbers and a `separator` for lists instead of checking or splitting in `run`; give `errorMessage` when the command's wording should stay.
- Read a bool option with `flags.get(name)` (`true` or `false`), which also honors a `default`; `flags.has(name)` only tells whether it was given as true, since a false bool is never stored. Keep `flags.has` for asking whether a value option was given at all (`tg init --only`, `--schema-folder`).
- Give an option whose fallback is more than a fixed value no `default`, and name that fallback in help with `placeholderRaw` instead: `--schema-folder` and `--templates-folder` show `DEFAULT_SCHEMA_FOLDER` and `DEFAULT_TEMPLATES_FOLDER` (`Types/` and `Templates/`), but fall back to `.tg/config.json` first, so `flags.get` stays `undefined` when they are not given and their commands pass it to `resolveSchemaFolder` and `resolveTemplatesFolder`. A `default` there would hide the config. `tg sync --heading` names `DEFAULT_INVERSE_HEADING` (`Relations`) the same way. Declare such a placeholder in `cliDefault` (`[['cliDefault', 'Types']]`), so colored help shows it like a default ([[tests/cli-core#Colored help#Value placeholders]]); a raw placeholder that stands for something other than a value may take other keys, but none may leave text unstyled unless the test lists it as an exception with a reason ([[tests/cli-core#Colored help#No unstyled raw placeholders]]).

## Interactive mode

The global optional-bool option `--[no-]interactive` overrides the host's guess whether a person is at the terminal to answer questions.

The host reports its guess as `Io.interactive`; `main.mts` guesses yes when stdin and stdout are both terminals and always provides `Io.ask`, `Io.choose` and `Io.select`. `run` in `packages/cli/src/cli.mts` takes `--interactive` or `--no-interactive` (the last one written wins) over that guess, sets the result as `Ctx.interactive`, and passes the three prompts on only when it is true (the pickers wrapped to get `{ color }`, see [[cli#Color output]]), so a command that asks checks for the prompt it needs (`!!ctx.choose`) and scripts, CI and hooks never block. A host without prompts stays non-asking even with `--interactive`. `Io.interactive` is separate from `Io.isTTY`, which says only whether stdout is a terminal and feeds the color decision. The checklist and single choice of `packages/cli/src/tui.mts` need a terminal for raw key input, so `--interactive` without one fails with a message instead of hanging.

## JSON output

`--json` takes an optional format: `pretty` (also `--json` alone), `compact` or `minify`, so one flag both asks for JSON and says how to lay it out.

It is not a global option: each command that prints JSON declares `json: jsonFlag('pretty')` among its own options, a `choice-bool` over `JSON_FORMATS` with `defaultChoice: 'pretty'` ([[cli#Typed options]]), so help and completion offer `--json` only where it does something. Declared options parse anywhere on the command line, so `tg --json check` still works. `jsonFlag`, `JSON_FORMATS`, the `JsonFormat` type and `toJson` live in `packages/cli/src/cli/json.mts`, and `cli.mts` re-exports them for commands. `run` passes `Ctx.json` (whether any format was given) and `Ctx.jsonFormat` (the format, the `defaultChoice` of the command's `json` option when none was, `pretty` for a command without one), and every command prints its document through `toJson(value, ctx.jsonFormat)`, never `JSON.stringify` directly, so all commands follow the flag. `toJson` indents by two spaces for `pretty` and leaves out all whitespace for `minify`; `compact` is the same as `minify` for now, a name reserved for a denser layout that still breaks lines (one array element per line, say) without changing what scripts ask for. Commands with a `--format json` of their own (`validate`, `review`, `drift`, `context`, `harvest`) use `Ctx.jsonFormat` too, so `--format json --json=minify` minifies.

`locate`, `section`, `refs`, `expand`, `search`, `cypher`, `edges`, `init` and `upgrade` printed one line before formats existed, and scripts and agents read them that way, so they keep it: each declares `json: jsonFlag('minify')` instead. Not given, `Ctx.jsonFormat` is the `defaultChoice` of the command's `json` option, so it is `minify` for these commands, and `--json=pretty` indents them.

The MCP server runs its commands with `--json=compact`: tool results are read by a model, where indentation only costs tokens, and `compact` lets that output follow a denser layout later.

### JSON formats in --format

A command whose `--format` takes `json` also takes `json:pretty`, `json:compact` and `json:minify`, so one option both picks JSON and lays it out.

- motivated_by:: [[cli#JSON output]] {weight: primary}

`formatFlag(choices, description)` in `packages/cli/src/cli/json.mts` declares such a `--format`: a `choice` over the command's own choices, with `JSON_FORMAT_CHOICES` as `hiddenChoices` ([[cli#Typed options]]), so help shows `text|json|sarif` and names `json:<format>` in the description, and completion leaves them out (a `:` also splits words in bash). Its error message lists `json[:pretty|compact|minify]` among the choices. `outputFormat` splits the value into the output format and the JSON format: `json:minify` is `['json', 'minify']`, and any other value is itself with `ctx.jsonFormat`, so `--format json --json=minify` still minifies. `validate`, `drift`, `review`, `context` and `harvest` declare their `--format` this way.

### No JSON output

A command that prints no JSON rejects `--json`, in any of its formats, as a usage error: `tg <command> does not print JSON; leave out --json`, exit 2.

- motivated_by:: [[cli#JSON output]] {weight: primary}

Such a command (`import`, `reindex`, `gen`, `mcp`, `completion`, `help`, the hooks) does not declare `json`, so the parser rejects the option as unknown, and `run` in `packages/cli/src/cli.mts` names the command in the message instead of `unknown option --json`. While `--json` was global, these commands took it and printed their text anyway, so a script that asked for JSON got a sentence it could not parse. `--json=false` is rejected too: the option does not exist there.

### Conflicting output options

`--json` beside a `--format` that is neither `json` nor `json:<format>` asks for two outputs, so it is a usage error: `--json and --format <value> ask for different output; give one of them`, exit 2.

- motivated_by:: [[cli#JSON output#JSON formats in --format]] {weight: primary}

`outputFormat(ctx, given, fallback)` in `packages/cli/src/cli/json.mts` reads both options: without `--format` it is `json` under `--json` and `fallback` otherwise, and with `--json` beside another format it throws a `UsageError` (`packages/cli/src/cli/usage-error.mts`), which `run` prints as it is and turns into exit 2. `validate`, `drift`, `review`, `context` and `harvest` call it first in `run`, so a conflict stops them before they read the project. The commands used to disagree here: `drift`, `validate` and `review` printed the `--format`, while `context` and `harvest` printed JSON; an error is the one answer neither kind of script relies on silently. Two layouts conflict the same way: `--json=minify --format json:pretty` throws `--json=minify and --format json:pretty ask for different JSON layouts; give one of them`, and the same layout written twice is fine. Only a layout written out counts: `run` passes it as `Ctx.jsonFormatGiven`, from `FlagValues.written('json')`, which the parser sets for a choice after `=` and clears for `--json` alone or a bool word (`--json=true`), so `--json --format json:minify` minifies. Before, a `json:<format>` silently won over `--json=<format>`.

## Sub-command dispatch

`run()` in `packages/cli/src/cli.mts` selects sub-commands from the declared `subCommands`, so no command reads its own first argument to find out which one it is.

A `Command` may declare `aliases`, other names it is invoked by: `CommandRegistry.find` matches a top-level command by name, then by alias, and `subCommandOf` a sub-command by key, then by alias, so dispatch, `--help` and `tg help` accept them alike. `commandNames` turns the words typed into the command's names for help and usage errors, and `commandHelpText` lists the aliases by their full path (`tg ls`, `tg ontology c`) on an `Aliases:` line right after the usage, joined with `, ` in the `cliCommand` style and wrapped like usage lines (`wrapTokens`), continuing under the first alias. `CommandRegistry.register` throws when a different command with a registered name is registered, and ignores the same command registered again. A unit test keeps every name and alias unique among the top-level commands and among the sub-commands of each command, since a clash would silently shadow one of them.

A command may also declare `globalAliases`, top-level words that stand for its whole path, so a command can move under a parent (`tg requirements drift`) and keep its short form (`tg drift`); a main command's stands for its parent's path. `CommandRegistry.globalAliasPaths` in `packages/cli/src/cli/registry.mts` collects them from the registered command trees, and `CommandRegistry.globalAlias` resolves a word to its path unless a top-level command or alias has that name, which wins. `expandGlobalAlias` in `packages/cli/src/cli.mts` replaces the word with the path at the start of `run()`, and `printHelp` does the same for `tg help <word>`, so everything after the expansion, options, usage errors, `noProject` and help included, sees the target as if its path had been typed. `commandHelpText` lists a command's global aliases, and its main command's, after its own aliases on the `Aliases:` line as `tg <alias>`; `tg help aliases` lists each by the word alone with the path it stands for; `tg --help` and `tg help commands` leave them out, while `unknownCommandMessage` suggests them like top-level commands. The uniqueness tests treat them as top-level words ([[tests/cli-core#Sub-command dispatch#Unique names and aliases]]). No command declares one yet.

`selectSubCommands` walks the positionals after the command while each names a sub-command of the last one, nesting as deep as declared (`hook claude Stop`); it skips options using the flags of the whole sub-command tree, so `tg ontology --vault v export out.ttl` still finds `export`. A command has either `run` or `subCommands`, never both: `command()` in `packages/cli/src/cli/command.mts` throws when given both. A command with sub-commands that also runs on its own declares that main command as `subCommands['']` (`{ name: '', summary, flags, run }`), so its options and summary sit beside its siblings' rather than on the parent; a command without one only groups sub-commands (`okf`, `hook claude`). `runner` in `packages/cli/src/cli.mts` picks what runs: the last command on the path when it has a `run`, else the main command of the nearest command on the path that has one, which gets the words after that command as arguments (`tg ontology` lists the ontology; `hook['']` reports an unknown hook and exits 0, so a hook never blocks an agent). Only the `flags` of what runs are parsed, so an option of a sibling sub-command is an unknown option. With nothing to run the usage lines are a usage error (exit 2). The word `''` never selects a sub-command, so a main command runs only when no other one is named. A sub-command needs no project when any command on its path, or the main command that runs, sets `noProject`. Shared setup lives in helpers the sub-commands call: `inSchemaFolder` in `schema.mts`, `withOntology` in `ontology.mts` and `hookEvent` in `hook.mts`.

## Shell completion

`tg completion bash|zsh|fish|powershell` prints a static completion script for commands, sub-commands, options and their values, generated from the same declarations as help and dispatch.

- motivated_by:: [[cli#Typed options]] {weight: primary}
- motivated_by:: [[cli#Sub-command dispatch]]

`completionModel` in `packages/cli/src/cli/completion.mts` turns the registered commands and `GLOBAL_FLAGS` into one model: at each command path the sub-commands, the options `run()` would parse there (those of the command `runner()` picks for the path, so a command with a main command `subCommands['']` offers the main command's, then the global options it does not override, an optional-bool under both `--name` and `--no-name`), and what completes each argument; and for each top-level command every option of its sub-command tree that takes a value, so the scripts skip an option's value when walking the words, as `selectSubCommands` does; a `choice-bool` option is listed there too, its values marked `attached`. Commands and sub-commands are offered by their names and aliases, and a path through an alias gets a node of its own, so `tg help diagnostic` completes like `tg help diagnostics`; the main command's key `''` is never offered, and the help topics complete as the sub-commands of `help` they are. Deprecated options and `hiddenChoices` are accepted but never offered. A value completes from its `choices`, else from `suggestions` (values a string option also accepts others besides, such as theme names for `--theme`), plus what `complete` names: `file`, `dir`, `section` or `command` (the top-level command names, for `tg help`). Both are completion-only fields of `FlagInfo`; the parser ignores them. A value with a `separator` completes again after its last separator (`--agent claude,cu`).

`completionScript` in `packages/cli/src/cli/completion.mts` writes the model into the script of each shell as data (`case` tables in bash and fish, associative arrays in zsh, hashtables in PowerShell) and adds one walker per shell that reads the words before the cursor the way `run()` does: `--` ends the options, an option is skipped with its value when it takes one, positionals select sub-commands while they name one, and the rest count as arguments. Options are offered only once a word starts with `-`, as git does; `--name value` and `--name=value` both complete the value. A `choice-bool` option such as `--json` takes its value only after `=`, so the model marks its values `attached`: the scripts complete `--json` typed out in full to `--json=` without a trailing space (`compopt -o nospace` in bash, `compadd -S ''` in zsh; fish adds none after `=`, PowerShell never does), complete the values after `--json=`, and never skip the word after a bare `--json`. Descriptions show where the shell shows them (zsh, fish, PowerShell).

<option id="static" outcome="chosen">

A static script, like git's: completing a command or option never starts Node, which takes about a tenth of a second. A script goes stale when tg is upgraded, so its header asks to regenerate it.

</option>

<option id="dynamic" outcome="rejected">

A script that asks a hidden `tg __complete` for every candidate, as cobra and clap generate: always current, but every Tab starts tg.

</option>

Only section ids, which depend on the project and change with every edit, are asked of tg at completion time.

### Section ids

`tg completion sections` prints every section of the project, one id per line, in the shortest form that still names it, for the scripts to complete section arguments (`tg section`, `tg refs`, `tg locate`, `tg link`, `--proposed-by`).

A script passes on the last `--dir` before the cursor, unquoted and with `~` expanded, so the ids are those of that project.

`sectionCompletions` in `packages/cli/src/commands/completion.mts` tries the bare file name with the file's title heading left out (`cli#Help`), then with it, and keeps the first form that `resolveRef` resolves to the same section without ambiguity; otherwise the full id. An id with spaces is escaped by each shell as it inserts it (`cli#Test\ specs` in bash).

## Symbols

`lookupSymbol` in `packages/core/src/code/symbols.ts` answers found, absent or unresolvable for `file#Class#method` paths using regex finders for TS/JS, Python, Go, Rust and C.

The finders mask comments and strings first (`maskCode`), then track brace depth, so nesting survives braces in strings and regex literals. A TypeScript or JavaScript template string is followed through its `${}` interpolations, which are scanned as code, and blanked as a whole up to its own closing backtick. Absence is only reported when the file scanned cleanly: unbalanced input or a body written on its declaration line makes the answer `unresolvable`, never a false error. Like lat.md, only top-level symbols and one level of members are addressable. `registerProvider` swaps in another implementation per language, the hook for a later tree-sitter package. `packages/cli/src/walk.mts` enumerates files with nested `.gitignore` support through the pure matcher `compileIgnore`.

## Packaging

One bundled package `@typedgraph/cli` exposes the `tg` binary, built with esbuild like the plugin and sidecar. Workspace packages share the `@typedgraph/*` scope and stay private; only `@typedgraph/cli` is published.

`packages/cli` builds `dist/tg.mjs` with esbuild (`npm run build:cli`); `src/cli.mts` holds the registry, argument parsing and exit-code contract (0 ok, 1 findings, 2 usage or internal error), `src/root.mts` the upward root search for `lat.md/` or `.tg/`. Commands register themselves from `src/commands/`. The tag workflow publishes it when an `NPM_TOKEN` secret exists, and `scripts/version-bump.mjs` keeps its version in step.

The public product name is Typed Graph (see [[publishing#Plugin releases]]), so the npm scope is `@typedgraph`. Ownership of that scope was not verifiable during design and must be confirmed before the first publish. A layered library (`@typedgraph/core`) is deferred until the parser API settles.

- motivated_by:: [[publishing#Plugin releases]] {since: "2026-10-04", note: "the npm scope follows the public product name Typed Graph"}

## Color output

No command writes color or text-style escape sequences when `--no-color` is given, or when `NO_COLOR` is present in the environment (any value, empty included) and `FORCE_COLOR` is not; `--color` turns color on over both.

The requirements are `Color opt-out`, `Color by default` and `Color override` in the `tg-cli` spec. `run` in `packages/cli/src/cli.mts` decides once through `shouldColorize` in `packages/cli/src/colors.mts`, from the optional-bool `--[no-]color` ([[cli#Typed options]]: `true`, `false`, or `undefined` when not given, the last one written winning), `Io.env` and `Io.isTTY` (stdout is a terminal; `main.mts` sets it, other hosts and tests leave it off), and passes the answer to commands as `Ctx.color`. A given `--color` or `--no-color` comes first and beats everything, as `FORCE_COLOR=1` or `NO_COLOR=1` alone would. Otherwise the answer mirrors Node's `styleText` for stdout by calling Node's own color-depth logic on `Io.env`: a present `FORCE_COLOR` decides alone and overrides `NO_COLOR`; else any `NO_COLOR`, even an empty one, turns color off, and stdout must be a terminal whose `TERM` supports color. The MCP server runs its commands with `--no-color`, so tool results stay plain under `FORCE_COLOR`. The global `--theme <name>` option picks the styles from the predefined themes in `colors.mts` (`THEME_NAMES`: `default`, `monochrome`, `bright`, `nocturne`, `daylight`, `pastel`, `signal`; the JSON files in `packages/cli/src/themes/` hold them, and `default` is `signal`); `run` checks the name before the command runs (exit 2 on an unknown one). A value containing `/`, `\` or `:` (`isThemePath`) is a theme file instead, resolved against the working directory and read by `loadThemeFile`, which validates the JSON (style keys, formats, key references) and builds the styles with `parseThemeFromJson`, as the predefined themes are built; a bare name that is not a theme gets an error recommending `./`, `../` or `/`. `run` builds one formatter per run from the theme's styles and `Ctx.color` with `createFormatter` in `packages/cli/src/colors.mts`, resolving the theme's key references once, and passes it as `Ctx.fmt`; with color off each of its styles returns the text unchanged. Commands style text only through `ctx.fmt` and never build a formatter of their own; `tg ontology`, `tg check`, `tg ontology check`, `tg okf check`, `tg validate`, `tg trace` and the diffs of `init`, `upgrade` and `migrate` use it. In the `tg ontology` listing each heading and label has a key of its own (`nodeTypeHeading`, `edgeTypeHeading`, `propertyHeading`, `attributeHeading`, `elementHeading`, `edgeHeading`, `sectionHeading`); the shipped themes alias them to `header` and `subHeader` unless they style them apart. The four finding lists share `formatFinding`, `formatMessage`, `formatLocation` and `highlightLinks` from the same file: gray `file:line`, cyan `[[links]]`, red errors, yellow warnings, green success lines; each command keeps its own bullets, so the plain text is unchanged. Names inside a message are styled where it is built, as styled text ([[cli#Styled text]]): a finding carries `messageParts` beside its plain `message`, which `formatMessage` styles like the `tg ontology` listing. `checkOntology`, `checkOkf`, `checkDocuments`, the inverse-edge diagnostics of `canonicalView` and every diagnostic `tg validate` reports (`validateSchemas`, the declaration, inheritance, alias and inverse checks of `readSchemaNote` and `schemaSetFromNotes`, the graph's edge-note and link diagnostics, style and edge embed warnings and AsciiDoc warnings) style their names; `toJson` in `packages/cli/src/cli/json.mts` leaves `messageParts` out of `--json` ([[cli#JSON output]]). The diffs of `init --dry-run`, `upgrade` and `migrate --dry-run` come from `unifiedDiff` in `packages/cli/src/diff.mts`, which takes the formatter and colors whole lines (bold headers, green `+`, red `-`, cyan `@@`, context lines in `diffUnchanged`, which the predefined themes dim); its result is only ever printed, never written to a file. The colors named here and in the specs are those of the fixed palette the color tests use (`TEST_STYLE_OPTIONS` in `packages/cli/test/support/test-theme.ts`); `useTestTheme` installs it as the default theme through `setMockTheme` in `colors.mts`, which makes `resolveTheme` return given styles for a theme name until it is undone, so changing a shipped theme does not break those tests. `scripts/color-preview/` renders the colored output of these commands on generated fixtures to one HTML page, to review the colors without a terminal (see its README). `scripts/color-schemes/` builds a page for trying color schemes on the output of the same commands, with each styled run tagged by its style key; a run nested in another (`` fmt.optional(`--flag ${fmt.value("abc")}`) ``) keeps the keys of both and shows, as `styleText` draws it, the outer formats with the inner ones on top. The terminal pickers in `packages/cli/src/tui.mts` (`checklist`, `select`) draw their own styling, so `run` wraps `Io.choose` and `Io.select` to pass them `{ color }`; with it off they drop the SGR codes and keep only the cursor movement they need to redraw.

## Styled text

Output that names things (a command, a path, an edge type, a property) is built as styled text: plain runs and pieces tagged with a style key, so only rendering decides the colors.

- motivated_by:: [[cli#Color output]]

`packages/core/src/styling.ts` holds the model, in core so that findings built there carry their styles too. `STYLE_KEYS` declares every style key (`StyleKey`), grouped by where it is used, with what each names; `packages/cli/src/colors.mts` re-exports it and gives each key its formats through the themes. A `StyledPart` is a plain string or a `[style key, text]` pair, and a `StyledText` is a plain string or a list of parts; `parts` (`styledParts` in the core index) normalizes one to a list, and `plain` (`plainText`) joins its text without styles. Nothing in core writes escape sequences.

Styled text is written with the `st` template tag: the literal text stays plain, each interpolated value keeps its own pieces (a nested `st` text, a list from `st.join`), numbers are written as is, adjacent plain runs merge, and a text with no styled piece comes back as a plain string. Each helper wraps one piece in the key of one convention: `st.cmd` `cliCommand` (a `tg ...` command), `st.flag` `cliFlag` (`--write`), `st.loc` `location` (a file, folder or `file:line`), `st.link` `wikiLink`, `st.value` `cliEnum` (a literal value or choice), `st.default` `cliDefault`, `st.placeholder` `cliPlaceholder`, `st.code` `diagnosticCode`, `st.edge` `edgeTypeRef`, `st.type` `nodeTypeRef`, `st.topic` `cliTopic`, `st.prop` `propertyName`, `st.propValue` `propertyValue`, `st.propType` `propertyType` (a property kind such as `text`), `st.element` `elementNameRef` (`<rule>`) and `st.section` `sectionName`. A helper returns a one-piece list rather than a bare pair, so it can stand anywhere a `StyledText` can. `st.join(items, separator)` joins styled items with a plain separator (`, ` by default). A new convention gets a helper on `st` over an existing or a new style key, never a raw pair at the call site.

Help texts (`Command.summary`, `FlagInfo.description`, `Command.exitCodes`, topic texts) are `StyledText`, rendered by `render` in `packages/cli/src/cli/styling.mts` ([[cli#Help#Colored help]]). A finding or `Diagnostic` keeps its plain `message` for JSON, SARIF and plain output and carries the same text as `messageParts`; `styledMessage(text)` gives both from one `st` text (`{ code, ...styledMessage(st`...`) }`), leaving `messageParts` out for a plain one. `formatMessage` in `colors.mts` renders the parts through the run's formatter and highlights `[[links]]` in their plain runs; when the parts do not spell the message, it prints the plain message with its links highlighted. With color off every key renders as its text, so colored output strips back to the plain one.

## Annotations

Code points at docs with `@lat: [[section]]`, a plain `references` link, or `@tg:` followed by the existing inline edge grammar, e.g. `// @tg: implements:: [[auth#Login]] {since: 2}`.

One grammar serves notes, docs and code (see [[edge-syntax#Inline edge form]]). A bare `@tg: [[x]]` equals `@lat:`. The edge source is the symbol declared within three lines after the comment, else the file; only a `@tg:` annotation that falls back to the file gets a warning, an `@lat:` one attaches silently as lat.md does. Arrow syntax is deferred.

[[packages/core/src/code/annotations.ts#scanAnnotations]] finds them: `@lat:` uses lat.md's exact pattern (`//` or `#` comments, one link) so both tools see the same references, while `@tg:` also accepts block, JSDoc and SQL-style comments. [[packages/core/src/code/annotations.ts#checkAnnotationTarget]] (resolve one edge target) and [[packages/core/src/code/annotations.ts#schemaIssues]] (advisory checks against a schema note's `edges` list) are tested core helpers for other callers; `tg check` does not call them and resolves annotation targets through its own link check.

An `implements` annotation may carry `{reviewed: "fp:<12 hex>"}`, the fingerprint of the declaration when someone last re-read it against its intent; `tg drift` prints the value to paste (see [[cli#Change drift#Fingerprints for review]]).

## Code layer

Source files and symbols appear in the graph as derived `CodeFile` and `CodeSymbol` nodes, off by default in the plugin, `annotated` in the CLI, and never written into the vault.

[[packages/core/src/code/layer.ts#buildCodeLayer]] turns scanned files into nodes: `CodeFile` (`lang`, `lines`) and `CodeSymbol` (`name`, `kind`, `lang`, `path`, `symbol`, `lines`), keyed `path` and `path#Class#method`, the same text a `[[path#symbol]]` link carries so links and nodes agree and no stub appears. `contains` edges run from a file to its top-level symbols and from a class to its members; annotation edges keep their type, sign and properties. Mode `annotated` keeps annotated symbols, what annotations point at and their files; `all` keeps every symbol. [[packages/core/src/latmd/graph.ts#buildLatGraph]] adds the layer to the section graph for `tg cypher --code off|annotated|all` (or `TG_CODE`), and prose links to `[[src/x.ts#fn]]` become `references` edges to the symbol node. [[packages/core/src/graph/graph.ts#Graph]] takes an optional subpath resolver so a typed edge in a note, `[[src/auth.ts#login]]`, also ends at the symbol node.

In Obsidian, [[packages/plugin/src/code-layer.ts#CodeLayer]] reads vault source files read-only (folder from the `Code folder` setting) and keeps the nodes current on file changes. The `Code in the graph` setting and a dropdown in the Graph view switch the mode; a block header `code: hide` removes code nodes from one query's graph ([[packages/graph-ui/src/elements.ts#excludeCode]]), and results above the element cap still fall back to a table. Code nodes have distinct built-in styles below every configured style ([[visualization#Styling]]). The sidecar mirror does not yet carry code nodes because the sidecar reads only markdown. See [[architecture#Source of truth]].

## Search

`tg search` ranks sections lexically with no key or network, and becomes hybrid lexical plus vector when an embedding provider is configured.

[[packages/core/src/latmd/search.ts#LexicalIndex]] scores title, leading paragraph and body with weighted BM25 and is rebuilt on every call. With `TG_EMBED_PROVIDER` (`ollama` or `openai`) or a key set, `packages/cli/src/embed.mts` embeds each section in pieces ([[cli#Search#Vector hits]]) through the sidecar's provider classes; nothing is configured by default, so a bare run never touches the network. [[packages/core/src/latmd/search.ts#rankSections]] fuses the lexical and vector lists with reciprocal rank fusion and then applies the exact tier: when the query is one identifier-like token (camelCase, or containing `_ . / : # @ -`), every section whose id, file, heading or body holds it ranks first, labeled `exact match`. [[packages/core/src/latmd/search.ts#identifierTokens]] also indexes a token's `#` parts and `/` suffixes, so `LexicalIndex` and `search.ts` are found inside a link to `packages/core/src/latmd/search.ts#LexicalIndex`. The prompt hook ranks the same way, lexically. `--json` hits carry `tier`, 1-based `ranks` per list and the vector `similarity`. A failing provider degrades to lexical results with a notice and exit 0. `LAT_LLM_KEY`, `LAT_LLM_KEY_FILE` and `LAT_LLM_KEY_HELPER` are honored as aliases of `TG_EMBED_KEY*`, with lat.md's prefix convention (`sk-` OpenAI, `vck_` Vercel AI Gateway), and keys are never written anywhere. Vectors live in `.tg/vectors.json` plus `.tg/vectors.f32`, keyed by the hash of each piece's text, the model and the chunker version, self-ignored by a `.gitignore` inside `.tg/` and rebuilt by `tg reindex`.

### Vector hits

A section is embedded in pieces, counts by its best piece, and is a hit only when that piece is similar enough to the query, so a nonsense query finds nothing.

[[packages/core/src/latmd/search.ts#sectionChunks]] cuts a body into pieces of at most 1,500 characters, at paragraphs, then sentences, then words, and puts the section's id and summary above each, so text late in a long section is found and still says where it belongs. An edit embeds only the pieces it changed. [[packages/core/src/latmd/search.ts#vectorRank]] drops pieces below the floor, keeps the best piece of each section and only then takes the top 50, so a few long sections cannot fill the list.

The floor is a cosine similarity: 0.55 for Ollama models, the best value on the tuning half of [[cli#Search#Ranking evaluation]], and 0.2, lat.md's value, for OpenAI-compatible ones, which have not been measured. Models spread their similarities differently, so `TG_SEARCH_MIN_SIMILARITY` sets it for a model it does not suit, and `similarity` in `--json` shows where the cut falls. It holds for `tg search --role` too.

### Ranking evaluation

`npm run eval:search` scores 44 labeled queries over this repository's `lat.md/` for the previous and the current ranking, so a ranking change is measured rather than guessed.

The queries in `eval/search/queries.json` are identifiers, keywords, paraphrases (meaning) and nonsense, split into a tuning and a held-out half. `eval/search/run.mts` reports MRR@10, nDCG@10 and recall@5 per half and per kind, lexically always, hybrid when a provider is configured, and for `lat search` with `--lat`; `--verbose` lists every query whose answer is not first, and `--floors` tries similarity floors. `--record` writes the lexical held-out MRR@10 to `eval/search/baseline.json`, and a vitest test fails CI when the current ranking falls below it. The corpus is this repository's own docs, so a docs change that moves a labeled section or mentions a labeled identifier elsewhere can move the numbers: fix the labels or re-record. Current results are in [[embedded-search#First iteration results]].

## Agent integration

`tg init`, `gen`, `hook` and `mcp` match lat.md's agent layer and add `cypher` and `edges` over the section graph, eight bundled skills and tg steps in OpenSpec's own skills.

`tg init` sets up one or more coding agents from `--agent` (comma-separated `claude`, `codex`, `cursor`, `github-copilot`, `opencode`, `kilocode`, `pi`, `oh-my-pi`, `agents`, OpenSpec's ids) and any of six parts from `--only` or `--skip`: `instructions`, `hooks`, `skills`, `specs` (formerly `openspec`, still accepted), `ontology` and `roles` (`packages/cli/src/commands/init.mts`, `agents.mts`). The `specs` part runs the spec framework step described in [[cli#Spec frameworks]], and `roles` the one in [[cli#Roles#Default roles]].

In a terminal, without `--json` or `--yes`, it is a small setup TUI (`packages/cli/src/tui.mts`, reached through `Io.choose` and `Io.ask`, which `run` passes on only when interactive: at a terminal, unless [[cli#Interactive mode]] says otherwise): an arrow-key checklist of agents with the detected ones ticked, a checklist of parts (all ticked), the docs folder choice, the spec frameworks checklist, an installer choice per missing framework an integrations checklist and a checklist of default roles, then the files are written and listed. Agents are detected from their folders and instruction files and from the `openspec-*` skill folders OpenSpec writes. Each agent's skills go to its own folder (`.claude/skills`, `.agents/skills` shared by Codex and generic agents, `.cursor/skills`, `.github/skills`, `.opencode/skills`, `.kilocode/skills`, `.pi/skills`, `.omp/skills`), written once per folder; Claude Code gets `CLAUDE.md`, Cursor `.cursor/rules/tg.mdc`, the rest one `AGENTS.md` block. Hooks and MCP registration stay Claude Code only.

`tg init` writes by default and lists each file it created or updated; `--dry-run` prints the diff instead and writes nothing, and `--write` is accepted for older scripts and changes nothing. Outside a terminal nothing is asked: detected agents (or Claude Code) and all parts are used. The managed block is bounded by `%% tg:begin %%` markers so re-runs replace only it; an existing `lat:begin` block is replaced only with `--migrate`, which also swaps `lat hook claude` hooks and the `lat` MCP entry. `--agent` picks Claude Code (CLAUDE.md, `.claude/settings.json` hooks, `.mcp.json`, skills), `agents` (AGENTS.md) or `cursor`. Templates and skills are markdown files in `packages/cli/templates/`, bundled as text. For Claude Code, `init` installs the skills `tg-docs` (lat.md maintenance), `tg-graph` (Cypher over the section graph), `tg-trace` (linking OpenSpec requirements to code, tests and docs), `tg-impact` (what a code change touches, before and after) `tg-audit` (specs against code, classified as stale spec, code bug or open decision) `tg-migrate` (finishing a [[cli#Migration]] by resolving the links `tg migrate` left plain) `tg-team` (the team map: who owns, knows and decided what, and which agent acts for whom, routing a "why" to the people who can answer it) and `tg-harvest` (turning `tg harvest` candidates into dry-run records with quoted evidence, see [[cli#Harvest]]). The team ontology the `tg-team` skill uses is opt-in: `tg gen team-types.md` prints it (`packages/cli/templates/ontology/team-types.md`) with `Member`, `Team` and `TeamAgent` (names no gallery ontology declares, so a note can be `[Person, Member]` or `[Agent, TeamAgent]`), edges such as `owns`, `knows_about`, `acts_for` and a `decided_by` that ends only at a `Member`, so an agent can propose but `tg ontology check` refuses it as the decider. `tg init` never writes it, and the skill asks before saving it as `Types/team-types.md`. When OpenSpec's propose, apply, archive or explore skills exist in a selected agent's skills folder (`<skills>/openspec-*/SKILL.md`), or Claude Code's `/opsx` commands do, `withOpenspecBlock` in `packages/cli/src/commands/init.mts` appends the matching block from `packages/cli/templates/openspec/` between `<!-- tg:begin -->` and `<!-- tg:end -->` and replaces only that block later, so `openspec update` followed by `tg init --write` restores it. When `openspec/config.yaml` exists, `withOpenspecRules` in `packages/cli/src/commands/openspec-config.mts` adds the rules in `packages/cli/templates/openspec/config-rules.md` to its `rules` for `proposal`, `specs`, `design` and `tasks`, prefixed `tg:` so later runs replace only them, keeping other rules and comments through the `yaml` document API. OpenSpec injects these rules into what it generates, so its task lists ask for `implements` and `verifies` annotations, `openspec:` frontmatter in the lat.md docs and a closing `tg check` (with the `lat` integration below, `lat check` too) and `tg trace`. The bundled templates ask for `lat check` wherever they ask for `tg check` only for projects that use the `lat` integration, which keeps them passing lat.md's own validator too. The `github-action` integration writes `.github/workflows/typed-graph.yml` instead, described in [[publishing#GitHub Action]]. `tg init --integrations lat,github-action|none` chooses them (`INTEGRATIONS` in `packages/cli/src/integrations.mts`); without the flag a terminal run shows an integrations checklist after the spec frameworks, apart from the parts so `--only` and `--skip` leave it alone, and otherwise the integrations the project already uses are kept, none for a new project. The templates mark the text an integration adds as `{{if:lat-integration}}...{{end}}`, with `{{if:lat-integration}}...{{else}}...{{end}}` where the count of checks that must pass changes; `renderConditions` in `packages/cli/src/template-conditions.mts` keeps or drops each section for every generated text (`forIntegrations`), removes lines that hold only a marker, and rejects unknown conditions, stray markers and nesting. `detectIntegrations` reads the choice back from the generated instructions and tg skills, so a re-run keeps it and `tg upgrade`, `tg gen` (which also takes `--integrations`) and the hooks follow it. `--no-openspec` skips the patches and rules and `--skills-only` sets up nothing but the `skills` and `openspec` parts. `tg gen` prints every skill and block. `tg hook claude UserPromptSubmit|Stop` and `cursor stop` follow lat's JSON protocol, accept the prompt as `prompt` or `user_prompt`, search lexically only (no network in a hook), flag a stale lat.md after 5 or more changed code lines, and always exit 0.

### Parts without files for an agent

Some parts have no file for some agents, such as `hooks` for Cursor or `specs` without a framework. `tg init` then says that the chosen parts write nothing, not that the project is already set up.

`planInit` in `packages/cli/src/commands/init.mts` returns `empty` when it planned no file at all, which differs from planned files that are all up to date. Roles the project already declares plan no file either and count as set up.

### Settings files of other tools

`.claude/settings.json`, `.mcp.json` and `.codex/hooks.json` belong to the user, so a file that does not parse as a JSON object is left alone with a note.

A comment or a trailing comma is enough to make one unreadable, and writing it back from an empty object would drop the user's permissions, hooks and servers. `planJson` in `packages/cli/src/commands/init.mts` plans every such edit for `tg init`, `tg upgrade`, `tg migrate` and `tg sessions enable`. The requirement is "Unreadable settings files kept" in the `tg-agent-integration` spec.

### Pickers fit the terminal

A picker of `tg init` counts the rows its options take after wrapping, so it redraws in place, and shortens a checklist to one row per option when it is taller than the terminal.

- motivated_by:: [[cli#Spec frameworks#Installers run with consent]] {note: "a person can only pick what is on the screen"}

Before, it counted one row per option. The spec framework labels wrap at 80 columns, so each key press left a copy behind, and in a short terminal OpenSpec, the first option, scrolled off the top. When one row each is still too many, the options scroll with the cursor (`painter` in `packages/cli/src/tui.mts`). A single choice is never shortened, because an installer option shows the exact command a person agrees to. See [[tests/cli-core#Picker size]].

### Write tools

`tg mcp` also serves `tg_record` and `tg_link`, the only tools not marked read-only: a dry run unless `apply` is set, one write at a time, never `decided_by`, and `proposed_by` when started with `--proposed-by`.

`tg init` adds `--proposed-by "[[agents#<name>]]"` to the MCP entry when the schema folder has the team ontology and exactly one section is typed `TeamAgent`. See [[cli#Agent writes]].

With sessions enabled, an `evidenced_by` edge to a `session:` anchor goes into the section's evidence block, and the write is refused unless the cited turn holds the quote ([[cli#Sessions]]). The read-only tools `tg_sessions_search`, `tg_sessions_show` and `tg_harvest` are listed only then.

A server started with `--role` has no write tools: see [[cli#Roles#Server for one role]].

## Updates and upgrade

`tg init` and `tg upgrade` offer a newer `tg` before they write, and `tg upgrade` brings an existing project's tg files up to the running version without touching what the project owns.

The check lives in `packages/cli/src/update.mts`. Only when a person is at a terminal does it ask the npm registry (through `Io.latestVersion`, which `main.mts` provides and tests stub) for the newest `@typedgraph/cli`, with a three-second timeout, and compare release versions. Scripts, `--yes`, `--json`, `--dry-run`, `--no-update-check`, `TG_NO_UPDATE_CHECK=1`, CI and a development build never reach the network. When a newer version exists the person picks: install it with `npm install -g` (or run it with `npx` when `npm_command=exec` shows tg was started that way) and run the same command again with the same arguments plus `--no-update-check`, whose exit code becomes the result; or continue with the running version. A failed install is a note, and the running version carries on.

`tg upgrade [<dir>] [--dry-run] [--yes] [--no-update-check]` (`packages/cli/src/commands/upgrade.mts`) judges what an earlier init set up from the files it left: agents whose instruction file holds the tg block or whose skills folder holds tg skills, the hooks and MCP entry, the spec frameworks in use and the ontology. It runs init's planner for exactly those and keeps changes to existing files, the tg skills of those agents (also skills added since) and the spec ontology, so it never adds an instruction file, a docs folder or a framework the project did not choose. It lists each file, asks before writing in a terminal (with the diff on request), writes without asking with `--yes` or outside a terminal, prints the diff with `--dry-run` and one document with `--json`.

`Types/code-types.md` belongs to the project, so it is enriched rather than replaced: a type or edge type it shares with the bundled ontology gains the `description`, `elements` and `sections` it lacks, its properties gain their descriptions (a kind shorthand such as `date: date` becomes `{kind: date, description: ...}`), and `tgs` moves to the bundled version. The yaml document API keeps comments and the project's own values; types it removed are not added back. The docs' `code-ontology.md` guide is only compared, with a note pointing at `tg gen ontology.md`.

- motivated_by:: [[cli#Spec frameworks#Installers run with consent]] {weight: primary, note: "nothing is installed without a person choosing it"}

## Code ontology

`tg init` also installs a small shared vocabulary for intent and code: the note `lat.md/code-ontology.md`, its Typed Graph Schema `Types/code-types.md` and a template note per type in `Templates/`.

So people and agents use the same names, and any host can create typed notes from it. The templates live in `packages/cli/templates/ontology/` and print with `tg gen ontology.md`, `tg gen ontology-schema.md` and `tg gen template-decision.md` (one per type). Six intent types (Decision, Requirement, Scenario, Constraint, Concept, Change) and eleven edge types (`implements`, `verifies`, `-contradicts`, `supersedes`, `motivated_by`, `constrains`, `refines`, `depends_on`, `defines`, `introduced_by`, `changed_by`) are declared as [[rdf#Typed Graph Schema]], so the schema exports to SHACL (`tg ontology export shapes.ttl`) and is read by the Obsidian plugin, VS Code's New Typed Note and `tg validate` from their default schema folder `Types/`; each type's `template` links its note in `Templates/` (Decision, Requirement, Scenario, Constraint, Concept, Change). The schema sits outside `lat.md/` because every note directly in a schema folder declares a type. An `ontology/code-types.md` from an older version is left alone with a note. With a spec framework chosen it also writes `Types/spec-types.md`, the tg-owned spec ontology of [[cli#Spec frameworks#Composed spec ontology]]. It always writes `Types/core-types.md`, the shared core (`contradicts`, `derived_from`, `cites`), tool-owned and byte-identical to the gallery's `core` ([[publishing#Ontology gallery]]), so the code ontology does not declare `contradicts` itself and its six types declare no closed `edges` list: other ontologies (requirements, the team map) build on them, and each edge type's `from` and `to` carry the rules; those that name the built-in code types `CodeSymbol` and `CodeFile` need no declaration of them ([[graph-model#Unknown type names]]). `moveToCore` in `packages/cli/src/core-ontology.mts` drops an unchanged `contradicts` from a `Types/code-types.md` written before 0.30 on `tg init` or `tg upgrade`; one the project changed is kept with a note, and the core is then left out so nothing is declared twice. All the other files are written only when absent, so a project owns them after the first run, and the note is appended to the lat.md index so `tg check` stays green; `--no-ontology` (or `--skip ontology`) skips them. A `type:` in a lat.md file's frontmatter labels the sections below its title in `tg cypher`. Each edge type declares the properties it takes (`since`, `confidence`, `strength`, `ticket`, ...).

### Schema folder required

With no schema notes, `tg cypher`, `tg ontology export` and `tg ontology` exit 2 and `tg validate` and `tg ontology check` report a `missing-ontology` error, all with one "No ontology declared" message.

- motivated_by:: [[cli#Code ontology]] {weight: primary, since: "2026-11-26", note: "an empty or misspelled schema folder used to look like a clean result"}

`missingOntology` in `packages/cli/src/schema-folder.mts` realizes the tg-cli requirement *Schema folder required*: there are no schema notes when the schema folder is missing, is not a directory or holds no `*.md` note directly inside it whose frontmatter parses as a YAML mapping (`isSchemaNote` in core, which `validateVault` uses too), and the message is then the one `tg ontology` prints (`No ontology declared: Types/ has no schema notes. Run tg init to install one of the packaged ontologies, or add schema notes to Types/.`). When the folder does hold markdown notes, `noOntologyMessage` says instead that none of them is a schema note and names up to three with the reason (no, empty, invalid or non-mapping frontmatter), so a broken note is not mistaken for a missing folder. `tg cypher` and `tg schema export` print it to stderr, write nothing to stdout even with `--json` and exit 2 before other work, like a missing docs folder. `tg validate` reports it as a finding instead, so its JSON and SARIF stay complete: [[packages/core/src/validate/validate.ts#validateVault]] adds that `missing-ontology` error itself, first, when none of the parsed notes is a schema note directly in the folder, the same test the plugin's schema reading uses, and `noOntologyMessage` in core gives the message to both and to `tg ontology`. `tg cypher` and `tg validate` take `--ignore missing-ontology` to carry on without schema notes; `tg schema export` does not, since without schema notes there is nothing to export. Until now these commands carried on with an empty ontology: a typo in `--schema-folder`, the wrong working directory or a project that never ran `tg init` passed CI silently. `tg ontology` prints the message to stderr and exits 2 unless given `--ignore missing-ontology`, so the MCP tool `tg_ontology` reports it as an error, and `tg ontology check` reports it as its first finding, the way `tg validate` does. `tg schema import` is exempt because it creates the folder, and `tg check` stays independent of `Types/` for lat.md parity.

<option id="warn-only" outcome="rejected">

A warning on stderr with the exit code unchanged was rejected: CI would still pass on a missing ontology.

</option>

### Typed docs

Docs carry typed edges too: a line `- motivated_by:: [[constraints#GDPR]] {since: 2}` after a section's leading paragraph is a named edge from that section, with sign and properties.

`parseMarkdown` keeps each docs file's typed edge lines (outside code fences) and [[packages/core/src/latmd/graph.ts#buildLatGraph]] turns each into an edge from the deepest section containing it to the resolved target — a section, an OpenSpec requirement or scenario, or a code node — replacing the plain `references` edge for that target. The line stays an ordinary wiki link, so `tg check` and lat.md see no difference.

### Ontology command

`tg ontology` lists the types and edge types declared in `Types/` with their properties and endpoints, so agents discover the vocabulary on the fly instead of guessing.

`tg ontology cypher <query>` queries the same ontology as a graph, and `tg cypher --ontology` joins that graph to the docs and code ([[schema-graph]]).

It lives in `packages/cli/src/commands/ontology.mts` and is also the MCP tool `tg_ontology`. Its sub-commands `export` and `import` exchange the ontology with RDF tools as SHACL or OWL ([[rdf#Commands]]).

`tg ontology check` builds the section graph with annotated code and reports typed edges whose name is not declared (with the closest name: same letters ignoring case and separators, else within three edits), whose source or target types the edge type's `from` or `to` exclude (untyped sections are skipped), and whose properties are undeclared or out of range. It also reports `unknown-type`: the schema notes' declaration findings, and each doc file typed with an undeclared type, once per file and type with the closest declared name ([[graph-model#Unknown type names]]); code, spec and element nodes are left to their declarations. `contains`, `references`, `id` and the test-call `test` property are ignored. It also checks the roles of `.tg/config.json` ([[cli#Roles]]). Each finding has a code (`kind` in `--json`); `--only` and `--ignore` select them by code with the flags `tg validate` uses, shared in `packages/cli/src/finding-flags.mts`, and a warning on stderr says when `--only` alone hides `missing-ontology`. Exit 1 on reported findings; `tg check` is untouched, so lat.md parity holds. The instruction block, Cursor rules, the five skills, the ontology guide, the OpenSpec patches and the OpenSpec config rules all teach this loop: `tg ontology`, typed files and typed edges with properties, then `tg check` and `tg ontology check`.

#### Schema is ontology

`tg schema` is an alias of `tg ontology`, and SHACL and OWL export and import are its sub-commands `tg ontology export` and `tg ontology import`, because in this project "ontology" and "schema" mean the same thing.

- motivated_by:: [[cli#Code ontology]] {note: "the ontology is the set of schema notes, so one command serves both names"}

Before, `tg schema` grouped only `export` and `import` while `tg ontology` listed and checked the same declarations, so a reader had to learn two names for one thing. Now `tg schema`, `tg schema check`, `tg schema export` and `tg schema import` keep working through the alias, and help names the command `ontology`. The `ontology` command declares `aliases: ['schema']` and takes `export` and `import` as sub-commands from `packages/cli/src/commands/schema.mts`.

### Schema folder

Every command that reads or writes the ontology takes `--schema-folder`, else `schemaFolder` from the committed `.tg/config.json`, else `Types/`, so a project keeps its schema notes wherever it likes and states it once.

- motivated_by:: [[cli#Code ontology]] {note: "the ontology is read by the CLI, the plugin and VS Code from one folder"}

`resolveSchemaFolder` in `packages/cli/src/config.mts` picks the folder for `ontology` and its sub-commands, `cypher`, `validate`, `sync`, `migrate`, `init` and `upgrade`; `validate`, `sync`, `ontology export` and `ontology import` read the config of their `--vault`. [[packages/core/src/schema/schema.ts#schemaFolderProblem]] rejects an absolute path, a `..` segment or the root, which is exit 2 for the flag and a config error for the key, so the CLI and the Obsidian plugin judge a value the same way. A broken `schemaFolder` falls back to `Types/` and keeps the `notes` globs. `Project` takes the folder, so `tg cypher` labels element nodes from the right schema. `tg init` and `tg upgrade` write `code-types.md`, `core-types.md` and `spec-types.md` into the folder, and `forSchema` in `packages/cli/src/commands/gen.mts` fills the `{{schema-folder}}` placeholder that the bundled instructions, skills, Cursor rules, ontology guide and spec ontology use for the folder; the templates never spell out `Types/` themselves, and `tg gen` fills the placeholder from `--schema-folder` or the config of the project root, whose frameworks and integrations it also reads, so it prints the same text from a subfolder or with `--dir`. Likewise `forTemplates` fills `{{templates-folder}}` with the folder of the type templates ([[cli#Code ontology#Templates folder]]). A folder given with the flag that differs from the project's is recorded in `.tg/config.json`, with the other keys kept, so later commands and the plugin's "Sync settings with .tg/config.json" setting ([[graph-model#Schema notes#Schema folder from tg config]]) follow it; the default folder writes no config. `tg upgrade --schema-folder` may create the config and the tool-owned notes in the new folder, never the project's own `code-types.md`. The MCP tools run the CLI and so inherit the config, and the VS Code extension reads it unless `typegraph.schemaFolder` overrides it ([[vscode#Creating notes]]); the sidecar's `OBSIGRAPH_SCHEMA_FOLDER` is a separate setting.

### Templates folder

`tg init`, `upgrade`, `migrate` and `gen` take `--templates-folder`, else `templatesFolder` from `.tg/config.json`, else `Templates/`, for the folder of the type template notes.

- motivated_by:: [[cli#Code ontology#Schema folder]] {note: "the template notes follow the same flag, config and recording rules"}

`resolveTemplatesFolder` in `packages/cli/src/config.mts` picks the folder and checks it with [[packages/core/src/schema/schema.ts#schemaFolderProblem]]; `folderClash` refuses one equal to the schema folder, where every note declares a type. `tg init` and the setup of `tg migrate` write the type templates there, and `forTemplates` names it in the code ontology schema (each type's `template` link) and guide. A folder given with the flag that differs from the project's is recorded as `templatesFolder`; `tg upgrade` refreshes the links but never creates the template notes. Obsidian and VS Code follow each type's `template` link, so they need no setting of their own.

## Migration

`tg migrate` turns a lat.md project into an ontology-aware tg project in one deterministic pass, and the `tg-migrate` skill finishes what needs judgement.

`planMigration` in `packages/cli/src/commands/migrate.mts` plans everything before writing. It applies the `tg init --migrate` setup for the detected agents, then types docs files that have no `type:` from their path (`decisions`, `adr` → Decision; `requirements` → Requirement; `tests` → Scenario; `constraints`, `policies` → Constraint; `glossary` → Concept; `changes` → Change) or, failing that, from mostly SHALL or MUST sections. For each plain link in a typed section it lists the edge types the ontology in the schema folder (`Types/` unless [[cli#Code ontology#Schema folder]] says otherwise, or the bundled code ontology) allows between the two ends; negative edges and edges with an open end need a cue word. It applies the one whose cue words appear in the link's sentence (`--infer` also applies a single candidate without a cue), writing a typed edge line at the end of the section's own text and keeping the prose link. Properties are added only when the edge type declares them: `since` from `git blame`, `strength` from MUST or should, `level` from a test's path. `@lat:` comments to Requirements and Decisions become `@tg: implements::`, to Scenarios or above test calls `@tg: verifies::` (`--keep-lat` keeps the original line). Cue words match whole words or explicit stems (`motivat*`), in the link's own sentence, where a period inside the link target does not end it. It writes by default and `--dry-run` prints the diff; files with uncommitted changes are refused without `--force`, and so is a run where `git status` cannot vouch for them; a write whose real path leads outside the project through a symlink is always refused. A second run changes nothing, with or without `--keep-lat`. Every link left plain is reported with its reason (`untyped source`, `untyped target`, `no candidate`, `no cue`, `ambiguous`), candidates and sentence, which is what the skill works through.

## Section graph

The lattice becomes a property graph that `tg cypher`, `tg edges` and the MCP server query.

[[packages/core/src/latmd/graph.ts#buildLatGraph]] turns the lattice into a graph for [[query-engine]]: `Section` nodes with `section`, `title`, `file`, `depth`, `startLine`, `endLine` and `summary`, `contains` edges parent to child and `references` edges for resolved wiki links. Given the ontology from `Types/` (`Project.schemas()`), it adds `Element` nodes for document elements with an id or a declared type, in sections and spec files ([[elements#Element nodes]]). `tg cypher` runs the built-in engine over it, and exits 2 first when there are no schema notes in `Types/` ([[cli#Code ontology#Schema folder required]]); `tg edges` lists annotation edges. `tg mcp` (`createTgMcpServer` in `packages/cli/src/commands/mcp-server.mts`) exposes `tg_locate`, `tg_section`, `tg_search`, `tg_expand`, `tg_check`, `tg_refs`, `tg_cypher`, `tg_edges` and `tg_trace`, each wrapping the CLI command, and loads the MCP SDK only on demand so other commands stay fast. Cypher results use the sidecar's `_type`-tagged contract from [[sidecar#Interfaces]]. The table `tg cypher` prints without `--json` names nodes by id and edges as `tg edges` does, and leaves the whole objects to `--json`.

## Requirement trace

`tg` reads OpenSpec requirements, and those of the other frameworks in [[cli#Spec frameworks]], and links them to code, tests and docs: `@tg: implements::`, `@tg: verifies::`, `openspec:` or `specs:` frontmatter, and `tg trace`.

[[packages/core/src/openspec/index.ts#SpecIndex]] parses `openspec/specs/<capability>/spec.md` and the ADDED and MODIFIED requirements of unarchived changes (status `pending`, REMOVED names recorded in `removedBy`). Targets are `openspec:<capability>#<requirement>[#<scenario>]`, matched case-insensitively with whitespace collapsed; a main-spec requirement wins over a pending one, and misses get a nearest-id suggestion. The `openspec:` scheme keeps these ids out of lat.md id space, so short-id resolution and `lat check` parity are untouched: lat ignores `@tg:` and unknown frontmatter keys.

A `@tg:` comment directly above a test call (`it`, `test`, `describe`, with `.each`, `.skip`, `.only` and similar) attaches to the file without a warning and puts `test: <name>` on each edge, so a test carries `@lat:` for its test-spec section and `@tg: verifies::` for the scenario it proves. A lat.md file lists what it explains as `openspec: [capability, "capability#Requirement"]` in frontmatter.

`tg check` passes the index to [[packages/core/src/latmd/check.ts#checkLattice]], which reports unresolved `openspec:` annotation targets, unresolved spec links in lattice files (plain or typed, resolved against the same index rather than as sections) and unknown frontmatter entries; hosts that pass no index (plugin, export) skip these checks. Missing traceability is never a check finding. [[packages/core/src/openspec/trace.ts#traceRequirements]] builds the matrix for `tg trace [<capability...>] [--gaps] [--strict] [--json]` (`packages/cli/src/commands/trace.mts`): a requirement is implemented when an `implements` edge reaches it or a scenario, verified when every scenario has a `verifies` edge, and documented when frontmatter names it. `--strict` exits 1 on any unimplemented or unverified requirement. In a terminal the text is colored through the shared formatter (see [[cli#Color output]]): green `✓`, red `✗` and gaps, gray retired records and locations, each title in the color of its mark, yellow pending and removed states, bold headers and totals. [[packages/core/src/latmd/graph.ts#buildLatGraph]] adds `Requirement` and `Scenario` nodes linked by `contains`, and a plain spec link in a section becomes a `references` edge to its node, so `tg cypher`, `tg edges` and the `tg_trace` MCP tool see the same links.

### HTML report

`tg trace --html <dir>` writes the same trace as a static site, for readers without a terminal: an index with coverage per capability, a gaps page, a page per capability and `trace.json`.

- changed_by:: [[roadmap#Roadmap#Phase B pull request]] {date: 2026-12-26}

`traceSite` in `packages/cli/src/trace-html.mts` renders the objects `--json` prints, so the pages and the command agree, and holds no time, so the same project and options give the same bytes. `--repo-url` and `--ref` make each location a link into the repository, and `--title` names the site. The Pages workflow publishes this repository's report at https://typedgraph.org/trace/.

It has no drift or harvest findings: drift depends on the day it runs, and harvest candidates come from one person's local sessions, which must not reach a public page.

#### Published text is never markup

Specs are written by anyone who can commit, and the report may be public. Every text is escaped, a Content-Security-Policy forbids scripts and outside requests, and links are built only from checked parts.

A path with `..` or a URL scheme stays plain text. `@` is escaped as well, in the pages and in `trace.json`, because a spec may quote an `@tg:` comment and a report inside the project would then be scanned as code that carries it.

#### The report owns its folder by a marker

`.tg-trace-html` lists the files a run wrote. A folder that is not empty and has no marker is refused, so `tg trace --html .` cannot overwrite a project, and a later run replaces or removes only the listed files.

## Change impact

`tg impact` maps named code or a git diff to the intent that depends on it: requirements, decisions, constraints, scenarios with their tests, and docs. It also lists the coverage a diff removes.

`computeImpact` in `packages/cli/src/impact.mts` takes targets (`path`, a folder meaning the annotated files and docs below it, `path#symbol`, a lat.md section or spec requirement, or a lat.md or spec file meaning its sections or requirements), `--since <ref>` or `--staged`. A diff splits into code units (the innermost declaration around each changed line, or the file) and changed intent (the innermost lat.md section and the spec requirement around each changed line). For a unit it lists what it `implements` or `verifies` with their scenarios, tests and explaining sections, the `constrains` edges reaching it or those targets, and `contradicts` edges both ways. For changed intent it lists the code implementing and verifying it. Lost coverage compares the annotations of the changed files at the base with the working tree; `nowUncovered` marks a target with no implementer or test left. `--tests` prints the verifying test files only. The JSON (`impactSchema`, `version: 1`) is also the `outputSchema` of the `tg_impact` MCP tool, whose `structuredContent` is that JSON. The walk runs on `intentGraph` in `packages/cli/src/intent.mts`, the graph `tg cypher --code annotated` queries, which `tg context` and `tg drift` reuse.


### Merge base

`--since main` diffs the merge base of `main` and `HEAD` against the working tree, untracked files included, as `git diff main...` does, so a pull request reports only its own changes.

- motivated_by:: [[cli#Change impact]] {weight: primary, since: "0.36", note: "the Phase B Action must not comment on commits merged to main after the branch point"}

### Removed docs still have dependents

A section or requirement the diff removes is listed as removed when code still points at it, found by resolving today's annotations against the docs as they were at the base.

`removedIntents` in `packages/cli/src/impact.mts` lays the base text over a second `Project`; one that nothing points at is left out, so a moved file stays quiet once its links follow. A spec file deleted whole is not found, because spec files are listed from disk. `tg review` keeps removed sections out of its touched list; its doc edges show the edges they wrote.

- motivated_by:: [[cli#Change impact]] {weight: primary, since: "0.48"}

### Staged means the index

`--staged` reads every file whose working text differs from the index as the index has it, so unstaged edits and untracked files never change what a commit is said to touch.

`stagedProject` in `packages/cli/src/impact.mts` lays the index text over a second `Project` and builds its own graph. A code file staged and then deleted from the working tree is not listed by the walk, so its annotations are still missed.

- motivated_by:: [[cli#Change impact]] {weight: primary, since: "0.48", note: "a pre-commit hook must judge the commit, not the working tree"}

### Annotations carry the edges

A unit's outgoing edges are read from its `@tg:` annotations, not from code nodes, so files in languages the symbol provider does not read, files whose scan is unreliable and removed declarations still report their intent.

- motivated_by:: [[cli#Symbols]] {weight: primary, since: "0.36", note: "the code layer makes nodes only for languages the provider reads"}

### Targets are paths, not strings

`tg impact` and `tg context` read a target path through `Project.relativePath`, so `./src/a.ts`, `src/../src/a.ts`, an absolute path and a path typed in a subfolder name the same file as `src/a.ts`.

Annotations carry project-relative paths, and comparing them with the typed text answered "no typed intent" for bound code. A plain path means the project root's before the current folder's, as it always did; `./` and `../` mean the current folder's first, as in a shell. A section id wins over a path that exists only below the current folder.

- motivated_by:: [[cli#Change impact]] {weight: primary, since: "0.48", note: "an unbound answer must never come from spelling"}

### One git helper

Every git call of Phase A goes through `packages/cli/src/git.mts` with an argument array, never a shell string, so a ref cannot inject shell syntax.

Diffs are taken with `--relative` and files read as `<commit>:./<path>`, so paths are relative to the project also when it is a subfolder of the repository, and sibling folders are left out. The stop hook counts changed lines through the same module.

- motivated_by:: [[cli#Change impact#Merge base]] {weight: secondary, since: "0.36"}

## Change context

`tg context` gives an agent the intent that binds code before it edits it: constraints, decisions and their reasons, requirements, debt, owners, scenarios and tests, ranked, cited and cut to a token budget.

`computeContext` in `packages/cli/src/context.mts` starts from files, folders, `path#symbol`, lat.md sections, spec requirements or `--since <ref>` (the changed units of [[cli#Change impact]]), and walks a fixed set of named relations on `intentGraph`: `implements` and `verifies` out of the code; `constrains` and `contradicts` into the code and the intents; `motivated_by`, `supersedes` and `contradicts` out of what the code implements; scenarios with their verifying tests; and, when the ontology declares them, `decided_by`, `owns` and `knows_about`. Items rank by kind (a `must` constraint, implemented decisions, requirements, contradictions, other constraints, further decisions, superseded decisions, owners, scenarios and tests), then trust, hop count and id, and whole items fill the budget at four characters a token. JSON (`contextSchema`, `version: 1`) is the `outputSchema` of `tg_context`. `tg hook claude PreToolUse` (installed by `tg init` and `tg upgrade` for `Edit|Write|MultiEdit`) returns a file's context with budget 600 once per file and session, keyed in `.tg/cache/hook-context.json` by the hash of the text. `npm run eval:context` measures recall of labelled items in `eval/context/targets.json` against `baseline.json`.

With sessions enabled, cached episodes that edited a target file in the last 90 days follow the intent items: at most 3 (`--episodes <n>`, `0` turns them off), newest first, each with its anchor, agent, date, quoted opening prompt and files, never tool output. They are read from the manifest through `.tg/cache/episodes.json`, rebuilt when the manifest changes. `writeTgCache` in `packages/cli/src/config.mts` writes that folder with a `.gitignore` of its own, so it stays out of git in every project. The edit hook adds at most one, only in room the intent left. Behind a role there are none, and hidden items are replaced after the walk: see [[cli#Roles#Server for one role]].

### Fixed walk over named relations

The walk follows only the relations of the code ontology with their meaning, at most two hops from the code, never a free neighbourhood, so `references` noise stays out and the answer is stable as docs grow.

- motivated_by:: [[code-ontology#Code Ontology]] {weight: primary, since: "0.36"}

### Context is data

The edit hook puts docs written by anyone straight into a prompt, so the Markdown treats them as quoted data, never as instructions.

It opens with a line saying the quoted text is documentation, not instructions, and quotes each item in a fence longer than any backtick run in it, with control characters removed.

- motivated_by:: [[cli#Change context]] {weight: primary, since: "0.36", note: "prompt injection through docs"}

### Trust from the team ontology

Each decision or constraint carries a trust label from the team ontology, and decided items sort first within a rank.

An item is `decided` with `decided_by` to a `Member`, `proposed` with only `proposed_by`, and `inferred` when reached through `{confidence: inferred}`. Labels appear only when the ontology declares those edges.

- motivated_by:: [[cli#Agent integration]] {weight: primary, since: "0.36", note: "agents propose, people decide"}

### Hook cost

The edit hook builds the same graph as `tg cypher`: about 1 s on this repository with its reference folders, under 500 ms on a 300-file project.

A persistent scan cache keyed by file size and mtime is the next step for large repositories; the hook gives up silently after 2 s meanwhile.

The episode tier costs little on top: with 200 cached sessions on this repository the hook's median over 15 runs was 1186 to 1196 ms against 1185 to 1189 ms without sessions, within the 50 ms allowed.

- motivated_by:: [[cli#Change context#Fixed walk over named relations]] {weight: secondary, since: "0.36"}

## Roles

A role in `.tg/config.json` says what one kind of agent or person that reads the graph sees, so a reviewer is not swayed by decisions already made. It focuses a reader and is not access control.

Whoever can open the files can read what a role hides, and a `@tg:` comment in source can still name it. Do not use a role to keep a secret.

```json
{
  "roles": {
    "security": {
      "purpose": "Check that a change respects every constraint",
      "select": ["MATCH (c:Constraint) RETURN c", "MATCH (:Constraint)-[:constrains]->(x) RETURN x"],
      "exclude": { "folders": ["docs/private"], "types": ["Decision"] },
      "outside": "marker",
      "budget": 4000
    }
  }
}
```

Only `purpose` is required. Without `select` a role sees everything that `exclude` leaves. `outside` says how hidden content appears: `marker` (the default) shows its type and an opaque id, `title` its type and title, `silent` nothing. Excluded content never shows a title.

[[packages/core/src/roles/role.ts#checkRole]] checks a role, [[packages/core/src/roles/visibility.ts#roleVisibility]] decides what each node of a graph looks like, and [[packages/core/src/roles/redact.ts#redactLinks]] rewrites links in visible text. `packages/cli/src/roles.mts` applies them to the intent graph for `tg role list`, `tg role show [--content [--subject <change>]]` and `tg role resolve <marker>`. The text of a requirement or scenario comes whole from [[packages/core/src/openspec/index.ts#SpecIndex#source]]. Size is estimated at four characters a token. A note outside the docs folder ([[cli#Markdown notes]]) is one node, so a role sees or hides it whole; the text of an AsciiDoc note is not shown to roles.

A query compares with an unset property as in Cypher: `d.status <> 'superseded'` leaves out every decision without a `status`. Write `coalesce(d.status, '') <> 'superseded'` to keep them. Only sections below a file's title carry its type, so `exclude.types` leaves the title and its paragraph visible; exclude the folder that holds the file to hide those too. A folder in `exclude.folders` that matches nothing is not reported.

`tg ontology check` reports a broken role (`role-invalid`), a name in a query or in `exclude.types` that neither the ontology nor the graph has (`role-unknown-name`) and a role that sees nothing (`role-empty`). An empty role is accepted while one of its queries names only types the project has nothing of yet, as in a project `tg init` just set up. See [[tests/tg-roles#TG Roles Tests]].

### Server for one role

`tg mcp --role <name>` serves one role with eight read tools: `tg_locate`, `tg_section`, `tg_refs`, `tg_search`, `tg_expand`, `tg_cypher`, `tg_context` and `tg_ontology`. It refuses a role without `select`.

`createRoleMcpServer` in `packages/cli/src/commands/mcp-server.mts` runs the same commands as the full server, with `Io.role` set to a `RoleScope` (`packages/cli/src/role-scope.mts`). `RoleLens` in `packages/cli/src/roles.mts` answers for every command what a node looks like and gives its text without hidden parts. A hidden section asked for by id gives its marker, or its type and title; other hidden matches are counted by type. Behind a `silent` role the answer is the one an unknown id gets.

Requirements and scenarios are found too: `tg_section` prints one whole, `tg_refs` and `tg_expand` take its id, and `tg_search` lists them apart from sections. `tg_context` walks the whole graph and then replaces hidden items, so an agent learns that a hidden decision binds its code; the role's budget is the default and the most, and past agent episodes are left out. `tg_ontology` has no `check` and names nothing outside the schema folder. `tg_cypher` takes `ontology: only | join` as on the full server, so a role can query the ontology it can list ([[schema-graph#Behind a role]]).

The definition of the role is read once, at the start. Docs and code are read as they are at each call. When a query of the role fails on changed docs, every tool returns an error.

### Default roles

`tg init` declares three roles, `reviewer`, `security` and `qa`, and writes a Claude Code agent for each. A project that has `roles` in its config gets none unasked.

`packages/cli/src/default-roles.mts` holds them and `planRoles` plans the files. `reviewer` sees constraints, what they constrain, and pending or draft requirements; `security` sees the same constraints and the requirements that say SHALL NOT or MUST NOT; `qa` sees requirements and scenarios. `--roles qa` adds one by name and `--roles none` leaves them out. A declared role is never changed: its agent follows the project's definition. `tg upgrade` adds and refreshes no role, so `tg role agent <name> --write` renews an agent file.

They need the types of the code ontology, so without it they are not offered.

### Default roles select and exclude nothing

The default roles choose what a reader sees with queries and hide no type, decisions included.

- motivated_by:: [[cli#Roles#Queries select, rules cap]] {weight: primary}

In `docs/research/roles-experiment.md` selecting gave a reviewer as much from far less text, while hiding decisions did not find more flaws. Rejected: a `reviewer` that excludes `Decision`, as this repository has it, because a project should choose that itself.

### Agent file for Claude Code

`tg role agent <name>` prints a Claude Code agent that reads the project through a role: `Read`, `Grep`, `Glob` and the role server's tools, without project instructions. `--write` saves it.

`packages/cli/src/role-agent.mts` writes the file, with a hash of its text in the last line; `--write` keeps a file whose hash does not match and shows the difference. The agent runs `tg` from the `PATH`, so that must be a version with roles. The hook `tg hook claude PreToolUse --role <name>` (`packages/cli/src/read-guard.mts`) keeps the file tools off docs, specs, notes, `.tg/` and the folders in the role's `exclude.folders`, and `Grep` off any folder that holds them. Other prose, such as `CLAUDE.md` or `docs/research/`, stays readable unless the role excludes its folder.

Tried with Claude Code 2.1.358 on Dec 25, 2026, in this repository. The agent had the eight tools of the server, `Read`, `Grep` and `Glob`, and no others. `Read` on `lat.md/cli.md` and `Grep` without a path were blocked with the guard's message, and `Read` on an active change's `design.md` and on source code worked. The text of `CLAUDE.md` was not in its context, while a copy of the agent without `omitClaudeMd` quoted it.

### Allowed tools are listed

A role server lists the tools it serves instead of the ones it leaves out, so a tool added later stays out until someone decides how a role limits it.

- motivated_by:: [[cli#Roles]] {weight: primary}

Rejected: choosing tools per role. Nobody has needed fewer than these eight, and a role could then name a tool that is not redacted.

### Role in the command context

The role travels to a command in `Io.role`, which only the server sets, and `run` refuses a command that does not declare `supportsRole`.

- motivated_by:: [[cli#Roles#Allowed tools are listed]]

Rejected: a filter inside `Project`, because `tg context` must walk the whole graph to say that hidden intent binds the code. Rejected: redacting the finished text, which would have to find titles by string matching. Rejected: a global `--role` option, which suggests a restriction that any caller could leave out.

### Limited graph for queries

`tg_cypher` runs on a copy of the graph with the hidden parts taken out ([[packages/core/src/roles/limit.ts#limitGraph]]), not on the whole graph with its rows filtered.

- motivated_by:: [[cli#Roles]] {weight: primary}

Rejected: filtering the rows. Counts, aggregates and conditions would still read hidden values. The copy is kept between calls and built again when the path, size or modification time of a file changed.

### Embed all, rank visible

A search behind a role embeds every section and ranks only the visible ones, because the embedding cache is rewritten to hold exactly the documents it is given.

- motivated_by:: [[cli#Search]]

Rejected: embedding only the visible sections, which would empty the shared cache for everyone else. The lexical index holds visible text only, so hidden words do not change the ranking.

### Guard fails closed

The read guard blocks a call it cannot judge, unlike the other hooks of tg, which stay silent on an error because they only add context.

- motivated_by:: [[role-constraints#Untrusted folders skip servers and hooks]]

It exits 2, which is how a Claude Code hook blocks a call. An older `tg` that does not know `--role` exits 2 as well. A path in another project, such as a git worktree, is judged by the docs of that project too, because Claude Code may start the hook in the main checkout. While `.tg/config.json` is broken every call is blocked, since that file names the notes and the roles; so is every call for a role that no project of the call declares. The guard reads the role at each call, while the server keeps it from its start. One active OpenSpec change stays readable, since a design reviewer has to open the design and no tool serves it.

### Spec ids are looked up in specs

`tg section`, `tg locate`, `tg refs` and `tg expand` look a spec id such as `openspec:auth#Login` up in the specs only. `tg locate` lists requirements found by name after sections.

- motivated_by:: [[cli#Compatibility contract]]

Before, 450 of this repository's 2154 spec ids gave a section with a similar name, mostly the test spec of the requirement (Dec 25, 2026). Rejected: requirements in `tg search` for everyone, which would change its ranking while two other changes work on it.

### Queries select, rules cap

A role sees what its Cypher queries return, less what its folder and type rules exclude. Queries say what the role is about, and the rules are the ceiling.

- motivated_by:: [[code-ontology#Code Ontology]] {weight: primary, note: "only a query can say Constraints and what they constrain"}

Folder and type lists alone cannot follow an edge. Queries alone would need the same condition in each to leave out one folder. Exclusion passes down to everything a node contains, because a child's id holds the names above it.

### A broken role is dropped whole

One unknown or invalid key makes the whole role unusable, unlike other config keys, where only the broken key is dropped. No command falls back to showing everything.

- motivated_by:: [[architecture#Shared project config]] {weight: primary, note: "checkConfig drops a broken key and carries on, which would widen a role"}

A misspelt `exlude` that was merely ignored would show more than its author meant. `checkConfig` gives the reasons in `roleErrors`, and in `rolesError` when no role can be read at all.

### Markers are derived, not stored

A hidden marker is `hidden:<role>/` and the first 8 hex digits of SHA-256 over the role's name and the node's id, so it is the same in every run and nothing has to be stored.

- motivated_by:: [[architecture#Source of truth]] {weight: primary, note: "a stored table of markers would be a second source of truth"}

Numbering the hidden nodes would shift the numbers whenever a section is added. Someone who can list all ids could work a marker out, which is acceptable because a role is no security boundary. `tg role resolve` looks for the node whose marker matches, so a renamed section no longer resolves.

### The draft is a subject, not part of the role

A role says what a reviewer knows; the subject is the OpenSpec change it judges. The subject is printed whole after the role's text, links to hidden decisions included.

- motivated_by:: [[cli#Roles#Queries select, rules cap]] {weight: primary, note: "rules that hide a decision must not hide what the draft says"}

The files of a change are not in the graph: they are drafts without stable ids. Leaving the caller to paste them would give each review a different prompt. The change's pending requirements are printed only in the subject, never twice.

## Change drift

`tg drift` reports typed relations that may no longer hold: code newer than what it implements, symbols newer than their docs, contradictions past `until`, and code on a superseded decision.

`computeDrift` in `packages/cli/src/drift.mts` reads git history and writes nothing. Findings: `stale-intent`, `stale-doc`, `reviewed-invalid`, `implements-superseded` and `until-unreadable` are warnings (exit 1 with `--strict`); `contradiction-expired` is an error. Output is text, JSON (`version: 1`, the `tg_drift` output schema) or SARIF with `partialFingerprints`, through `sarifLog` (`packages/cli/src/sarif.mts`), shared with `tg validate`. `--as-of` fixes the date deadlines are read against.

### One blame per file

Each file that holds a declaration or an intent is blamed once, with `-w` and `.git-blame-ignore-revs`; a side's age is the newest commit over its lines, and annotation comments are left out.

Cost grows with files, not with edges times history: about 2 s for this repository's 835 edges. Code is stale only when it changed after both its intent and its own `implements` line, so new code linked as it is written is not drift. A requirement's lines run from its heading to the next requirement in the file; uncommitted lines count as newest.

- motivated_by:: [[cli#Change impact#One git helper]] {weight: primary, since: "0.36"}

<option id="log-per-edge" outcome="rejected">

`git log -L` per edge re-walks history for every edge and is slow on large repositories.

</option>

### Fingerprints for review

A review is recorded as the declaration's fingerprint, not a date, so it needs no history, survives rebases and holds in shallow clones; any later edit of the declaration invalidates it.

[[packages/core/src/code/fingerprint.ts#symbolFingerprint]] is `fp:` and 12 hex digits of SHA-256 over the lines with whitespace collapsed, in plain TypeScript so every package computes the same value.

- motivated_by:: [[cli#Change drift#Shallow history degrades per edge]] {weight: primary, since: "0.36"}

### Shallow history degrades per edge

In a shallow clone an edge whose newest line comes from the cut commit is skipped and counted in one `fetch-depth: 0` hint; outside git only the checks without history run.

The text summary then says how many of the edges were checked (`0 of 4 edges`) instead of the full counts, so a skipped edge never reads as a clean one; `checked` in the JSON still counts every edge, beside `skipped`.

- motivated_by:: [[cli#Change drift]] {weight: primary, since: "0.36", note: "CI checkouts are shallow by default"}

### Warnings scoped, errors always

`--since` keeps warnings to edges whose code or intent changed after the merge base, so adoption is not buried in old edges, while expired debt is reported on every run.

- motivated_by:: [[cli#Change drift]] {weight: primary, since: "0.36"}

## Agent writes

`tg record` adds a typed section, `tg link` one typed edge line and `tg unlink` takes one away, checked like `tg check` and `tg ontology check` before anything is written, and shown as a diff first.

`tg record <Type> --title --summary [--body] [--edge]... [--file]` places the section at the end of the one file typed `<Type>` (or creates `<docs>/<plural>.md` and its docs index line) and shapes it from the type's template. `tg link <section> <edge-type> <target> [--props] [--negative]` adds the line after the section's last edge line, or after its leading paragraph, unless the section already has that edge under any spelling of its target. Without `--write` both print the diff and a SHA-256 base per file; `--write --base <hash>` refuses a file that changed since. The engine is `packages/cli/src/write.mts`; the text edits are [[packages/core/src/latmd/write.ts#edgeInsertion]] and its neighbours, which only ever insert lines.

- motivated_by:: [[architecture#Source of truth]] {weight: primary, since: "0.38", note: "markdown stays the source; tools edit it"}

### Code comments

`tg link` also takes a declaration as its source and writes the edge as a `@tg:` comment above it, and `tg unlink` removes it again, so every graph write goes through one tool.

An `implements` edge starts at code, so without this the most common edge could not be written by a tool. The comment is kept only if the annotation scanner attaches it to that declaration.

- motivated_by:: [[cli#Agent writes]] {weight: primary, since: "0.46"}

<option id="print-the-comment" outcome="rejected">

Printing the comment for a person to paste, which leaves editors such as Vaultdraw to write code themselves.

</option>

### Unlink never guesses

`tg unlink` removes one edge. When different edges match it removes none and lists them, and when only similar edges exist it lists those, so a wrong call costs a retry and not an edge.

`--props` needs only the properties that tell the edge apart, such as a ticket; an exact match wins, `'{}'` is the edge without properties and `--all` takes every match. In trial runs agents wrote just these forms unprompted, while the earlier rules (no `--props` removes every match, `--props` must be complete) previewed the loss of a wanted edge and reported an existing one as gone. An edge that is absent, with nothing like it, stays a no-op.

- motivated_by:: [[cli#Agent writes]] {weight: primary}

<option id="match-mode" outcome="rejected">

`--match one|exact|all`: in the trial runs `exact` was only added to properties already written in full, and `'{}'` says the one remaining case.

</option>

### Dashboards

`tg dashboard <file>` draws a query as a drawing, or refreshes one from the query it stores, with no editor involved. It previews first and writes with `--write --base <hash>`.

`--title` is the heading of a new dashboard; on an existing one, whose heading the user may have changed, it only prints a note that the heading stays.

The command leaves alone a file outside the project, a note and a drawing that is not a dashboard. The drawing code is a copy of Vaultdraw's, held to it by a shared fixture, because the editor must still refresh unsaved drawings itself.

- motivated_by:: [[cli#Agent writes]] {weight: secondary, since: "0.47"}

<option id="shared-package" outcome="rejected">

A package both repositories depend on. It is a third thing to publish for a few hundred lines.

</option>

### Drawings are one node

A file with `excalidraw-plugin` frontmatter is a drawing: one node whose links are checked and whose text never makes an edge, with no section or index rules.

Drawn text is not a statement, so a label that reads like an edge line must not become one. The check is made where Markdown is parsed, so vault mode agrees.

- motivated_by:: [[architecture#Source of truth]] {since: "0.46", note: "an edge lives in the source's own file, never in a drawing of it"}

### Validate the edited project

The project is checked with the edited files in place, and a finding the original did not have aborts the write; the added edges are the parse difference, so an edge inside `--summary` or `--body` is held to the same rules.

Checking the arguments separately would duplicate the parser's rules and drift from them.

- motivated_by:: [[cli#Agent writes]] {weight: primary, since: "0.38"}

<option id="validate-arguments" outcome="rejected">

Validating `--edge`, `--title` and `--summary` one by one, which misses edges written in the body.

</option>

### Append-only at fixed points

Record and link insert lines and never change one: a new section at the end of its file, a new edge line after the last one. Unlink removes only the edge it names.

Docs paths resolve inside the docs folder after symlinks and never into the schema or templates folder; a code comment goes only into a source file the code layer reads.

Each file goes through a temporary file in its folder and is renamed into place after its text is checked again, so a reader never sees half a file and a concurrent edit turns into "changed since dry run".

- motivated_by:: [[cli#Agent writes]] {weight: primary, since: "0.38"}

### Agents propose, people decide

Through MCP every write runs with `--no-decided-by`, and `tg mcp --proposed-by` must name a `TeamAgent` section; on the command line a person may write `decided_by`.

The refusal is a guard rail, not a boundary: an agent with file tools can still edit markdown. [[cli#Pull request review#Approval by handle]] is the gate that catches it.

- motivated_by:: [[cli#Agent integration]] {weight: primary, since: "0.38", note: "the team ontology lets only a Member decide"}

## Sessions

`tg sessions` reads Claude Code and Codex transcripts into a local, redacted cache, so a section can cite the turn where its intent was said. Reading is opt-in per project.

`packages/core/src/sessions/` reads both transcript formats into turns (`claude.ts`, `codex.ts`), cuts them into episodes at each prompt sent while the agent was idle (`episodes.ts`), redacts them (`redact.ts`) and parses `session:<agent>/<id>[#e<n>|#t<n>|#t<n>-t<m>]` anchors (`anchor.ts`). The CLI side is `packages/cli/src/sessions-cache.mts` (settings, discovery, the `.tg/sessions/` manifest, turns, lock and prune), `sessions-view.mts` (show, search, list and status as quoted Markdown or JSON), `session-hooks.mts` and `commands/sessions.mts` with `enable`, `index`, `list`, `show`, `search`, `status` and `prune`. `tg sessions enable` sets `sessions.enabled` in `.tg/config.json`, ignores `sessions/` in `.tg/.gitignore` and registers `SessionEnd` and `SessionStart` hooks for Claude Code and Codex; `--ontology` writes `session-types.md` (`Session`, `Episode`, `evidenced_by`, `touched`, `episode_of`) to the schema folder; `episode_of` is named apart from the spec ontology's `part_of`, so the two compose. Evidence lives in a `<!-- tg:evidence ... -->` block after the leading paragraph: core `parseEdges` reads edge lines only from such comments (with `evidence: true`), `tg check` reports a `session:` link anywhere else and an evidence line without a quote of at most 200 characters, and `evidenceNotes` reports an uncached anchor as info. `tg cypher --sessions` turns `SessionRef` placeholders into `Session` and `Episode` nodes.

### Transcripts are evidence, never a source of truth

A transcript says what was said, not what holds. A section stays the intent; a cited turn only backs it, and the cache can be deleted and rebuilt at any time.

- motivated_by:: [[architecture#Source of truth]] {weight: primary, since: "0.39"}

### Opt-in per project, local per machine

A project turns reading on in its shared config, and each machine reads only its own transcripts. Nothing from a transcript reaches git except the quote a person chose to record.

Whatever writes to `.tg/sessions/` first makes `.tg/.gitignore` ignore it (`ignoreCache` in `packages/cli/src/sessions-cache.mts`), because `--sessions-dir` fills the cache in projects that never ran `tg sessions enable`.

- motivated_by:: [[session-constraints#Transcripts hold secrets and personal data]] {weight: primary, since: "0.39"}

### Pruning is lasting

`tg sessions prune` notes the agent and id of what it removed, so neither an index nor a hook brings a session back while its agent still has the transcript.

Someone who prunes wants the conversation gone, so the manifest keeps nothing else of it. `tg sessions index --session` or `--source` names a session and so undoes the pruning; the session end hook passes `--source` itself and therefore checks the record first.

- motivated_by:: [[session-constraints#Transcripts hold secrets and personal data]] {weight: primary}

### Evidence in an HTML-comment block

Session links go in a `tg:evidence` comment, so lat.md's own validator never sees them; a probe confirmed `lat check` passes with such blocks.

`tg` reads edges only from comments that open with `<!-- tg:evidence`, so links in other comments stay ignored.

- motivated_by:: [[cli#Spec frameworks#Scheme per framework]] {weight: secondary, since: "0.39"}
- motivated_by:: [[session-constraints#lat check rejects scheme links in prose]] {weight: primary, since: "0.39"}

### The quote travels with the edge

Each evidence edge carries the words it cites and their date, so a teammate without the transcript still reads the evidence. `tg record` and `tg link` check the quote against the cached turn.

- motivated_by:: [[session-constraints#Claude Code deletes transcripts after 30 days]] {weight: primary, since: "0.39"}

### Numbers between turns

A message sent while the agent worked is numbered between the turns around it, as `#t42.01`, and starts no episode, so anchors already in the docs keep naming the same turns.

`READER_VERSION` in `sessions-cache.mts` has older caches read again. Counting the new turns like the others would have moved every later anchor to another turn without a word.

- motivated_by:: [[cli#Sessions#The quote travels with the edge]] {weight: primary, since: "0.48"}

### One shape of attachment

Claude Code keeps messages sent during its work in `attachment` records, next to account data. Only a `queued_command` that names a person as its sender is read.

One with an unknown sender, or another attachment marked as a person's, is counted in `tg sessions status`, so a change of the format shows. The result of `AskUserQuestion` becomes an `answer` turn in place, still tied to the question.

- motivated_by:: [[session-constraints#Transcripts hold secrets and personal data]] {weight: primary, since: "0.48"}
- motivated_by:: [[session-constraints#Vendor transcript formats]] {weight: secondary, since: "0.48"}

### Session nodes only on request

The graph holds `SessionRef` placeholders unless `--sessions` asks for the cache, so every other command, export and embedding sees the same graph on every machine.

- motivated_by:: [[cli#Sessions#Opt-in per project, local per machine]] {weight: primary, since: "0.39"}

### Capture at SessionEnd

The session end hook starts a detached index of that one session and returns at once; session start catches up when the cache is over a day old.

The hooks pass `--give-up 30`. Indexing is synchronous, so no timer can stop it: the readers and the redaction call a `tick` per record, which throws once the deadline has passed.

- motivated_by:: [[session-constraints#Claude Code deletes transcripts after 30 days]] {weight: primary, since: "0.39"}

## Harvest

`tg harvest` lists candidate decisions, constraints and concepts found in cached sessions that no section records yet, each with its quote, files, outcome and a suggested dry-run command.

`packages/core/src/sessions/detect.ts` runs six detectors on main-thread turns: `rejected` (a refused tool call followed by a reason), `correction` (a correction right after an edit it overlaps), `unapplied-record` (a `tg_record` dry run never applied), `revert` (a file restored, then edited another way), `phrase` (a decision phrase in a prompt, or in an assistant turn the user agreed to) and `term` (a definition). `packages/cli/src/harvest.mts` gives each candidate a stable `h-` id from its detector and turn, skips one already cited as evidence, adds `binds` from [[cli#Change context]], `similar` sections, the `outcome` of its code (`kept`, `changed` or `gone`) and a suggestion: `tg record` with an `evidenced_by` edge, or `tg link` for a possible duplicate. `tg harvest dismiss` keeps dismissals in `.tg/sessions/harvest.json`. `npm run eval:harvest` measures recall and precision on the synthetic transcripts in `eval/harvest/` and fails when a planted secret reaches the cache.

### Harvest is deterministic; the skill judges

The command only finds and ranks candidates from fixed rules, with no model. The `tg-harvest` skill reads the cited turns, drops what is not intent and proposes the rest as a dry run.

- motivated_by:: [[cli#Agent writes#Agents propose, people decide]] {weight: primary, since: "0.39"}

### Episodes rank last, prompts only

Episodes in `tg context` come after every intent item and quote only the opening prompt, so they never push out intent and tool output never reaches a prompt.

- motivated_by:: [[cli#Change context#Context is data]] {weight: primary, since: "0.39"}

## Pull request review

`tg review --since <ref>` turns a diff into the pull request summary: intent touched, binding constraints, lost coverage, tests to run, doc edges, drift, trace gaps and unapproved decisions.

`computeReview` in `packages/cli/src/review.mts` reads git and files only. Output is text, JSON (`version: 1`, with `blocking`, the `tg_review` output schema) or a Markdown comment from `reviewMarkdown` in `packages/cli/src/review-format.mts`. It exits 1 on an error (`contradiction-expired`, `decided-by-unapproved` with `--approvers`, `coverage-lost` on a requirement) or a warning with `--strict`, and 2 on bad input.

- changed_by:: [[roadmap#Roadmap#Phase B pull request]] {date: 2026-12-08}

### Compose the engines

The review calls `computeImpact`, `computeDrift` and the trace engine on one graph build, so the comment cannot disagree with what a developer sees locally. Trace gaps are listed only for requirements the diff touches.

Doc edges are the parse difference of the base and the working text of each changed markdown file, `edgeDifference` in `packages/cli/src/write.mts`, the same one `tg record` and `tg link` use, so a hand-written edge is judged like a tool-written one.

Edges [[cli#Change drift#Shallow history degrades per edge]] skips are counted above the verdict in text and below it in Markdown, so "Nothing blocks" from a shallow clone never reads as a full check.

- motivated_by:: [[cli#Agent writes#Validate the edited project]] {weight: primary, since: "0.39", note: "one edge differ for writes and review"}

<option id="shell-out" outcome="rejected">

Running `tg impact`, `tg drift` and `tg trace` as separate commands and merging their output, which builds the graph three times and parses text.

</option>

### Approval by handle

A `decided_by` the diff adds must point at a person whose handle, the first `@login` in their section's leading paragraph, is among `--approvers`; the check is an error with the list and a warning without it.

A person with no handle is `decided-by-no-handle`. Sections the diff gives a `proposed_by` and no `decided_by` are listed as proposed. The handle rule is in the `tg-team` skill.

- motivated_by:: [[cli#Agent writes#Agents propose, people decide]] {weight: primary, since: "0.39", note: "turns the guard rail into a gate"}

<option id="login-property" outcome="rejected">

A `login` edge property on people, which repeats what the team map already says in prose and needs a schema change.

</option>

### A comment that fits

The Markdown starts with `<!-- tg:review v1 -->` so a bot can find and update its own comment, and the same input gives the same bytes. Doc text is made inert: HTML is escaped and `@` is written as an entity, so a title never pings anyone.

Under `--max-bytes` (default 60,000, below GitHub's 65,536) parts are cut from the lowest rank up (trace gaps, warnings, doc edges, tests to run) and named with the local command to see them; the verdict and blocking findings stay.

- motivated_by:: [[cli#Pull request review]] {weight: primary, since: "0.39"}

## Spec frameworks

`tg` reads seven spec-driven development frameworks — OpenSpec, Spec Kit, Kiro-format specs, BMAD, GSD, OpenFlow and ADRs — and `tg init` chooses, installs and wires the ones a project uses.

[[packages/core/src/openspec/frameworks.ts#locateSpecFile]] places a file and [[packages/core/src/openspec/frameworks.ts#parseSpecFile]] hands it to a reader. The readers cover:
- Spec Kit: `specs/<feature>/spec.md`, giving `USN` stories with numbered scenarios and `FR-`/`SC-` items.
- Kiro, cc-sdd and spec-workflow-mcp: `requirements.md`, giving `Requirement N` and `N.M` criteria with their EARS pattern.
- BMAD: the PRD's `FR-1` and `Story 1.2` files with `ACn` criteria.
- GSD: `.planning/REQUIREMENTS.md`, giving `CAT-NN` items.
- OpenFlow: `docs/current/<capability>/spec.md` frontmatter scenarios (`SC-001`) and `requirements.md` id rows (`R1`, `US-001`), with `docs/changes/<change>/` pending. Its stage blocks go into OpenFlow's skills and commands when they exist as project copies.
- ADRs: numbered MADR, Nygard and log4brains records, with status, date and `Supersedes`/`Amends` relations.

[[packages/core/src/openspec/index.ts#SpecIndex]] keys them by scheme (`speckit:`, `kiro:`, `bmad:`, `gsd:`, `openflow:`, `adr:`), resolves aliases and returns the requirements a frontmatter entry names through `entries()`. `packages/cli/src/specs.mts` holds the CLI side:
- Detection by the folders each tool creates.
- File discovery, including `.adr-dir`.
- Install options.
- Ontology fragments.
- `forSpecs` and `forStage`, which fill templates from `packages/cli/templates/specs/`.

`tg trace` groups rows as `speckit:<feature>` or `adr`, counts decisions as verified, and never reports retired records as gaps.

In `tg init`, the `specs` part runs these steps:
1. `chooseSpecs` takes `--spec` or shows a checklist. Detected frameworks are ticked; otherwise `recommendSpec` ticks OpenSpec when there are ten or more source files, else Spec Kit.
2. `installSpecs` offers each missing framework's own installer through `Io.exec`: the tool on PATH, a one-off `npx`/`uvx` run, or a global install. Scripts need `--install-spec`, and dry runs only print. Its notes are printed even when no file changes, and `tg init` says "already set up" only when every chosen framework is present.
3. `planSpecPatches` appends stage blocks to the frameworks' skills and commands in every selected agent's folders.
4. `planSpecScaffolds` writes `.kiro/steering/tg.md` and a first ADR with a template.

The skills and the instruction block are filled for the chosen frameworks.

### Scheme per framework

Each framework keeps its own id scheme and its own stable ids (`FR-001`, `Requirement 1#1.2`, `adr:0003`), and titles resolve as aliases.

The scheme prefix keeps every new id out of lat.md id space, as `openspec:` did, so `lat check` parity holds. A target without a scheme is still OpenSpec, so existing annotations and frontmatter keep resolving.

- motivated_by:: [[cli#Requirement trace]] {weight: primary, since: "0.22", note: "the openspec: scheme already kept spec ids out of lat.md id space"}
- motivated_by:: [[cli#Compatibility contract]] {weight: secondary}

### Base label plus framework label

Spec nodes keep `Requirement`, `Scenario` or `Decision` and add their framework's label (`UserStory`, `AcceptanceCriterion`, `ADR`), so the code ontology's `implements` and `verifies` endpoints accept them unchanged.

The alternative, framework labels alone, would need every project's own `Types/code-types.md` widened, and tg never rewrites that file after the first run.

- motivated_by:: [[cli#Code ontology]] {weight: primary, since: "0.22"}

### Composed spec ontology

`Types/spec-types.md` is generated from per-framework fragments and is tool-owned. A type or edge shared by two frameworks (`Feature`, `part_of`) is declared once, with the union of its endpoints.

Schema notes in one folder must not declare a name twice, so one note per framework would clash as soon as two were chosen. Because tg rewrites the note on every run, a framework added later brings its types with it.

- motivated_by:: [[cli#Code ontology]] {since: "0.22", note: "code-types.md stays project-owned; spec-types.md is rewritten"}

### Installers run with consent

`tg init` runs a framework's own installer only after a person picks it in the wizard, or when a script passes `--install-spec`. Every option shows its exact command, and a dry run runs nothing.

Installers run before planning, so the skills they write are patched in the same run. Their output goes to stderr, so `--json` stays a single document.

- motivated_by:: [[cli#Agent integration]] {weight: primary, since: "0.22", note: "init never changes more than it was asked to"}

## AsciiDoc notes

`.adoc` files matched by the `notes` entries of the committed `.tg/config.json` are read as notes, like [[cli#Markdown notes]]: checked by `tg check`, found by locate, section and search, and queryable with `tg cypher`; they are never scanned as code.

`readConfig` in `packages/cli/src/config.mts` reads `{ "notes": ["book/**/*.adoc"] }` and checks it with the shared parser ([[architecture#Shared project config]]); a broken file is an error. `checkNotes` in `packages/cli/src/notes.mts` reports broken includes and cross references, ambiguous links, source links to a missing file or symbol and unreadable property blocks as errors, and edge syntax that would render, property conflicts and `.adoc` files in the docs folder as warnings that always print. `tg init` proposes the globs when it finds `.adoc` files and writes a `.tg/.gitignore` that ignores only the vector cache, so the config can be committed. See [[asciidoc#Hosts route by extension]].

## Markdown notes

The `notes` entries of `.tg/config.json` name folders or globs of Markdown and AsciiDoc files outside the docs folder that the CLI reads as notes, one typed node each with its properties.

Before 0.41 only `.adoc` files were read, so a Markdown entry gave an empty graph and a passing check. `Project.noteFiles` in `packages/cli/src/project.mts` matches the entries (a folder, a glob, or `!` to take files out; the last match wins) and leaves out the docs, schema and templates folders. [[packages/core/src/latmd/graph.ts#buildLatGraph]] adds the nodes, resolves links between notes as a vault does through [[packages/core/src/graph/resolve.ts#pathResolver]], then tries docs sections; a link to a section of a note ends at the note. [[packages/core/src/latmd/index.ts#LatIndex#setNotes]] makes their sections findable and gives a name used in the docs folder to the docs folder, so `tg check` and `lat check` still agree on it. `checkNotes` reports a link to nothing as a warning, because a note may be planned before it is written, and warns when the entries match no file. Specs are in [[tests/markdown-notes]].

- motivated_by:: [[architecture#Source of truth]] {since: "0.41"}
- motivated_by:: [[cli#Compatibility contract]] {since: "0.41", note: "docs names win over notes"}

## Vault integration

A `lat.md/` folder inside a vault is read in place through the lat resolver, so nested-heading and short-id links work in Obsidian without rewriting files; `tg export` and `tg import` cover interchange.

In the plugin, [[packages/plugin/src/vault-index.ts#VaultIndex]] feeds every note under a `lat.md/` folder (vault root or nested) into a [[packages/core/src/latmd/index.ts#LatIndex]]. A capture-phase click handler in `main.ts` sends `a.internal-link` clicks through [[packages/plugin/src/lat-links.ts#latLinkTarget]]: a section id opens its file at the section line (Obsidian itself cannot resolve `#Heading#Sub`), a source target shows a notice, an ambiguous one lists candidates, and plain note links are left to Obsidian. [[packages/plugin/src/lat-links.ts#latDiagnostics]] adds broken links and leading-paragraph violations to the diagnostics list; directory-index and source checks stay in the CLI. File-level backlinks already work because Obsidian resolves the file part of the link, and hover previews are not customized. The lattice index reads the notes only, not the schema graph a query may join to them ([[schema-graph#Hosts]]).

`tg export <out> [--vault dir] [--folder sub] [--force]` (`packages/cli/src/commands/export.mts`) projects notes with [[packages/core/src/latmd/export.ts#exportLattice]]: typed edge lines become `type: [[link]]` (negative ones say "(negative)"), property blocks are dropped, `{{edge: ...}}` embeds become their value, notes without a level-1 heading get one from the file name, ambiguous links get a full path, links to notes outside the export become plain text, and missing directory index files are generated or completed. The result is written under `<out>/lat.md/`, verified with the normal `check`, and a loss report counts every flattened or dropped construct, `.adoc` notes included, which are left out. It is lossy on purpose, because lat.md has no equivalent for typed edges, and refuses a non-empty target without `--force` or one inside the exported notes. Findings the export cannot fix, such as a leading paragraph over 250 characters, are listed and make the exit code 1.

`tg export <out> --format okf` writes an Open Knowledge Format bundle instead, keeping typed edges as prose, and `tg okf check [<dir>]` validates any folder against OKF conformance; both are described in [[okf]].

`tg import <path> [--mount] [--into name]` copies a `lat.md/` folder (or the one inside a project directory) into the current vault or project, or symlinks it with `--mount`. The default destination is the docs folder in use, else `lat.md/`, so a project on `tg.md/` never gets a `lat.md/` that hides its own docs. After an import outside that folder the output says that `tg check` does not read it, instead of suggesting the check. It refuses a non-empty destination, lets a mount take the place of an empty one, and never modifies the source. The source must be a docs folder by the rules of root discovery (`isDocsFolder` in `packages/cli/src/root.mts`), since any other folder, such as a project without docs, would be copied with its `.git/`, `.env` and `node_modules/`.

## Inverse edges

`tg sync` keeps both ends of inverse and symmetric edges written in a vault ([[graph-model#Inverse edges]]). It is a dry run unless `--write` is given. `tg inverses`, its former name, is an alias.

`tg sync [--vault dir] [--schema-folder dir] [--write] [--placement heading|end|frontmatter] [--heading Relations] [--property-winner declared|last-edited] [--deletion-winner keep|declared|last-edited] [--[no-]frontmatter-edges] [--json]` (`packages/cli/src/commands/sync.mts`, `aliases: ['inverses']`) reads the vault like `tg validate` and plans with [[packages/core/src/schema/maintain.ts#planInverseSync]]. It lists each `add`, `update`, `remove` and `skip` with the edge that causes it. With `--write` it applies the edits. `last-edited` compares the notes' file modification times. Frontmatter placement also reads frontmatter links as edges, so links it wrote count on the next run; otherwise `--[no-]frontmatter-edges` and the config decide. An end with properties goes into frontmatter as a mapping ([[edge-syntax#Frontmatter edges#Edge properties in frontmatter]]), and a frontmatter end that loses a mismatch is rewritten in place. Placement, heading and both sources of truth also default to the config ([[cli#Sync options from the config]]). A dry run that finds work exits 1, so the command can gate CI; otherwise it exits 0, and 2 for a bad flag or vault.

## Parser options from the config

`tg validate` and `tg sync` read how notes are parsed from the `parser` object of the vault's `.tg/config.json` unless an option says otherwise, so a project sets it once for the CLI and the editors.

- motivated_by:: [[architecture#Shared project config]] {note: "one file tells the CLI and the editors how to parse notes"}

`--[no-]frontmatter-edges` is an optional-bool option ([[cli#Typed options]]), `FRONTMATTER_EDGES_FLAG` in `packages/cli/src/config.mts`: given either way it wins, and not given `resolveFrontmatterEdges` there takes `parser.frontmatterEdges` from the config, else off. A broken value is a config error and reads as off; `reportConfigError` there prints the config's errors on stderr for `tg sync`, which goes on with the defaults.

The requirement is "Parser options from the project config" in the `tg-cli` spec. See [[tests/tg-validate#Frontmatter edges from the config]] and [[tests/inverse-edges#tg inverses options from the config]].

## Sync options from the config

`tg sync` reads how it keeps notes consistent from the `sync` object of the vault's `.tg/config.json` unless an option says otherwise; `parser` is only for how notes are read.

- motivated_by:: [[architecture#Shared project config]] {note: "one file tells the CLI and the editors how to complete and repair notes"}

The split keeps options that rewrite notes apart from options that only change what the graph holds. `tg sync` takes `--placement`, `--heading`, `--property-winner` and `--deletion-winner` like `--[no-]frontmatter-edges` ([[cli#Parser options from the config]]): the flags have no default of their own, and `resolveInverseOptions` in `packages/cli/src/config.mts` fills each one not given from `sync.inverseEdges`, else `heading`, `Relations`, `declared` and `keep`. The choices come from `INVERSE_EDGE_CHOICES` in core, which also checks the config, so the flags and the file accept the same values. Writing on save is an editor setting, not in the config. The requirement is "Sync options from the project config" in the `tg-cli` spec. See [[tests/inverse-edges#tg inverses options from the config]].

## Vault validation

`tg validate` checks a whole vault against its schema notes outside Obsidian, with the findings the plugin's diagnostics list shows, stable codes and text, JSON or SARIF output for CI.

[[packages/core/src/validate/validate.ts#validateVault]] builds the graph from parsed notes and collects edge syntax, TGS declaration, schema validation, style and embed diagnostics through [[packages/core/src/validate/validate.ts#vaultDiagnostics]], the same function [[packages/plugin/src/vault-index.ts#VaultIndex]] calls, so the two cannot disagree; lat.md link findings stay plugin-only and in `tg check`. Both validate the vault graph, never a view joined with the schema graph. Every `Diagnostic` carries a `code` set where it is created: the TGS diagnostic names, `edge-syntax`, `style`, `embed`, `frontmatter-yaml` for Markdown frontmatter or an AsciiDoc leading block that is not a valid YAML mapping ([[graph-model#Node types]]), plus `annotation` and `lat-link` outside this command. [[packages/core/src/validate/validate.ts#severityOf]] makes `invalid-declaration`, `unsupported-version`, `duplicate-declaration` and `inverse-conflict` errors and everything else warnings, since validation is advisory; [[packages/core/src/validate/validate.ts#toFindings]] converts lines to 1-based (null for note-level findings) and sorts by path, line and code.

`tg validate [--vault dir] [--schema-folder Types] [--only code[,...]] [--ignore code[,...]] [--schema-only] [--[no-]frontmatter-edges] [--strict] [--format text|json|sarif]` (`packages/cli/src/commands/validate.mts`) reads notes with `@typedgraph/node-vault`, skipping dot folders, and never writes. Exit 0 without errors, 1 with an error (or any warning under `--strict`), 2 for a missing vault or unknown format. With no schema notes `validateVault` reports a `missing-ontology` error on the folder first ([[cli#Code ontology#Schema folder required]]), also under `--schema-only`, and `--only` and `--ignore` filter it like any finding, so `--ignore missing-ontology` validates a vault without schemas. A broken `.tg/config.json` is an `invalid-config` error before it: `schemaFolder` or `parser.frontmatterEdges` may not be what the file asks for, so a clean result would say nothing. A code outside `VALIDATE_DIAGNOSTICS` is a usage error (`codeFilter` in `finding-flags.mts`, shared with `tg ontology check`). `--schema-only` checks only the schema notes' declarations, cheap enough for a pre-commit hook. `--frontmatter-edges` reads links in frontmatter properties as edges, as the plugin's setting does (see [[edge-syntax#Frontmatter edges]]); without it the config decides ([[cli#Parser options from the config]]). `--json` prints `ok`, `notes`, `counts` and `findings`; `--format sarif` writes SARIF 2.1.0 by hand with one rule per code in use and locations relative to the working directory, for GitHub code scanning.
