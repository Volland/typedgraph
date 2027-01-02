---
type: Scenario
openspec: ["tg-cli#Schema folder", "tg-cli#Templates folder", "tg-cli#Shell completion", "tg-cli#Color override", "tg-cli#Interactive mode"]
lat:
  require-code-mention: true
---
# CLI Core Tests

Test specifications for the `tg` entry point, root discovery, output contract and packaging described in [[cli#Packaging]].

## Project root discovery

How `tg` decides which directory is the project.

### Run from a subdirectory

Running from `src/auth/` of a project whose root holds `lat.md/` finds that root by walking upward, so hooks work from any directory.

### Explicit directory

`--dir` wins over the working directory, so a command can target another project without changing directory.

### Folder of a command without a project

`validate`, `sync`, `export`, `ontology export` and `import`, and `okf check` read the folder of `--dir`; `--vault` or a folder argument wins, and every typed path stays relative to the current directory.

### No project found

With no `lat.md/` or `.tg/` above the working directory a command exits 2 and suggests `tg init`.

### tg.md project

A project whose root holds `tg.md/` and no `lat.md/` is found from a subdirectory and checks clean.

### Repository named lat.md

A `lat.md/` folder that is its own git clone does not make its parent a project, so a run beside it finds no project.

## Output and exit codes

The contract hooks and CI rely on.

### Findings

A command that reports findings exits 1, distinct from exit 2 for usage and internal errors.

### JSON output

`--json` makes stdout a single JSON document and nothing else.

### No match

Under `--json`, `section`, `refs`, `locate`, `expand`, `search` and `edges` print exactly one JSON document when nothing matches or a ref fails, and still exit 1.

These commands minify by default, so each document is one line; under `--json=pretty` each prints the same document indented.

### JSON formats

`--json`, `--json=pretty` and `--json=true` indent the document, `--json=minify` and `--json=compact` print it on one line, `--json=off` turns JSON off, and `--json=yaml` exits 2.

Every `tg sessions` command, `tg harvest` and `tg harvest dismiss` follow the format too: `--json=minify` prints one line, `--json` the same document indented.

### JSON formats in --format

`--format json:pretty`, `json:minify` and `json:compact` print JSON in that format, alone, beside `--json` or beside the same `--json=<format>`.

A different `--json=<format>` beside them exits 2; `--format json` follows `--json=<format>`, `--format json:yaml` exits 2, and help names `json:<format>` without listing each.

### No JSON output

A command that prints no JSON (`import`, `gen`, `completion bash`) exits 2 under `--json`, `--json=minify` or `--json=false`, before or after its name, with a message that names it; the commands that take `--json` are exactly those that print JSON.

### Conflicting output options

`--json` beside `--format md`, `text`, `markdown` or `sarif` exits 2 in `context`, `harvest`, `drift`, `review` and `validate` before any work, while `--json --format json` prints JSON and `--json=false --format text` prints text.

### Minified by default

A command that declares `json: jsonFlag('minify')` reads `--json` alone, and no `--json`, as `minify`, still indents under `--json=pretty`, and lists `--json` among its own options.

### Reader that stops early

An EPIPE on stdout or stderr, as `tg trace | head` causes, is ignored, while any other write error is still thrown.

## Interactive mode

How `--[no-]interactive` ([[cli#Interactive mode]]) overrides the host's guess whether a person is at the terminal, shown on the checklists of `tg init`.

### Interactive forced off

`--no-interactive` shows no checklist at a terminal and writes the defaults.

### Interactive forced on

`--interactive` shows the checklists where the host guessed no person is at the terminal but can prompt.

### Last interactive option wins

With both options the one written last decides, whatever the host guessed.

### Interactive detected

With neither option the host's guess decides.

## Help

`tg --help`, `tg <command> --help` and `tg help <command>` describe the commands and their options, as [[cli#Help]] says.

### Command options

`tg <command> --help` and `tg help <command>` print the usage, the summary, the command's described options, then the global options, in one aligned column.

Aliases share a line, and a string or choice option shows its raw placeholder, else `<placeholder>`, else `choice|choice` without brackets, else its default without brackets, else `<value>`.

### Unknown command

`tg <unknown>` prints `tg: unknown command "<unknown>"; run tg --help` on stderr and exits 2.

### Unexpected argument

Arguments beyond the declared ones are named on stderr with the command's usage and exit 2, for a plain command, a sub-command, words after `--`, and every command that used to drop them.

### Missing argument

A required argument left out or given as a blank word is named on stderr with its description and the usage, and exits 2, before the command reads anything.

### Similar commands

An unknown command is followed by the most similar commands, by prefix or by git's weighted edit distance, each indented on its own line by its path; nothing is listed when none is similar.

### Unknown command help

`tg help <unknown>` and `tg <unknown> --help` name the unknown command on stderr and exit 2.

### Main help layout

`helpText` prints the global options and then every command with its summary; options and commands share one column, padded to the longest label (at least eight characters).

### Command groups

The main help lists commands without a `group` under `Commands:`, then a section per group, headed by its summary, in `ALL_GROUPS` order, commands by name; a command's help keeps ungrouped sub-commands under `Subcommands:` in declared order.

### Unlisted command group

A group missing from `ALL_GROUPS` is headed by its name and listed right after `Commands:`, such groups sorted by name, before the listed groups.

### Wrapped command summaries

A command summary that would run past 80 columns in the main help wraps at word boundaries, continued under the summary column, like an option description.

### Wrapped summary line

The summary below the usage lines of `tg help <command>` wraps at `LINE_WIDTH` at word boundaries, each line starting in the first column.

### Command description

A command's description prints as a wrapped paragraph between its summary and the first section, a main command's wins over its parent's, and command lists leave it out.

### Command help layout

`commandHelpText` aligns the command's options and the global options in one column, and leaves out the `Options:` section for a command without options.

### Option labels

Aliases share a label with short names first; a string, int or choice option shows its `placeholderRaw` bare, else `<placeholder>`, else `choice|choice` bare, else its default bare, else `<value>`, plus `[,...]` with a separator; a bool shows none.

An option without a description is printed as its label alone.

### Optional bool labels

An optional-bool option reads `--[no-]name` in the option table and `[--[no-]name]` in usage, with a single-letter alias still `-x`.

### Choice-bool labels

A choice-bool option reads `--name[=a|b]`, or `--name[=<placeholder>]` with a placeholder, in the option table, and the same in brackets in usage.

### Overridden global options

A global option that the command declares itself is listed only among the command's options.

### Wrapped descriptions

`optionLines` wraps descriptions at `LINE_WIDTH` under the description column, and a label wider than `MAX_LABEL_WIDTH` stands alone with its description on the next line.

### Argument labels

A required argument reads `<name>`, an optional one `[<name>]`, with the placeholder in place of the name; a raw placeholder or bare choices read `a|b` when required, else `[a|b]`; `...` after a variadic one and its default in the description.

### Sub-commands in help

A command's help lists its sub-commands under `Subcommands:` by their path after `tg` (`schema export now`), then its arguments, then its options, in the one column; a sub-command's header names its whole path.

### Sub-command help lookup

`tg help <command> <sub-command>` and `tg <command> <sub-command> --help` show the sub-command; `tg help` refuses an unknown sub-command, `--help` treats it as an argument.

### Topic text

`tg help <topic>` and `tg help <alias>` print `Topic: <name>` and the help topic's text and exit 0; a word after the topic is an unknown command.

### Topics in the overview

`tg help` lists the topics under `Additional help topics:` after the commands and the line about their options, and ends with the line that points to `tg help <topic>`.

### Topics in the help of help

`tg help help` lists the topics under `Additional help topics:`, not as sub-commands, and gives them no usage lines.

### Aliases

A command's aliases are listed by their full path (`tg ontology c`) on an `Aliases:` line right after the usage, joined with `, `; a command without aliases has no such line.

### Aliases wrap

Aliases wider than 80 columns wrap between aliases, the `,` ending each line but the last, continuing under the first alias; an alias too wide for a line stands alone.

### Exit codes

A command's declared `exitCodes` are listed last, under `Exit codes:`, in ascending order and in the one column; a main command's codes are its parent's, and a command without any has no such section.

### See also

A command's `seeAlso` entries are listed last, under `See also:`, in the order given and the one column: a command as `tg <path>`, a topic as `tg help <topic>`, each with its summary.

A main command's entries are its parent's, and a command without any has no such section.

### See also in topics

A help topic's `seeAlso` entries follow its text under `See also:`, and a topic without any ends with its text.

### See also targets

`resolveHelpLink` finds commands and sub-commands, and help topics, by name or alias, and every `seeAlso` entry of a registered command names one.

### See also inverses

Every `export` command beside an `import` command (`tg export`, `tg ontology export`) lists its `import` in `See also:`, and the `import` lists it back.

### See also diagnostics

Every command whose finding codes `tg help diagnostics` lists links to that topic, and nothing links to or from `tg help topics`.

### Declared exit codes

Every registered command and sub-command that has a `run` declares `exitCodes` with at least `EXIT_OK` and `EXIT_ERROR`.

### Deprecated options

An option with `deprecated: true` is listed under `Deprecated options:` after the command's options, a global one under `Deprecated global options:` after the global options, and usage lines leave it out.

All sections share one column, and the main help lists deprecated global options under `Deprecated options:`.

### Option groups

An option with a `group` is listed under a section named after it, after the ungrouped `Options:` and before `Deprecated options:`, groups sorted by name; a deprecated option and the global options of a command's help ignore their group.

### Wrapped usage lines

`usageText` wraps a usage line wider than `LINE_WIDTH` between its arguments and options, continuation lines under the first one after the path; a token too wide for any line overflows it unsplit.

### Generated usage

`usageLines` writes the path, the argument labels and every option, bracketed unless required with aliases joined by `|`, one line for a command without sub-commands, else one per sub-command, the main command first under the parent's path.

## Help topics

The topics `tg help <topic>` prints, beyond the help of single commands, as [[cli#Help#Help topics]] describes.

### Topics topic

`tg help topics` lists every topic, sorted, with its summary and the line that points to `tg help <topic>`, the names in `cliTopic`.

### Commands topic

`tg help commands` lists every command and sub-command once by its path, sorted, with its summary, and no alias or help topic.

### Aliases topic

`tg help aliases` and `tg help alias` list each command alias by its path with what it stands for, and each help topic alias with its topic.

### Diagnostics topic

`tg help diagnostics` and `tg help diagnostic` list every finding code of each reporting command with what it means, in a section per command.

### Config file topic

`tg help config-file`, `tg help .tg/config.json` and `tg help config.json` describe the config file and list each of its keys with what it means.

### Embeddings topic

`tg help embeddings` and `tg help environment` name each environment variable that sets up embeddings for `tg search`, and `--lexical`, which leaves them out.

## Option parsing

`parseArgs` and `run()` read options from the declarations of the command that runs, as [[cli#Typed options]] describes; a rejected option stops the run with exit 2.

### Value forms

`--name value` and `--name=value` give the same value, a single-letter `-x` works like a long name, and every word after `--` is an argument.

### Bool values

A bool option given alone is true and leaves the next word an argument; `--name=true`, `on`, `yes` and `1` set it, `--name=false`, `off`, `no` and `0` leave it unset (dropping an earlier `--name`), anything else is rejected.

### Optional bool values

An optional-bool option is true for `--name`, false for `--no-name`, and the value or its opposite for `--name=` and `--no-name=` with `true`, `false`, `on`, `off`, `yes`, `no`, `1` or `0`.

It counts as given either way and has no value when not given; `--no-` works only for optional-bool options.

### Choice-bool values

A choice-bool option is its `defaultChoice` given alone, without taking the next word, a choice after `=`, its default choice for a true bool word that is no choice, and unset for a false one.

Not given it has no value, typed as possibly `undefined`, unless it declares a `default`.

### Unknown and incomplete options

An undeclared option is `unknown option --name`, and a string option without a value is `option --name needs a value`; both exit 2 before the command runs.

### Integer values

An `int` option arrives as a number; a value that is not an integer is `invalid value "value" for --name; expected an integer`.

### Choices

A `choice` option rejects any other value as `invalid value "value" for --name; expected one of a, b`, listing only the visible choices, and accepts its `hiddenChoices`.

### Choice declarations

A `choice` or `choice-bool` option must declare non-empty `choices`, and no other kind may declare `choices` or `hiddenChoices`; parsing against such a table throws, naming the option.

A `choice-bool` also needs a `defaultChoice` among its choices and takes no `separator`, and no other kind may declare a `defaultChoice`.

### Separated values

An option with a `separator` arrives as an array of trimmed parts, each checked against the choices.

### Default values

An option not given reads as its `default`, parsed like a given value (a number, a split list, a bool), and a bool without one as false, while `has` stays false; a bool given as false overrides a default, and an invalid default throws.

### Custom error messages

An option's `errorMessage` replaces the default message for a rejected value, and `run()` prints each message on its own line and exits 2.

### Commands declared with command()

`command()` fills in empty `args` and `flags`, so help and dispatch work for a command that declares neither.

## Sub-command dispatch

`run()` in `cli.mts` picks the sub-command from the declared `subCommands`, as described in [[cli#Sub-command dispatch]].

### Option value that repeats a command name

`--dir probe probe` runs `probe` in the folder `probe`, and a global alias is found after a `--dir` value spelled like it.

### Unique names and aliases

Among the registered top-level commands, and among the sub-commands of each command, no name or alias is claimed twice; the check flags an alias that repeats a name, another alias or its own name.

No global alias repeats a top-level name, alias or another global alias either, and no help topic name or alias repeats a top-level word, since commands hide topics.

The checks are `nameClashes`, `globalAliasClashes` and `topicClashes` in `packages/cli/test/support/name-clashes.ts`. `name-clashes.test.ts` makes sure they catch every pair of claims on one word, for two commands and for one: a name, an alias, or a global alias declared on a command, its main command or a sub-command at any depth; at the sub-command level a key and an alias; and a topic name or alias against each top-level kind. It also checks that words repeated across levels are not flagged.

### Command aliases

A command and a sub-command run and show help by their aliases, help and usage errors naming them by their names.

### Global aliases

A sub-command and a main command run and show help by a global alias, listed as `tg <alias>` in their help.

A top-level command or alias of the same name wins, `tg --help` leaves global aliases out, and an unknown command is matched against them.

### Runs the selected sub-command

The words after a command select nested sub-commands while they match; the deepest one runs with its own options and the arguments after its name, even when an option comes before the name.

### Options of another sub-command

An option only a sibling sub-command declares is an unknown option (exit 2), since only the selected sub-command's options are parsed.

### No sub-command selected

When the words name no sub-command, the main command of the nearest command on the path that has one gets them; when there is none, the usage lines are printed and the exit code is 2.

### Main command

`subCommands['']` runs when no sub-command is named, also for an empty word; help lists it first under the parent's path, with its options as the parent's, and `command()` refuses `run` beside `subCommands`.

## Shell completion

`tg completion` and the scripts it prints, as described in [[cli#Shell completion]].

### Completion model

Each command path offers its sub-commands and the options `run()` would parse there, an optional-bool also as `--no-name`, never a deprecated option or hidden choice; value options of the whole sub-command tree are known.

### Aliases and main commands

Commands and sub-commands are offered by their names and aliases, a path through an alias completes like the named one, and a command with a main command takes its arguments and options.

### Argument values

Arguments complete from their declaration: files, folders, section ids, or the command names for `tg help`; the last argument repeats when it is variadic.

### Short section ids

Each section is listed by the bare file name without the title heading when that names it, and by a longer id when two files share a name.

### A script per shell

`tg completion bash|zsh|fish|powershell` prints its script with the tg version outside a project; another shell is a usage error.

### Sections command

`tg completion sections` prints the section ids of the project, one per line.

### Bash script

In bash the script completes commands, sub-commands after options and their values, options (`--no-name` too), choice values after `--name `, `--name=` and a separator, escaped section ids, folders and files, and nothing for free text.

### Zsh script

In zsh the script offers commands, sub-commands after optional bools, options with descriptions (`--no-name` for an optional bool), choice values after `--name ` and `--name=`, section ids and folders.

### Fish script

In fish the script completes commands, sub-commands after optional bools, options and the `--no-name` of an optional bool, `--name=value` as a whole word, separated values, section ids and folders.

### PowerShell script

In PowerShell the script completes commands, sub-commands after optional bools, options with the `--no-name` of an optional bool, and `--name=value`; the test runs only where `pwsh` is installed.

### JSON and format options

Every shell offers `--json` on the commands that print JSON and not on the others or before a command, and still completes the command after `--json`.

A `--json` typed out in full completes to `--json=`, and after it each shell offers `pretty`, `compact` and `minify`.

`--format` offers each command's visible choices (`text|json|sarif`, `md|json`, `text|markdown|json`), never the hidden `json:<format>` values. A `--format` that picks a file format (`lat|okf`, `shacl|owl`) offers no `json`.

### Section ids of the project --dir names

With `--dir folder` or `--dir=folder` before the cursor each script asks for the sections of that folder, the last one winning, also when it is quoted or starts with `~`; not behind `--` or as another option's value.

### PowerShell names that differ in case

The PowerShell script loads when two names differ only in case, such as `edgeTypes` and its alias `edgetypes`, and offers both, because its tables compare keys exactly.

A hash literal in PowerShell refuses such keys with a parse error, so the script used to load nothing and every completion came back empty.

## Picker size

How the checklists of `tg init` fit the terminal, described in [[cli#Agent integration#Pickers fit the terminal]].

### Wrapped options redraw in place

After moving through options that wrap over several rows, the title and each option are on the screen once, in full.

### Every option shows in a short terminal

In 80 columns and 12 rows each of seven long options takes one shortened row, so the first one does not scroll off the top.

### Options scroll with the cursor

In a terminal with fewer rows than options, the title and the option under the cursor stay on the screen at every position.

## Color opt-out

How `--no-color` and `NO_COLOR` reach output that commands do not print themselves, described in [[cli#Color output]].

### Picker without color

The terminal checklist and single choice draw their title, hint line and markers with no SGR sequence when color is off and with them when it is on, and still move the cursor to redraw.

### Pickers get the color setting

`run` hands the pickers of `tg init` the same color setting as the command: off under `--no-color`, on without it.

### Picker frame in the color preview

`scripts/color-preview/picker.mjs` draws the checklist into a fake terminal and prints one colored frame with the cursor on the second agent, so the color preview page can be built.

### No-color flag

`--no-color` turns color off, whatever the environment holds.

### NO_COLOR set

A `NO_COLOR` with any value, `false` included, turns color off; it is read from the environment `run` is given, not from the process.

### NO_COLOR empty

A `NO_COLOR` set to the empty string turns color off too, as Node's `styleText` does.

## Color by default

When `tg` colors without an opt-out, mirroring Node's `styleText` for stdout, described in [[cli#Color output]].

### Piped output

A terminal that supports color gets color; the same command writing to a pipe, or to a host that does not say it is a terminal, does not.

### FORCE_COLOR to a pipe

`FORCE_COLOR` set to empty, `1`, `true`, `2` or `3` colors output that is not a terminal.

### FORCE_COLOR off

`FORCE_COLOR` set to `0` or `false` turns color off even in a terminal.

### Dumb terminal

A terminal with `TERM=dumb`, without `TERM` (outside Windows) or with `NODE_DISABLE_COLORS` is not colored.

### No-color flag beats FORCE_COLOR

`--no-color` turns color off even with `FORCE_COLOR=1`.

### FORCE_COLOR beats NO_COLOR

`FORCE_COLOR=1` colors even with `NO_COLOR` set, empty or not, and with output that is not a terminal, as in Node's `styleText`.

## Color override

How `--[no-]color` overrides the environment and the terminal check, described in [[cli#Color output]].

### Color flag to a pipe

`--color` colors output that is not a terminal.

### Color flag beats the environment

`--color` colors even with `NO_COLOR` set, empty or not, or `FORCE_COLOR` set to `0` or `false`, in the decision and in the text that is written.

### Last color option wins

With both options the one written last decides: `--color --no-color` is plain, `--no-color --color` colored.

## Colored findings

How `ontology check`, `okf check` and `validate` color their findings through the shared helpers, described in [[cli#Color output]].

### Colored ontology check

Locations are gray; edge names (the unknown one and its suggestion), type names, property names and values have the `tg ontology` styles; the count is red; the stripped text equals the `--no-color` text; JSON has plain messages only.

### Colored OKF check

Locations and the path of an unresolved link are gray, `description` has the property name style, the error count is red and the warning count yellow, and the stripped text equals the `--no-color` text.

### Colored validate

The severities are red and yellow, the codes gray, type, edge type and property names and values in their `tg ontology` styles, the summary red; the stripped text equals the `--no-color` text, and JSON has plain messages only.

### Styled message pieces

`formatMessage` styles each styled piece of a message (built with `st`) by its style key and highlights links in the plain runs; without color, or when the parts do not spell the message, it prints the plain message.

## Color themes

How `--theme` picks the styles of the colored output, described in [[cli#Color output]].

### Monochrome theme

`--theme monochrome` before the command gives the monochrome styles, and the stripped text equals the default theme's.

### Unknown theme

`--theme neon` after the command exits 2 with an error listing the themes and recommending `./`, `../` or `/` for a theme file, and the command does not run; a bare `mine.json` gets the same error, suggesting `./mine.json`.

### Theme file

`--theme` with an absolute or a relative path to a JSON theme file styles the output with the file's styles, unset keys taking the base styles, and the stripped text equals the default theme's.

### Bad theme file

A theme file that cannot be read or used exits 2 before the command runs, with an error naming the file and the problem.

The cases: a missing file, invalid JSON, a non-object, missing `styles`, an unknown style key or format, a non-string style, a cycle of key references and, on a Node older than 26.1, a hex color.

### Theme without color

`--theme monochrome` with `--no-color` prints no escape sequences.

## Colored ontology listing

How the headings and labels of `tg ontology` are styled, described in [[cli#Color output]].

### Heading keys

`Types`, `Edge types` and the `properties:`, `attributes:`, `elements:`, `edges:` and `sections:` labels each take their own style key, and the output strips to the `--no-color` text.

## Colored diffs

How the diffs of `init`, `upgrade` and `migrate` are colored, described in [[cli#Color output]].

### Diff lines

`unifiedDiff` with a formatter makes headers bold, `+` lines green, `-` lines red and `@@` cyan, leaves context plain unless `diffUnchanged` is styled, and strips to the plain diff; with color off it changes nothing.

### Dry runs

`init --dry-run` and `migrate --dry-run` print colored diffs that strip to their `--no-color` text.

## Colored help

How `tg --help` and `tg help` are styled, described in [[cli#Help#Colored help]].

### Styled help pieces

With a palette that gives each `cli*` key its own style, headings, command names, flags, placeholders, brackets and descriptions each carry their key's style, and the help strips to the plain text.

All of `[,...]` after a value that may repeat is a modifier.

### Variadic marks

The `...` of a variadic argument takes `cliPlaceholder` inside `<` and `>`, so `<capability...>` is one placeholder, and `cliModifier` after choices read as is.

### Enum values

Each choice of an option or argument takes `cliEnum` and a default shown as an option's value `cliDefault`, the `|` between choices stays plain, and the help strips to the plain text.

### Styled raw placeholders

A raw placeholder takes the style keys its declaration gives its parts, and none when it is a plain string; the help strips to the plain text.

### Value placeholders

A raw placeholder that stands for a value, as a `default` would, takes `cliDefault`: `--schema-folder Types`, `--templates-folder Templates` and `tg sync --heading Relations` in every command that declares them.

Other raw placeholders may be styled otherwise.

### No unstyled raw placeholders

No raw placeholder of a command, sub-command or global option holds unstyled text, unless the test lists it as an exception with a reason.

Each listed exception must still name an existing raw placeholder that holds unstyled text, and give a non-empty reason, so the list cannot go stale.

### Topic names

Each topic name in the overview and in a topic's `Topic:` line takes `cliTopic`, and `<topic>` in the closing line `cliPlaceholder`.

### Styled descriptions

Pieces of a summary or description built with `st` keep their keys (`location`, `cliCommand`, `cliFlag`, `cliDefault`), the rest takes `cliDescription`, wrapping keeps each word's style, and the help strips to the plain text.

### Colored help output

`tg --help`, `tg check --help` and `tg help ontology` print colored help that strips to their `--no-color` text, and the heading falls back to `header`.

## Single bundled package

The package ships as one npm package.

### Clean install

`@typedgraph/cli` declares no runtime dependencies and exposes the `tg` binary, so `npx` needs nothing else.

## Docs folder

The project's docs folder is `lat.md/` when it exists, else `tg.md/`.

### tg.md sections

Sections in `tg.md/` get ids starting `tg.md/`, an annotation pointing at one resolves, and the root index `tg.md/tg.md` is checked like `lat.md/lat.md`.

### lat.md wins

With both folders present every command reads `lat.md/`, so a section only in `tg.md/` is not found.

### Hook names the folder

The prompt hook of a `tg.md/` project reminds the agent to keep `tg.md/` in sync and never mentions `lat.md/`.

## Schema folder

How commands find the schema folder, described in [[cli#Code ontology#Schema folder]].

### Flag over config over default

`--schema-folder` wins over `schemaFolder` in `.tg/config.json`, which wins over `Types/`; `./Ontology/` reads as `Ontology/`, and absolute, `..` and root values are refused.

### Broken config key

A `schemaFolder` that is not a folder path is reported as a config error, falls back to `Types/` and keeps the `notes` globs.

### Schema text follows the folder

Templates name the schema and type template folders only as `{{schema-folder}}` and `{{templates-folder}}`, never as literal `Types/` or `Templates/`.

`tg gen` fills the first from the config or `--schema-folder`, the second with `Templates/`.

### Reading commands

With the config naming `Ontology/`, `ontology` lists its types, `cypher` finds the element node its schema declares, `validate` and `ontology export` read it, and `migrate` types a link from it.

With `--schema-folder Nothing`, `cypher` and `ontology export` exit 2; with `--ignore missing-ontology` added, cypher finds no node.

A broken declaration in `Ontology/` fails `validate`, but not with `--schema-folder Types`: `validate` declares no default for the flag, so the config is not hidden.

### Bad flag value

`--schema-folder ../up` exits 2 with the same message in `cypher`, `ontology`, `ontology check`, `validate`, `ontology export`, `migrate`, `init` and `upgrade`.

## Templates folder

How commands find the folder of the type templates, described in [[cli#Code ontology#Templates folder]].

### Templates flag over config over default

`--templates-folder` wins over `templatesFolder` in `.tg/config.json`, which wins over `Templates/`, in what `tg gen` prints; a broken key is a config error.

### Templates folder refused

`--templates-folder ../up` exits 2 in `init`, `upgrade`, `migrate` and `gen`; one equal to the schema folder exits 2 in the first three without writing.

## Config file schema

The JSON Schema of `.tg/config.json` in `spec/tg-config.schema.json`, described in [[architecture#Shared project config#Config file schema]].

### Generated from TgConfigFile

The committed schema is exactly what `npm run build:config-schema` generates from `TgConfigFile`, so a change to the type without regenerating fails.

### Keys and types

A config with `notes`, both folders and `$schema` is valid, and so is `{}`; an unknown key, `notes` as a string or a folder that is not a string is not.

Neither is a `parser` with an unknown key or a `frontmatterEdges` that is not a boolean, nor a `sync.inverseEdges` with an unknown choice, a blank heading or `onSave`; its defaults are tg's. The folders' `default` is `Types` and `Templates`, the default folders as a config writes them.

### Folder pattern agrees with tg

The `pattern` of `schemaFolder` and `templatesFolder` is `CONFIG_FOLDER_PATTERN` and accepts exactly the values [[packages/core/src/schema/schema.ts#schemaFolderProblem]] accepts, over relative, absolute, root, `..` and padded values.

## Edge listing

What `tg edges` prints and filters, on a project with sections, an element and annotated code.

### Targets by their ids

A short link to a section or a document element is listed with the full id in its written case, as `tg locate` and `tg cypher` name it.

### Files under a path

`--file` takes a file, a folder with or without a trailing slash, a leading `./` or an absolute path, and `file#symbol`; `src/auth` does not match `src/authority.ts`.

## Cypher table

`tg cypher` without `--json` prints a node as its id, an edge as its type, sign and properties, a path in arrow form, and the same inside lists and maps.
