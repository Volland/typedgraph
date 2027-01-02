# tg-cli Specification

## Purpose
Defines the `tg` executable: how it finds a project, how it reports results, and how it is packaged, so every later command behaves uniformly in terminals, hooks and CI.

## Requirements

### Requirement: Project root discovery
The system SHALL locate the project root by walking upward from the working directory to the nearest directory containing `lat.md/`, `tg.md/` or `.tg/`, unless `--dir` is given. A `lat.md/` or `tg.md/` directory that is itself a git repository (it holds `.git`) SHALL NOT count, so a clone of another project named `lat.md` does not make its parent a project.

#### Scenario: Run from a subdirectory
- **WHEN** `tg check` runs in `src/auth/` of a project whose root holds `lat.md/`
- **THEN** it checks that project root

#### Scenario: tg.md project
- **WHEN** `tg check` runs in `src/` of a project whose root holds `tg.md/` and no `lat.md/`
- **THEN** it checks that project root

#### Scenario: Explicit directory
- **WHEN** `tg --dir ../other check` runs
- **THEN** the project root is `../other` regardless of the working directory

#### Scenario: No project found
- **WHEN** no ancestor contains `lat.md/`, `tg.md/` or `.tg/`
- **THEN** the command exits with code 2 and a message suggesting `tg init`

#### Scenario: Repository named lat.md
- **WHEN** `~/work/lat.md/` is a git clone and `tg check` runs in `~/work/app/`, which has no docs folder
- **THEN** no project is found and `~/work/` is not used as the root

### Requirement: Plain output
A command that offers `--plain` SHALL print, with it, a bare line-based format meant for scripts. That format is a stable interface: once released, the output of a `--plain` command SHALL NEVER change in any later version — no added, removed or reordered fields, headers, decoration or wording — and a different shape SHALL be a new flag or command instead. `--plain` output SHALL NEVER be colored or styled, whatever the terminal, `--theme`, `FORCE_COLOR` or `NO_COLOR` say. The default text output of the same command is for people and MAY change.

#### Scenario: Plain output is never colored
- **WHEN** `tg ontology files --plain --theme bright` runs on a color terminal with `FORCE_COLOR` set
- **THEN** stdout holds no ANSI escape sequences

### Requirement: Output and exit codes
The system SHALL exit 0 on success, 1 when a command reports findings or, for `locate`, `section`, `refs`, `search` and `edges`, when nothing matches, and 2 on usage or internal errors, and SHALL print exactly one machine-readable JSON document instead of text when `--json` is given, including when nothing matches. `--json=pretty` SHALL indent the document, and so SHALL `--json` alone, except for `locate`, `section`, `refs`, `expand`, `search`, `cypher`, `edges`, `init` and `upgrade`, where `--json` alone SHALL mean `--json=minify`; `--json=minify` SHALL print it on one line without whitespace between tokens, and `--json=compact` SHALL print it as `--json=minify` does; `--json=false` SHALL turn JSON output off, and any other format SHALL be a usage error. A command whose `--format` option takes `json` SHALL also take `json:pretty`, `json:compact` and `json:minify`, which SHALL print JSON as the matching `--json=<format>` does; beside a `--json=<format>` that names another format, they SHALL print `--json=<format> and --format json:<other> ask for different JSON layouts; give one of them` and exit 2, while `--json` alone or `--json=true` SHALL go with any of them. `--format json` SHALL follow `--json=<format>`. `--json` SHALL be an option of the commands that print JSON only: any other command given `--json`, in any of its formats and wherever on the command line, SHALL print `tg <command> does not print JSON; leave out --json` and exit 2. `--json` given beside a `--format` that is neither `json` nor `json:<format>` SHALL print `--json and --format <value> ask for different output; give one of them` and exit 2 before the command does any work.

#### Scenario: Findings
- **WHEN** `tg check` finds a broken link
- **THEN** it exits with code 1

#### Scenario: JSON output
- **WHEN** `tg locate Foo --json` runs
- **THEN** stdout is a single JSON document and nothing else

#### Scenario: No match
- **WHEN** `tg section "no-such#Section" --json` runs
- **THEN** stdout is one JSON document reporting no match and the exit code is 1

#### Scenario: JSON formats
- **WHEN** a command prints a JSON document under `--json`, `--json=pretty`, `--json=compact` or `--json=minify`
- **THEN** the first two print it indented by two spaces, the last two on one line without whitespace, all with the same content; `--json=yaml` prints `invalid value "yaml" for --json; expected one of pretty, compact, minify` and exits 2

#### Scenario: JSON formats in --format
- **WHEN** `tg validate --format json:minify`, `tg validate --format json:pretty --json`, `tg validate --format json:pretty --json=minify` or `tg validate --format json:yaml` runs
- **THEN** the first prints the JSON document on one line, the second indents it, the third prints `--json=minify and --format json:pretty ask for different JSON layouts; give one of them` and exits 2, and the fourth prints `unknown format "json:yaml"; expected text, json[:pretty|compact|minify] or sarif` and exits 2

#### Scenario: Minified by default
- **WHEN** `tg locate Foo --json` or `tg locate Foo --json=pretty` runs
- **THEN** the first prints the document on one line, the second the same document indented, and `tg locate --help` lists `--json` among the command's options with `minify` as its default

#### Scenario: No JSON output
- **WHEN** `tg import ../docs --json`, `tg gen agents.md --json=minify` or `tg --json completion bash` runs
- **THEN** each prints nothing on stdout, prints `tg import does not print JSON; leave out --json` (with `tg gen` and `tg completion bash` for the others) on stderr and exits 2, and the help of those commands does not list `--json`

#### Scenario: Conflicting output options
- **WHEN** `tg context src/a.ts --json --format md` or `tg drift --json=minify --format sarif` runs
- **THEN** each prints nothing on stdout, prints `--json and --format md ask for different output; give one of them` (with `sarif` for the second) on stderr and exits 2, while `tg drift --json --format json` prints the JSON document

### Requirement: Interactive mode
The CLI SHALL take the global optional bool option `--[no-]interactive`, which decides whether commands may ask the person at the terminal: `--interactive` SHALL let them ask even where the host guessed no person is there, `--no-interactive` SHALL keep them from asking even at a terminal, and when both are given the last one written SHALL win. When neither is given, the host's guess SHALL decide, which for the `tg` binary is whether stdin and stdout are both terminals. A command that is not interactive SHALL receive no prompts.

#### Scenario: Interactive forced off
- **WHEN** `tg init --no-interactive` runs at a terminal
- **THEN** it shows no checklist and writes the defaults

#### Scenario: Interactive forced on
- **WHEN** `tg init --interactive` runs where the host guessed no person is at a terminal but can prompt
- **THEN** it shows its checklists

#### Scenario: Last interactive option wins
- **WHEN** `tg init --interactive --no-interactive` runs, or `tg init --no-interactive --interactive`
- **THEN** the first asks nothing and the second shows its checklists, whatever the host guessed

#### Scenario: Interactive detected
- **WHEN** `tg init` runs with neither option, once where the host guessed a person is at the terminal and once where it guessed not
- **THEN** the first shows its checklists and the second asks nothing

### Requirement: Single bundled package
The system SHALL ship as one npm package `@typedgraph/cli` exposing the `tg` binary, with no runtime dependency on other published packages and no native or WASM modules.

#### Scenario: Clean install
- **WHEN** a user runs `npx @typedgraph/cli --version` on a machine with only Node installed
- **THEN** the version prints without installing anything else

### Requirement: Shell completion
`tg completion <shell>` SHALL print, without needing a project, a completion script for bash, zsh, fish or PowerShell that completes command names, sub-command names, the options of the command being typed and their values without starting tg; any other shell SHALL be a usage error. The scripts SHALL read the words before the cursor as the CLI does, skipping options and their values, so an option before a sub-command's name does not hide it. Commands, sub-commands and help topics SHALL be offered by their names and aliases, and a command with a main command SHALL complete the main command's arguments and options. Deprecated options and hidden choices SHALL NOT be offered. An option whose value is optional, such as `--json`, SHALL complete to its name followed by `=` when typed out in full, SHALL complete its values only after `=` and SHALL NOT take the next word as its value. Section ids SHALL be completed through `tg completion sections`, which prints each section of the project by its shortest unambiguous id.

#### Scenario: A script per shell
- **WHEN** `tg completion bash`, `zsh`, `fish` or `powershell` runs outside a project
- **THEN** stdout holds that shell's script naming the tg version and the exit code is 0, while `tg completion tcsh` prints the usage lines and exits 2

#### Scenario: Commands and sub-commands
- **WHEN** the line is `tg sch` or `tg --dir /tmp schema --vault v ` and Tab is pressed
- **THEN** the script offers `schema`, then the sub-commands `export` and `import`

#### Scenario: Options of the selected command
- **WHEN** the word under the cursor starts with `-` after `tg init`
- **THEN** the script offers the options of `init` and the global options, an optional bool also as `--no-name`, but not `--write`, which is deprecated

#### Scenario: Option values
- **WHEN** the line is `tg refs --scope m`, `tg refs --scope=m` or `tg init --agent claude,cu`
- **THEN** the script offers `md` and `md+code` (as `--scope=md` and `--scope=md+code` where the shell completes the whole word), and `claude,cursor`

#### Scenario: Optional option values
- **WHEN** the line is `tg check --json`, `tg check --json=` or `tg check --json ` and Tab is pressed
- **THEN** the script completes the first to `--json=` without a space after it, offers `pretty`, `compact` and `minify` for the second (as `--json=pretty` and so on where the shell completes the whole word) and the arguments of `tg check` for the third

#### Scenario: Argument values
- **WHEN** an argument is declared to complete files, folders, section ids or command names
- **THEN** the script offers those at its position, and at every later position when it is variadic

#### Scenario: Section ids
- **WHEN** `tg completion sections` runs in a project with `lat.md/cli.md` holding `# CLI` and `## Help`
- **THEN** it prints `cli` and `cli#Help`, one per line, and a section of a file whose name is not unique by its full id

### Requirement: Cypher over the section graph
`tg cypher [--code off|annotated|all] "<query>"` SHALL run a read-only openCypher query over the project's section graph with a 10 second timeout, using code mode `annotated` unless `--code` or the `TG_CODE` environment variable sets another, SHALL print a table or, with `--json`, the `_type`-tagged result contract, and SHALL exit 2 with line and column on a syntax error and on an unknown code mode.

#### Scenario: Sections queried
- **WHEN** `tg cypher --json "MATCH (s:Section) RETURN s.id LIMIT 1"` runs in a project with sections
- **THEN** stdout is one JSON document with one row and the exit code is 0

#### Scenario: Syntax error
- **WHEN** `tg cypher "MATCH (s RETURN s"` runs
- **THEN** the error gives the line and column and the exit code is 2

### Requirement: List annotation edges
`tg edges [--type t] [--to section] [--file path]` SHALL list the `@lat` and `@tg` annotation edges from code with their source, type, sign, target and properties, filtered by edge type, a target substring and a source path prefix, and SHALL exit 1 when no edge matches.

#### Scenario: Filter by type
- **WHEN** a project has `implements` and `verifies` annotations and `tg edges --type verifies` runs
- **THEN** only `verifies` edges are listed

#### Scenario: Nothing matches
- **WHEN** `tg edges --type no_such_type` runs
- **THEN** no edge is listed and the exit code is 1

### Requirement: Help, version and usage errors
The CLI SHALL print its version with `--version` or `-V`, general usage with `--help` or `-h`, a command's usage and options with `tg <command> --help` or `tg help <command>`, and SHALL exit 2 naming the problem for an unknown command, an unknown option or an option missing its value. An unknown command SHALL be reported on stderr as `tg: unknown command "<words>"; run tg --help`, followed, when some commands are similar to the last word, by a blank line, `The most similar command is` or `The most similar commands are`, and each of them on its own line, indented by three spaces and named by its path; a command SHALL be similar when the word is a prefix of its name or of one of its aliases, else when it is near by a weighted edit distance as git measures it, only the most similar ones being listed, each once by its name, sorted by name. In help, an option SHALL be labeled `--name` when it takes no value, and an optional bool option `--[no-]name`, and an option whose value is optional `--name[=` followed by its placeholder in angle brackets when it declares one, else its choices joined with `|`, and `]`; a string or choice option SHALL add its raw placeholder as is when it declares one, else its placeholder in angle brackets when it declares one, else its choices joined with `|` without brackets, else its default as is, else `<value>`, followed by `[,...]` (with its separator) when several values may be given in one; names that share one declaration SHALL share a line, single-letter names first as `-x`; and a command's own declaration of a global option SHALL replace the global one in its help. Descriptions, and the command summaries of the general usage, SHALL wrap at 80 columns, continuing under the description column, and a label wider than 22 characters SHALL stand on its own line with its description below. Each row of a help section, an option, command, sub-command, argument or exit code, SHALL be indented by three spaces. In the general usage the global options and the commands SHALL share one description column, the commands sorted by name, those that declare no group under `Commands:` and then a section per group; a group the CLI's list of command groups defines SHALL be headed by its summary and come in the order of that list, after any group the list does not define, which SHALL be headed by its name and sorted by name; a command's help SHALL split its sub-commands into sections the same way, those without a group under `Subcommands:`, the sub-commands keeping their declared order. The general usage and a command's help SHALL start with the `Usage:` lines, followed by the summary, without the command's path before it, wrapped at 80 columns at word boundaries. A command's help SHALL list its sub-commands under `Subcommands:`, each by its path after `tg` (`ontology check`), and its positional arguments before its options, an argument labeled `<name>` when required, else `[<name>]`, with its placeholder in place of the name, an argument with a raw placeholder labeled by it as is, an argument with choices and no placeholder labeled by its choices joined with `|`, bare when required, else in square brackets, `...` after a variadic one and its default added to the description; `tg help` and `--help` SHALL follow sub-command names to the sub-command's help. An option that is not deprecated and declares a group SHALL be listed after the options without a group, under a section named after its group, the groups sorted by name, and before the deprecated options; the global options in a command's help SHALL all stand under `Global options:`, whatever their group. An option declared deprecated SHALL still be accepted, SHALL be listed under `Deprecated options:` after the command's options, or under `Deprecated global options:` after the global options when it is a global one, and SHALL be left out of usage lines. A command that declares aliases SHALL list them in its help on an `Aliases:` line right after the `Usage:` lines, separated by `, `; a line wider than 80 columns SHALL wrap between aliases, the `,` staying at the end of the line, each continuation line starting under the first alias. A command that declares exit codes SHALL list them in its help under `Exit codes:`, after every other section, in ascending order, each with what it means; a command with a main command SHALL show the main command's exit codes, else its own. Every command that runs SHALL declare the exit codes it can return, `0` and `2` among them, each with a short summary of when it is returned. A command's usage lines SHALL be generated from its declarations: one for the command when it has no sub-commands or also runs without one, then one per sub-command, each giving the path, the argument labels and every option of the command, in brackets unless required, aliases joined with `|`; usage errors SHALL print the same lines. A usage line wider than 80 columns after its `Usage: ` or `usage: ` prefix SHALL wrap between its arguments and options, never inside one, each continuation line starting under the first argument or option after the command's path.

#### Scenario: Unknown command
- **WHEN** `tg frobnicate` runs
- **THEN** stderr reads `tg: unknown command "frobnicate"; run tg --help` and lists no similar command, and the exit code is 2

#### Scenario: Similar commands
- **WHEN** `tg chek`, `tg s` or `tg help ontology chek` runs
- **THEN** stderr follows the unknown command with `The most similar command is` and `   check`, with `The most similar commands are` and `   ontology` (whose alias `schema` starts with `s`), `   search`, `   section`, or with `   ontology check`, and the exit code is 2

#### Scenario: Command options
- **WHEN** `tg search --help` or `tg help search` runs
- **THEN** stdout shows the command's usage, then its summary, then each of its options with a description, then the global options, in the layout of `tg --help`, and the exit code is 0

#### Scenario: Unknown command help
- **WHEN** `tg help frobnicate` or `tg frobnicate --help` runs
- **THEN** stderr names the unknown command, nothing is printed on stdout, and the exit code is 2

#### Scenario: Option values in help
- **WHEN** a command declares a bool option `quiet`, a string option `limit` with default `5` and placeholder `n`, a choice option `level` with default `low` and choices `low` and `high`, a string option `size` with default `5`, a choice option `mode` with choices `fast` and `full`, a choice option `parts` with choices `a` and `b` and separator `,`, a string option `folder` with raw placeholder `Types`, placeholder `dir` and default `x`, and a string option `raw` with none of these
- **THEN** its help labels them `--quiet`, `--limit <n>`, `--level low|high`, `--size 5`, `--mode fast|full`, `--parts a|b[,...]`, `--folder Types` and `--raw <value>`

#### Scenario: Option aliases in help
- **WHEN** the names `quiet` and `q` share one option declaration
- **THEN** help shows them on one line as `-q, --quiet`

#### Scenario: Option without a description
- **WHEN** a command declares an option without a description
- **THEN** its help line shows the label alone, and the label still counts toward the column width

#### Scenario: Overridden global option
- **WHEN** a command declares its own `json` option
- **THEN** its help lists `--json` with the command's description under `Options:` and not under `Global options:`

#### Scenario: One column in the general usage
- **WHEN** the general usage lists global options whose widest label is `--dir <path>` and a command named `reindexing-all`
- **THEN** the option descriptions and the command summaries start in the same column, after the wider label `reindexing-all`

#### Scenario: Command groups in help
- **WHEN** the general usage lists the commands `trace` and `impact` in the group `Traceability`, `search` and `refs` in the group `Search and read`, and `init` and `help` without a group
- **THEN** it lists `help` and `init` under `Commands:`, then `refs` and `search` under `Search and read the graph:`, then `impact` and `trace` under `Trace between code and requirements:`, the summaries of those groups in the CLI's list of command groups, all in one description column, and a command's help splits its sub-commands into sections the same way, the ungrouped ones under `Subcommands:`, in their declared order

#### Scenario: Unlisted command group
- **WHEN** the general usage lists `init` without a group, `trace` in the group `Traceability`, `zap` in the group `Zeta` and `cut` in the group `Alpha`, and the CLI's list of command groups defines `Traceability` but neither `Zeta` nor `Alpha`
- **THEN** it lists `init` under `Commands:`, then `cut` under `Alpha:`, then `zap` under `Zeta:`, then `trace` under `Trace between code and requirements:`

#### Scenario: Wrapped command summaries
- **WHEN** a command's summary would run past 80 columns in the general usage
- **THEN** it wraps at word boundaries, each continuation line indented to the summary column, and no line is wider than 80 columns

#### Scenario: Wrapped summary below the usage
- **WHEN** a command's summary would run past 80 columns in its help
- **THEN** the summary below its usage lines wraps at word boundaries, each line starting in the first column, and no line is wider than 80 columns

#### Scenario: Wrapped option help
- **WHEN** an option's label is wider than 22 characters, or its description would run past 80 columns
- **THEN** the label stands on a line of its own with its description starting on the next line under the description column, descriptions wrap at word boundaries under that column, and the column is as wide as the widest label that fits

#### Scenario: Argument labels in help
- **WHEN** a command declares a required variadic argument `query`, an optional argument `dir` with default `.`, a required argument `out` with placeholder `out.ttl`, an optional argument `scope` with choices `md` and `index`, a required argument `format` with choices `json` and `yaml`, a required argument `path` with raw placeholder `a/b`, an optional argument `where` with raw placeholder `.`, and an optional variadic argument `capability`
- **THEN** its help lists under `Arguments:` the labels `<query...>`, `[<dir>]` with `(default: .)` after its description, `<out.ttl>`, `[md|index]`, `json|yaml`, `a/b`, `[.]` and `[<capability...>]`

#### Scenario: Sub-command help
- **WHEN** `tg help ontology export` or `tg ontology export --help` runs
- **THEN** stdout shows `tg ontology export`, its usage, its `<out.ttl>` argument and only the options of `ontology export`, while `tg help ontology` lists `ontology export` and `ontology import` under `Import and export:`, after `ontology` and `ontology check` under `Subcommands:`

#### Scenario: Deprecated options in help
- **WHEN** `init` declares the option `dry-run` and the deprecated options `write` and `no-ontology`, and the global option `legacy` is deprecated
- **THEN** its help lists `--dry-run` under `Options:`, `--write` and `--no-ontology` under `Deprecated options:` between `Options:` and `Global options:`, and `--legacy` under `Deprecated global options:` after `Global options:`, and its usage line names only `--dry-run`

#### Scenario: Aliases in help
- **WHEN** `locate` declares the aliases `ls` and `find-a-section-by-its-name`
- **THEN** `tg help locate` shows `Aliases: tg ls, tg find-a-section-by-its-name` on the line after the `Usage:` line, before the summary, and a command without aliases has no such line

#### Scenario: Aliases wrap
- **WHEN** a command declares aliases that, joined with `, ` after `Aliases: `, are wider than 80 columns
- **THEN** the aliases wrap between aliases, each line but the last ending with `,`, and each continuation line starts under the first alias; an alias too wide for a line overflows it alone

#### Scenario: Exit codes in help
- **WHEN** `check` declares the exit codes `2` for a usage error, `0` for all checks passed and `1` for findings
- **THEN** `tg help check` ends with an `Exit codes:` section listing `0`, `1` and `2` in that order, each with its meaning, in the column of the options, and a command that declares no exit codes has no such section

#### Scenario: Every command declares its exit codes
- **WHEN** `tg help <command>` runs for any command or sub-command that runs
- **THEN** its help ends with an `Exit codes:` section that lists at least `0` and `2`, and `1` when the command reports findings or no match

#### Scenario: Option groups in help
- **WHEN** `search` declares the option `query` without a group, `limit` and `lexical` in the group `Ranking`, `out` in the group `Output` and the deprecated option `old` in the group `Ranking`, and the global option `json` is in the group `Output`
- **THEN** its help lists `--query` under `Options:`, then `--out` under `Output:`, then `--limit` and `--lexical` under `Ranking:`, then `--old` under `Deprecated options:`, then `--json` under `Global options:`, and `tg --help` lists a grouped global option under its group between `Options:` and `Deprecated options:`

#### Scenario: Optional bool in help
- **WHEN** a command declares the optional bool option `my-flag`, and the optional bool option `color` with the alias `c`
- **THEN** its usage shows `[--[no-]my-flag] [-c|--[no-]color]` and its options table labels them `--[no-]my-flag` and `-c, --[no-]color`

#### Scenario: Choice-bool in help
- **WHEN** a command declares a choice option `json` whose value is optional, with choices `pretty` and `minify`, and one `out` with placeholder `format`
- **THEN** its usage shows `[--json[=pretty|minify]] [--out[=<format>]]` and its options table labels them `--json[=pretty|minify]` and `--out[=<format>]`

#### Scenario: Usage from declarations
- **WHEN** `search` declares the required variadic argument `query`, the option `limit` with default `5` and the bool option `lexical`
- **THEN** its help shows `Usage: tg search <query...> [--limit 5] [--lexical]`, and `tg help ontology`, whose main command lists the ontology, shows a line for `tg ontology` and one per sub-command

#### Scenario: Wrapped usage lines
- **WHEN** `tg help validate` runs and the usage line of `validate` with all its options is wider than 80 columns
- **THEN** it shows `Usage: tg validate` and as many options as fit in 80 columns, then the rest on lines that start under `[--vault <dir>]`, no option split across lines and no line wider than 80 columns

#### Scenario: Unknown sub-command help
- **WHEN** `tg help ontology frobnicate` runs
- **THEN** stderr names `ontology frobnicate` as an unknown command and the exit code is 2, while `tg search frobnicate --help` shows the help of `search`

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

### Requirement: See also
A command or help topic MAY declare related commands and help topics; its help SHALL then end with a `See also:` section that lists them in the order declared, each with the summary of what it names. A command SHALL be listed as `tg` and its path (`tg ontology check`) in the command style, a help topic as `tg help` in the command style and the topic's name in the topic style (`tg help aliases`). In a command's help the section SHALL come after `Exit codes:`, in the same column as the other sections, and a command with a main command SHALL show the main command's entries, else its own. In a help topic the section SHALL follow the topic's text. Without entries there SHALL be no such section. Every entry SHALL name a command or sub-command, by name or alias, or a help topic, by name or alias. An export command and the import command that is its inverse (`tg export` and `tg import`, `tg schema export` and `tg schema import`) SHALL each list the other. Every command that reports finding codes listed in `tg help diagnostics` SHALL list `tg help diagnostics`. No command or topic SHALL list `tg help topics`, and `tg help topics` SHALL list none.

#### Scenario: See also in a command's help
- **WHEN** a command declares `ontology check` and the topic `codes` as related and `tg help <command>` runs
- **THEN** its help ends with `See also:`, listing `tg ontology check` and `tg help codes`, in that order, each with its summary

#### Scenario: See also in a help topic
- **WHEN** a help topic declares related commands or topics and `tg help <topic>` runs
- **THEN** its text is followed by `See also:` and the entries, each with its summary

#### Scenario: Inverse commands link to each other
- **WHEN** `tg help export`, `tg help import`, `tg help ontology export` or `tg help ontology import` runs
- **THEN** its `See also:` section lists the inverse command (`tg import`, `tg export`, `tg ontology import`, `tg ontology export`)

#### Scenario: Commands with findings link to the diagnostics
- **WHEN** the help of `tg check`, `tg ontology check`, `tg okf check`, `tg export`, `tg validate`, `tg drift`, `tg review`, `tg record` or `tg link` runs
- **THEN** its `See also:` section lists `tg help diagnostics`, and no help lists `tg help topics`

#### Scenario: Every entry names a command or topic
- **WHEN** the registered commands, sub-commands and help topics declare related entries
- **THEN** each one names an existing command or sub-command, or an existing help topic

### Requirement: Option parsing

The CLI SHALL read a command's options, and the global options, from the declarations of the command that runs, as `--name value`, `--name=value` or `-x`, and SHALL treat every word after `--` as an argument. A bool option given alone SHALL be true without taking the next word, `--name=true`, `on`, `yes` or `1` SHALL set it, and `--name=false`, `off`, `no` or `0` SHALL leave it unset, as if not given. An optional bool option SHALL read the same way, and also `--no-name` as false and `--no-name=true`, `on`, `yes`, `1`, `false`, `off`, `no` or `0` as the opposite of that value; given either way it SHALL count as given, and not given and without a default it SHALL read as no value. A choice option whose value is optional SHALL read as its declared default choice when given alone, without taking the next word, and SHALL accept `=` followed by one of its choices or hidden choices; after `=`, a bool word that is none of its choices SHALL read as the default choice when true and leave it unset when false, and not given it SHALL have no value unless it declares a default. An integer option SHALL accept only an integer. A choice option SHALL accept only its declared choices and its hidden choices; a string or choice option that declares a separator SHALL be split at it, each part trimmed and checked. An option that declares a default and is not given SHALL read as its default, parsed like a given value, and a bool option without one SHALL read as false, while the command can still tell that it was not given. An unknown option, a missing value or a rejected value SHALL be reported, with the option's own message when it declares one, and the CLI SHALL exit 2 without running the command.

#### Scenario: Option value forms
- **WHEN** a command declares a string option `format` and a user gives `--format json` or `--format=json`
- **THEN** the command reads `json` either way

#### Scenario: End of options
- **WHEN** a user gives `-- --format`
- **THEN** `--format` is an argument, not an option

#### Scenario: Bool option
- **WHEN** a command declares a bool option `quiet` and a user gives `--quiet x`
- **THEN** `quiet` is true and `x` is an argument, `--quiet=on` or `--quiet=yes` sets it, and `--quiet=false`, `--quiet=off` or `--quiet=no` leaves `quiet` unset, also after an earlier `--quiet`

#### Scenario: Optional bool option
- **WHEN** a command declares an optional bool option `my-flag` and a user gives `--my-flag`, `--no-my-flag`, `--my-flag=0` or `--no-my-flag=0`, or none of them
- **THEN** `my-flag` is true, false, false or true and counts as given, or it has no value and counts as not given; `--no-quiet` for the bool option `quiet` is an unknown option

#### Scenario: Choice-bool option
- **WHEN** a command declares a choice option `json` whose value is optional, with choices `pretty` and `minify` and default choice `pretty`, and a user gives `--json x`, `--json=minify`, `--json=true`, `--json=off`, or none of them
- **THEN** `json` reads `pretty` and `x` is an argument, then `minify`, `pretty`, no value and no value; `--json=yaml` prints `invalid value "yaml" for --json; expected one of pretty, minify` and exits 2

#### Scenario: Unknown or incomplete option
- **WHEN** a user gives an option the command does not declare, or a string option as the last word
- **THEN** the CLI prints `unknown option --name` or `option --name needs a value` and exits 2

#### Scenario: Integer option
- **WHEN** a command declares an integer option `limit` and a user gives `--limit 5`
- **THEN** the command reads the number 5, and `--limit five` prints `invalid value "five" for --limit; expected an integer` and exits 2

#### Scenario: Option choices
- **WHEN** a command declares a choice option `format` with choices `json` and `yaml` and the hidden choice `yml`, and a user gives `--format xml`
- **THEN** the CLI prints `invalid value "xml" for --format; expected one of json, yaml` and exits 2, while `--format yml` is accepted

#### Scenario: Separated values
- **WHEN** a command declares a choice option `agent` with separator `,` and choices `claude` and `cursor`, and a user gives `--agent "claude, cursor"`
- **THEN** the command reads the list `claude`, `cursor`, and `--agent claude,vim` is rejected for `vim`

#### Scenario: Option default
- **WHEN** a command declares an integer option `count` with default `3` and a user does not give `--count`
- **THEN** the command reads the number 3 for `count`, and `count` counts as not given; `--count 7` reads 7 and counts as given

#### Scenario: Custom error message
- **WHEN** an option with choices declares its own error message and a user gives a value it rejects
- **THEN** the CLI prints that message instead of the default one and exits 2

### Requirement: Sub-command dispatch

The CLI SHALL select a command's sub-commands from the words that follow it, nested while they match, and SHALL run the deepest selected one with only its own options and the arguments after its name. A command SHALL either run or have sub-commands, never both; a command with sub-commands that also runs on its own SHALL declare that main command as the sub-command named by the empty string, which no word selects. When the words select no sub-command, the main command of the nearest enclosing command that has one SHALL receive them; when there is none, the CLI SHALL print the usage lines and exit 2. A command's help SHALL list its main command first among its sub-commands, under the command's own path, and show the main command's arguments and options as the command's own. A command or sub-command SHALL also be selected by any of its declared aliases, wherever its name is accepted, `tg help` included, and help and usage errors SHALL name it by its name, not the alias typed. A command or sub-command MAY declare global aliases, top-level words that stand for its whole path (a main command's for its parent's path): the CLI SHALL treat such a word in place of a command as if the path had been typed, unless a top-level command or alias has that name, which SHALL win. The target's help SHALL list its global aliases as `tg <alias>` after its aliases, `tg --help` SHALL NOT list them, and an unknown command SHALL be matched against them for similar ones. No two commands, and no two sub-commands of one command, SHALL claim the same name or alias, and no global alias SHALL repeat a top-level name, alias or another global alias.

#### Scenario: Command aliases
- **WHEN** a command `aliased` declares the aliases `al` and `a2`, and its sub-command `leaf` the alias `lf`
- **THEN** `tg al lf x` runs `leaf` with the argument `x`, `tg help a2` and `tg al lf --help` show the help of `tg aliased` and `tg aliased leaf`, and `tg al` without a sub-command prints the usage of `tg aliased`

#### Scenario: Global aliases
- **WHEN** the sub-command `leaf` of `shortcut deep` declares the global alias `deepleaf`, and the main command of `shortcut` the global alias `scm`
- **THEN** `tg deepleaf --all x` runs `tg shortcut deep leaf --all x`, `tg scm y` runs the main command of `shortcut` with `y`, `tg help deepleaf` and `tg deepleaf --help` show the help of `tg shortcut deep leaf` with `Aliases: tg deepleaf`, `tg --help` lists neither alias, and a global alias named like a top-level alias leaves that alias to its command

#### Scenario: Unique names and aliases
- **WHEN** the commands of the CLI are registered
- **THEN** no name or alias is claimed twice among the top-level commands, nor among the sub-commands of any one command

#### Scenario: Sub-command selected
- **WHEN** a user runs `tg ontology --vault v export out.ttl`
- **THEN** the `ontology export` sub-command runs with the argument `out.ttl` and the option `--vault v`

#### Scenario: Option of a sibling sub-command
- **WHEN** a user runs `tg ontology check --base x`, and only `ontology export` and `ontology import` declare `--base`
- **THEN** the CLI reports `unknown option --base` and exits 2

#### Scenario: No sub-command selected
- **WHEN** a user runs `tg okf frobnicate`, and `okf` does not run on its own
- **THEN** the CLI prints the usage line of `okf check` and exits 2

#### Scenario: Main command
- **WHEN** a command declares a main command with an option and another sub-command, and a user runs it without a sub-command, or with an empty word, or asks for its help
- **THEN** the main command runs, taking the empty word as an argument; its help lists the main command first under the command's own path, then the other sub-command, and shows the main command's option under `Options:`; and declaring a command with both a `run` and sub-commands fails

### Requirement: Color opt-out
Every command SHALL write no ANSI color or text-style escape sequences to stdout or stderr when the `--no-color` flag is given (and no `--color` after it, see Color override), or when the `NO_COLOR` environment variable is present, whatever its value, the empty string included, and `FORCE_COLOR` is not. `--no-color` SHALL win over `FORCE_COLOR`; `FORCE_COLOR` SHALL win over `NO_COLOR`, as in Node's `styleText`.

#### Scenario: --no-color flag
- **WHEN** `tg ontology --no-color` runs in a terminal in a project with an ontology
- **THEN** the listing contains no ANSI escape sequence

#### Scenario: NO_COLOR set
- **WHEN** `tg ontology` runs in a terminal with `NO_COLOR=1` in the environment
- **THEN** the listing contains no ANSI escape sequence

#### Scenario: NO_COLOR empty
- **WHEN** `tg ontology` runs in a terminal that supports color with `NO_COLOR` set to the empty string
- **THEN** the listing contains no ANSI escape sequence

#### Scenario: Interactive picker
- **WHEN** `tg init --no-color` shows its checklist or single choice in a terminal
- **THEN** the title, hint line and markers are drawn without color or text-style escape sequences, and the picker still redraws in place

### Requirement: Color by default
Unless `--color` or `--no-color` decides (see Color override) or color is opted out (see Color opt-out), the system SHALL color its output exactly when Node's `styleText` would color text written to stdout: when `FORCE_COLOR` is present, if its value asks for color (empty, `1`, `true`, `2` or `3`, but not `0` or `false`), whether or not stdout is a terminal; otherwise only when stdout is an interactive terminal whose environment supports color, so not when `TERM` is `dumb` or `NODE_DISABLE_COLORS` is set. MCP tool results SHALL never be colored.

#### Scenario: Piped output
- **WHEN** `tg check | less` runs without `FORCE_COLOR`
- **THEN** the output contains no ANSI escape sequence

#### Scenario: FORCE_COLOR to a pipe
- **WHEN** `FORCE_COLOR=1 tg check | less` runs
- **THEN** the output is colored

#### Scenario: FORCE_COLOR off
- **WHEN** `tg check` runs in a terminal that supports color with `FORCE_COLOR=0`
- **THEN** the output contains no ANSI escape sequence

#### Scenario: Dumb terminal
- **WHEN** `tg check` runs in a terminal with `TERM=dumb`
- **THEN** the output contains no ANSI escape sequence

#### Scenario: --no-color beats FORCE_COLOR
- **WHEN** `tg check --no-color` runs with `FORCE_COLOR=1`
- **THEN** the output contains no ANSI escape sequence

#### Scenario: FORCE_COLOR beats NO_COLOR
- **WHEN** `tg check` runs with `FORCE_COLOR=1` and `NO_COLOR=1`, or with `FORCE_COLOR=1` and an empty `NO_COLOR`
- **THEN** the output is colored, even when it is not a terminal

### Requirement: Colored findings
When color is on (see Color opt-out and Color by default), `tg ontology check`, `tg okf check` and `tg validate` SHALL print each finding's `file:line` location in gray and every `[[wiki link]]` in a message in cyan, as `tg check` does. In the messages of `tg ontology check`, `tg okf check`, `tg export` and `tg validate`, edge type names, node type names, property names, property kinds and property values SHALL be shown in the styles of the `tg ontology` listing, and file paths in the location style; for `tg validate` this covers the schema validation, declaration, inheritance, alias, inverse-edge, document-shape, style and edge embed findings. `tg ontology check` SHALL show the finding count in red and the success line in green. `tg okf check` SHALL show the error count in red, the warning count in yellow and the conformance line in green. `tg validate` SHALL show the severity `error` in red and `warning` in yellow, the finding code in gray, and the summary in red when there are errors, yellow when there are only warnings and green when there are none. With the escape sequences removed, the text SHALL be exactly the text printed without color, and `--json` output SHALL be unchanged by the styling of names (see Styled text).

#### Scenario: Colored ontology check
- **WHEN** `tg ontology check` finds the undeclared edge `motivatedBy`, an undeclared edge property, a wrong source type and a value outside the allowed ones, in a terminal that shows color
- **THEN** the location is gray, `motivatedBy` and the suggestion `motivated_by` have the edge type color, type names, property names and values have their listing styles, the finding count is red, the text without escape sequences equals `tg ontology check --no-color`, and `--json` findings carry plain messages only

#### Scenario: Colored OKF check
- **WHEN** `tg okf check` finds a conformance error and a warning in a terminal that shows color
- **THEN** the locations and the path of an unresolved link are gray, the property name `description` has its listing style, the error count is red and the warning count yellow, and the text without escape sequences equals `tg okf check --no-color`

#### Scenario: Colored validate
- **WHEN** `tg validate` finds declaration errors, a missing required property, a value outside the allowed ones, an edge to the wrong target type and an edge type the source type does not allow, in a terminal that shows color
- **THEN** `error` is red, `warning` is yellow, the codes are gray, type names, edge type names, property names and values have their listing styles, the summary is red, the text without escape sequences equals `tg validate --no-color`, and `--json` findings carry plain messages only

### Requirement: Color override
The CLI SHALL take the global optional bool option `--[no-]color`. `--no-color` SHALL turn color off as in Color opt-out, and `--color` SHALL turn it on as `FORCE_COLOR=1` would, whether or not stdout is a terminal; either SHALL win over `NO_COLOR` and `FORCE_COLOR`, and when both are given the last one written SHALL win. When neither is given, Color opt-out and Color by default SHALL decide.

#### Scenario: --color to a pipe
- **WHEN** `tg check --color | less` runs
- **THEN** the output is colored

#### Scenario: --color beats the environment
- **WHEN** `tg check --color` runs with `NO_COLOR=1`, or with `FORCE_COLOR=0`
- **THEN** the output is colored

#### Scenario: Last color option wins
- **WHEN** `tg check --color --no-color` runs, or `tg check --no-color --color`
- **THEN** the first output contains no ANSI escape sequence and the second is colored

### Requirement: Color themes
`tg` SHALL take a global `--theme <name>` option, before or after the command, that picks the styles of the colored output from the predefined themes `default`, `monochrome`, `bright`, `nocturne`, `daylight`, `pastel` and `signal`; without it, `default` applies. A value that contains `/`, `\` or `:` SHALL instead be the path of a theme file, relative to the working directory unless absolute: a JSON object in the shape of the predefined themes, `{ "name", "description", "styles" }`, whose `styles` map style keys to a `styleText` format, another style key, or an array of those, with unset keys taking the base styles. A file that cannot be read, is not such an object, names an unknown style key or a format the running Node's `styleText` does not take (such as a hex color before Node 26.1), or whose key references form a cycle SHALL exit 2 before the command runs, with an error that names the file and the problem. An unknown name SHALL exit 2 before the command runs, with an error that lists the themes and recommends a path starting with `./`, `../` or `/` for a theme file. Where a requirement names a color (a gray location, a cyan link, a red error count, ...), it names the style key that colors that text (`location`, `wikiLink`, `error`, ...) by its look in the reference palette the tests use; the theme in use decides the actual escape sequences. A theme SHALL change only the escape sequences: with them removed, the text SHALL be the same for every theme, and `--theme` SHALL NOT turn color on when Color opt-out or Color by default turn it off.

#### Scenario: Monochrome theme
- **WHEN** `tg --theme monochrome ontology` runs with color on
- **THEN** the output has the monochrome styles (the `Types` header bold and underlined, type names bold), and the text without escape sequences equals that of `tg ontology`

#### Scenario: Unknown theme
- **WHEN** `tg check --theme neon` runs
- **THEN** it exits 2, prints an error that names `neon`, lists every predefined theme and recommends `./`, `../` or `/` for a theme file, and runs no check

#### Scenario: Theme file
- **WHEN** `tg --theme ./my-theme.json ontology` runs with color on, or the file is given by an absolute path
- **THEN** the output has the file's styles, with the base styles for keys it leaves out, and the text without escape sequences equals that of `tg ontology`

#### Scenario: Bad theme file
- **WHEN** `tg check --theme <path>` runs and the file is missing, is not valid JSON, is not an object with `styles`, names an unknown style key or format, or has a cycle of key references
- **THEN** it exits 2, prints an error that names the file and the problem, and runs no check

#### Scenario: Theme without color
- **WHEN** `tg --theme monochrome ontology --no-color` runs
- **THEN** the output has no escape sequences

### Requirement: Colored ontology listing
When color is on (see Color opt-out and Color by default), `tg ontology` SHALL style each heading and label of its listing with a style key of its own: `Types` with `nodeTypeHeading`, `Edge types` with `edgeTypeHeading`, and the `properties:`, `attributes:`, `elements:`, `edges:` and `sections:` labels with `propertyHeading`, `attributeHeading`, `elementHeading`, `edgeHeading` and `sectionHeading`, so a theme can style each one on its own. With the escape sequences removed, the text SHALL be exactly the text printed without color.

#### Scenario: Heading keys
- **WHEN** each of those keys has a style of its own and `tg ontology` runs with color on a project whose ontology declares a type with properties, edges, sections and an element with attributes, and an edge type with described properties
- **THEN** each heading and label has its own key's style, and the text without escape sequences equals `tg ontology --no-color`

### Requirement: Colored diffs
When color is on (see Color opt-out and Color by default), the diffs that `tg init --dry-run`, `tg upgrade` (dry run, or "Show the diff first") and `tg migrate --dry-run` print SHALL show the `---` and `+++` header lines in bold, added lines in green, removed lines in red and `@@` breaks between hunks in cyan, and context lines in the theme's `diffUnchanged` style, which the predefined themes dim and a theme may leave plain. With the escape sequences removed, the text SHALL be exactly the diff printed without color. Colored diffs SHALL only be printed, never written to a file.

#### Scenario: Diff lines
- **WHEN** a diff with a changed line, a removed line and two hunks is formatted with color on
- **THEN** the headers are bold, `+` lines green, `-` lines red, the `@@` break cyan, context lines in the `diffUnchanged` style (plain when the theme leaves it empty), and the text without escape sequences equals the plain diff

#### Scenario: Dry runs
- **WHEN** `tg init --dry-run` and `tg migrate --dry-run` run in a terminal that shows color
- **THEN** their diffs are colored that way, and the text without escape sequences equals the same command with `--no-color`

### Requirement: Colored help
When color is on (see Color opt-out and Color by default), `tg --help`, `tg <command> --help` and `tg help [<command...>]` SHALL style their headings with `cliHeading` (which defaults to the theme's `header`), command names and the `tg ...` path with `cliCommand`, option names such as `--json` and `-h` with `cliFlag`, `<placeholder>`s and argument names with `cliPlaceholder`, the `...` after a variadic argument with `cliPlaceholder` inside `<` and `>` and with `cliModifier` otherwise, each choice of an option or argument (`auto|per-type|single`) with `cliEnum`, leaving the `|` between choices plain, the name of a help topic in the lists of `tg help` and `tg help topics` with `cliTopic`, a default shown as an option's value with `cliDefault`, a raw placeholder with the style keys its declaration gives its parts, plain where it gives none (`--schema-folder Types`, `Types` in `cliDefault`), a raw placeholder that stands for a value the option takes when it is not given, as a `default` would (`--schema-folder Types`, `--templates-folder Templates`, `tg sync --heading Relations`), SHALL be styled with `cliDefault`, like a default shown as an option's value, while a raw placeholder that stands for something else MAY be styled otherwise; the raw placeholders of the CLI's own options and arguments SHALL leave no text unstyled, unless one is listed as an exception with the reason it may, the `[` and `]` brackets of optional arguments and options and the whole `[,...]` of a value that may repeat with a separator with `cliModifier`, and command summaries, option, argument and exit code descriptions and the texts of help topics with `cliDescription`, except for the pieces within them that name something with a style of its own: a `tg ...` command with `cliCommand`, an option with `cliFlag`, a file or folder (`lat.md/`, `.tg/config.json`) with `location`, a wiki link (`[[refs]]`) with `wikiLink`, a placeholder (`<ref>`) with `cliPlaceholder`, a literal value, choice or exit code (`json`, `none`, `1`) with `cliEnum`, a default value with `cliDefault`, an edge type (`decided_by`) with `edgeTypeRef`, a type with `nodeTypeRef` and a help topic with `cliTopic`; descriptions SHALL wrap between words like plain ones, each word keeping its style. With the escape sequences removed, the text SHALL be exactly the help printed without color, and usage errors SHALL stay plain.

#### Scenario: Styled help pieces
- **WHEN** each of those keys has a style of its own and the help of a command with sub-commands, a required and an optional argument and options with placeholders is formatted with color on
- **THEN** each piece has its key's style, the brackets have the modifier style, and the text without escape sequences equals the plain help

#### Scenario: Enum values
- **WHEN** the help of a command with choice arguments, a choice option and an option whose default is shown as its value is formatted with color on
- **THEN** each choice has the `cliEnum` style and the default the `cliDefault` style, the `|` between choices is plain, and the text without escape sequences equals the plain help

#### Scenario: Styled raw placeholders
- **WHEN** an option declares the raw placeholder `Types` in the `cliDefault` style, and another the raw placeholder `a/b` as a plain string, and the help is formatted with color on
- **THEN** `Types` has the `cliDefault` style, `a/b` has no style, and the text without escape sequences equals the plain help

#### Scenario: Value placeholders
- **WHEN** the help of a command whose option has a raw placeholder standing for the value it takes when not given, such as `--schema-folder`, `--templates-folder` or `--heading` of `tg sync`, is formatted with color on
- **THEN** that raw placeholder (`Types`, `Templates`, `Relations`) has the `cliDefault` style, like a default shown as the option's value

#### Scenario: No unstyled raw placeholders
- **WHEN** the raw placeholders of every command, sub-command and global option of the CLI are read
- **THEN** none holds unstyled text, except those listed as exceptions, each with its reason, and every listed exception still names a raw placeholder that holds unstyled text

#### Scenario: Variadic marks
- **WHEN** the help of a command with the required variadic argument `capability` and the optional variadic argument `scope` with choices `md` and `index` is formatted with color on
- **THEN** `<capability...>` has the `cliPlaceholder` style throughout, the `...` after `md|index` has the `cliModifier` style, and the text without escape sequences equals the plain help

#### Scenario: Topic names
- **WHEN** `cliTopic` has a style of its own and `tg help` with topics declared is formatted with color on
- **THEN** each topic name under `Additional help topics:` and in a topic's `Topic:` line has the `cliTopic` style, `Topic:` the `cliHeading` style, and `<topic>` in the closing line the `cliPlaceholder` style

#### Scenario: Styled descriptions
- **WHEN** a command's summary names a folder and a command, an argument's description a command, an option's description an option and an exit code's description an option, and its help is formatted with color on
- **THEN** each of those pieces has its own key's style, the rest of each text the `cliDescription` style, a description that wraps keeps each word's style, and the text without escape sequences equals the plain help

#### Scenario: Colored help output
- **WHEN** `tg --help`, `tg check --help` and `tg help ontology` run with color on
- **THEN** their output is colored and the text without escape sequences equals the same command with `--no-color`

### Requirement: Styled text
Output that names things SHALL be built as styled text: a sequence of plain runs and pieces, each piece tagged with the style key that names what it is (a command, an option, a path, a wiki link, an edge type, a node type, a property name, a property value, a document element, a section heading, ...), never with escape sequences or concrete colors. The style keys SHALL be one shared registry, used by the help texts of every command and by the findings that core and the CLI build alike. The plain text of styled text SHALL be its runs and pieces joined without styles; layout, JSON, SARIF and output without color SHALL use only that plain text, and rendering with color SHALL wrap each piece in the styles the theme gives its key, so that the colored output with its escape sequences removed is exactly the plain output. A finding SHALL keep its plain `message` and MAY carry the same text as styled pieces, which `--json` leaves out; a renderer given pieces that do not spell the message SHALL print the plain message.

#### Scenario: Styled messages
- **WHEN** a message is built from plain text, an edge type, a property name and a wiki link, and is rendered once with a palette that styles those keys and once with color off
- **THEN** the edge type and the property name have their keys' styles and the link the `wikiLink` style, the pieces' plain text equals the message, the uncolored rendering is the message itself, and pieces that do not spell the message are ignored for the plain message

### Requirement: Docs folder
The system SHALL read a project's documentation from `lat.md/` when that folder exists and from `tg.md/` otherwise, for every command, hook and MCP tool. Section ids SHALL start with the folder's name, the root index file SHALL be named after the folder (`lat.md/lat.md` or `tg.md/tg.md`), files under the docs folder SHALL NOT be scanned as source code, and messages SHALL name the folder in use.

#### Scenario: tg.md sections
- **WHEN** a project has `tg.md/tg.md` and `tg.md/auth.md` with a `## Login` heading and no `lat.md/`
- **THEN** `tg section auth#Login` prints the section with id `tg.md/auth#Auth#Login` and `tg check` reports no missing index

#### Scenario: lat.md wins
- **WHEN** a project has both `lat.md/` and `tg.md/`
- **THEN** every command reads `lat.md/` and ignores `tg.md/`

### Requirement: Typed edges in docs
A typed edge line in a section of the docs folder, of the form `type:: [[target]] {props}` with an optional `+` or `-` sign prefix, list marker and property block, SHALL become an edge of that type, sign and properties in the section graph, from the deepest section containing the line to the resolved target: a section, an OpenSpec requirement or scenario, or a code node in the graph. It SHALL replace the plain `references` edge from that section to the same target. Lines in code fences and links that do not resolve SHALL add no typed edge. The line SHALL remain an ordinary wiki link for `tg check`.

#### Scenario: Decision motivated by a constraint
- **WHEN** a section of `decisions.md` contains `- motivated_by:: [[constraints#GDPR]] {since: 2}`
- **THEN** `tg cypher "MATCH (d)-[r:motivated_by]->(c) RETURN d.title, c.title, r.since"` returns that pair with `since` 2, and no `references` edge joins them

#### Scenario: Negative edge to a requirement
- **WHEN** a section contains `- -contradicts:: [[openspec:auth#Token expiry]] {ticket: "PLAT-481"}`
- **THEN** the section graph has a `contradicts` edge with sign -1 and property `ticket` to that requirement

#### Scenario: Code fence ignored
- **WHEN** a typed edge line appears inside a fenced code block of a section
- **THEN** no typed edge is added for it

### Requirement: Ontology listing
`tg ontology [--schema-folder Types] [--ignore missing-ontology] [--json]` SHALL list the types and edge types declared by the schema notes directly in the schema folder of the project root (`Types/` by default): for each type its properties with kind, allowed values, default and whether required, its allowed edges with target types, and the declaring note; for each edge type its source and target types, properties and declaring note. Before the types it SHALL list every schema note it read, with how many types and edge types each declares, and its header SHALL count the schema notes as well as the types and edge types; `--json` SHALL give the same list as `files`, in the shape `tg ontology files --json` prints. With no schema notes, because the folder is missing or no markdown note directly inside it has frontmatter that parses as a YAML mapping, it SHALL print the "No ontology declared" message of [[openspec:tg-cli#Schema folder required]] to stderr, write nothing to stdout even with `--json`, and exit 2. With `--ignore missing-ontology`, or when the schema notes declare nothing, it SHALL say that no types or edge types are declared and exit 0. The same listing SHALL be available to MCP clients as the `tg_ontology` tool, which reports a missing ontology as an error.

#### Scenario: Code ontology listed
- **WHEN** `tg ontology --json` runs in a project set up by `tg init`
- **THEN** it lists six types including `Decision` with property `status` and eleven edge types including `motivated_by` from `Decision` to `Constraint`, `Concept` and `Decision`

#### Scenario: Schema files listed
- **WHEN** `tg ontology` runs with three schema notes in `Types/`, one of which declares only an edge type
- **THEN** its header reads `3 schema files`, and under `Schema files` each note is listed with its counts, such as `Types/links.md (0 types, 1 edge type)`

#### Scenario: No ontology
- **WHEN** `tg ontology` runs in a project without a `Types/` folder, or whose only note in `Types/` has frontmatter that is not valid YAML
- **THEN** stderr says that no ontology is declared and names `tg init`, stdout is empty, and the exit code is 2

#### Scenario: Listing without an ontology on purpose
- **WHEN** `tg ontology --ignore missing-ontology` runs without schema notes
- **THEN** it says that no types or edge types are declared in `Types/` and exits 0

### Requirement: Ontology schema files
`tg ontology files` `[--schema-folder Types] [--plain | --json]` SHALL list the schema notes directly in the schema folder in file name order and SHALL NOT need a `lat.md/` folder. By default it SHALL print one note per line as its path relative to the project root followed by how many types and edge types it declares, in the form `Types/core-types.md (0 types, 3 edge types)`, and with no schema notes SHALL say so; this default text is for people and MAY change. With `--plain` it SHALL print only each note's relative path, one per line, and nothing else, not even when there are no schema notes, under the rules of plain output. With `--json` it SHALL print a JSON array, indented for reading, of one object per note with `relativePath`, `types` (the names of the types it declares) and `edgeTypes` (the names of the edge types it declares); `tg ontology --json` SHALL give the same array as `files`. Given both `--plain` and `--json` it SHALL exit 2. It SHALL exit 0 otherwise.

#### Scenario: Schema files printed
- **WHEN** `tg ontology files` runs with three schema notes in `Types/`, one of which declares only an edge type
- **THEN** it prints exactly three lines, such as `Types/links.md (0 types, 1 edge type)`, with no header, and exits 0

#### Scenario: Plain schema file paths
- **WHEN** `tg ontology files --plain` runs with the schema notes `Types/code-types.md` and `Types/links.md`
- **THEN** stdout is exactly `Types/code-types.md\nTypes/links.md\n`

#### Scenario: Schema files as JSON
- **WHEN** `tg ontology files --json` runs and `Types/links.md` declares only the edge type `cites`
- **THEN** stdout is an indented JSON array whose entry for that note is `{"relativePath": "Types/links.md", "types": [], "edgeTypes": ["cites"]}`

#### Scenario: No schema notes
- **WHEN** `tg ontology files` runs in a project without a `Types/` folder
- **THEN** it reports that there are no schema notes and exits 0, and with `--plain` prints nothing and exits 0

### Requirement: Ontology type and edge type names
`tg ontology types` SHALL list the names of the declared types, and `tg ontology edgeTypes` (also `tg ontology edgetypes`) the names of the declared edge types, one name per line in declaration order, with `[--schema-folder Types] [--plain | --json]`, and SHALL NOT need a `lat.md/` folder. By default the names MAY be styled and, with none declared, it SHALL say so. With `--plain` it SHALL print only the names, one per line, and nothing when none are declared, under the rules of plain output. With `--json` it SHALL print, indented, the `types` or `edgeTypes` array of `tg ontology --json` unchanged. Given both `--plain` and `--json` it SHALL exit 2; it SHALL exit 0 otherwise. Help SHALL show each command once, with its aliases.

#### Scenario: Edge type names listed
- **WHEN** `tg ontology edgetypes --plain` runs and the ontology declares `motivated_by` and then `supersedes`
- **THEN** stdout is exactly `motivated_by\nsupersedes\n`, the same as `tg ontology edgeTypes`

#### Scenario: Names as JSON
- **WHEN** `tg ontology types --json` runs
- **THEN** stdout is the `types` array of `tg ontology --json`

### Requirement: Schema is an alias of ontology
In this project "ontology" and "schema" name the same thing, the types and edge types declared by the schema notes, so the CLI SHALL offer one command for both: `tg ontology` SHALL have the sub-commands `export` and `import` that exchange the ontology with RDF tools as SHACL or OWL (see the shacl-interop, owl-export and owl-import specs), and `schema` SHALL be an alias of `ontology`, so that `tg schema`, `tg schema check`, `tg schema export` and `tg schema import` run `tg ontology`, `tg ontology check`, `tg ontology export` and `tg ontology import`. Help and usage errors SHALL name the command `ontology`.

#### Scenario: Schema alias
- **WHEN** `tg schema --json`, `tg schema check --json` and `tg schema export a.ttl` run in a project with an ontology
- **THEN** they print what `tg ontology --json` and `tg ontology check --json` print and write the same Turtle as `tg ontology export b.ttl`, and `tg help aliases` lists `schema` as standing for `tg ontology`

### Requirement: Ontology check
`tg ontology check [--schema-folder Types] [--only code[,...]] [--ignore code[,...]] [--json]` SHALL report every typed edge in docs and in code annotations whose type the ontology does not declare, with the closest declared name as a suggestion; every edge whose source or target carries types and none of them is allowed by the edge type's `from` or `to`; every edge property the edge type does not declare or whose value is outside its allowed values; every `unknown-type` in the schema notes; and every doc file typed with a type the ontology does not declare, once per file and type, with the closest declared name as a suggestion. `references`, `contains` and edges written by `@lat:` comments SHALL NOT be reported. With no schema notes, as [[openspec:tg-cli#Ontology listing]] defines them, it SHALL report a `missing-ontology` finding first, on the schema folder with no line, with the "No ontology declared" message. Every finding SHALL carry its code (`kind` in `--json`), and `--only` and `--ignore` SHALL select findings by comma-separated codes as they do in `tg validate`. When `--only` hides the `missing-ontology` finding and `--ignore` does not name it, the check SHALL print a warning to stderr that says no ontology is declared and how to report the finding (`--only` with `missing-ontology` added) or skip it (`--ignore missing-ontology`). It SHALL exit 0 when it reports no finding and 1 when it reports one.

#### Scenario: Unknown edge name
- **WHEN** a doc section contains `- motivatedBy:: [[constraints#GDPR]]`
- **THEN** `tg ontology check` reports `motivatedBy` as undeclared, suggests `motivated_by`, and exits 1

#### Scenario: Wrong endpoint type
- **WHEN** a section of a file typed `Concept` contains `- supersedes:: [[decisions#Old cache]]`
- **THEN** the check reports that `supersedes` does not allow a `Concept` source

#### Scenario: Clean ontology use
- **WHEN** every typed edge uses a declared type with allowed endpoints and properties
- **THEN** the check prints that the edges agree with the ontology and exits 0

#### Scenario: Unknown type
- **WHEN** a doc file is typed `Constriant` and the ontology declares `Constraint`, or an edge type's `to` names the undeclared `Decison`
- **THEN** the check reports each as an unknown type, suggests `Constraint` for the doc, and exits 1

#### Scenario: Check without an ontology
- **WHEN** `tg ontology check` runs in a project without schema notes
- **THEN** it reports a `missing-ontology` finding on `Types` with the "No ontology declared" message and exits 1; with `--ignore missing-ontology` it says that no types or edge types are declared and exits 0

#### Scenario: Selecting findings by code
- **WHEN** a doc writes an undeclared edge and a doc file is typed with an undeclared type, and the check runs with `--only unknown-edge` or `--ignore unknown-edge`
- **THEN** `--only` reports only the `unknown-edge` finding and `--ignore` only the `unknown-type` finding

#### Scenario: --only hides a missing ontology
- **WHEN** `tg ontology check --only unknown-edge` runs without schema notes
- **THEN** stderr warns that no ontology is declared and suggests `--only unknown-edge,missing-ontology` and `--ignore missing-ontology`, no finding is reported, and the exit code is 0; with `--ignore missing-ontology` added there is no warning

### Requirement: Schema folder
Every `tg` command that reads or writes the project ontology (`ontology`, `ontology check`, `ontology export`, `ontology import`, `cypher`, `validate`, `migrate`, `init` and `upgrade`) SHALL take `--schema-folder <dir>`. Without the flag it SHALL use `schemaFolder` from the project's `.tg/config.json` (the `--vault` folder for `validate`, `ontology export` and `ontology import`), else `Types/`. The value SHALL name a folder below the project root: an absolute path, a `..` segment or the root itself SHALL be a usage error with exit 2 for the flag, and reported as a config error for the key, which then falls back to `Types/`. A broken `schemaFolder` SHALL NOT discard the config's `notes` globs.

#### Scenario: Flag over config over default
- **WHEN** `.tg/config.json` holds `{"schemaFolder": "./Ontology/"}`
- **THEN** commands read `Ontology/`, `--schema-folder Schemas` makes them read `Schemas/`, and in a project without the key they read `Types/`

#### Scenario: Every reading command
- **WHEN** the schema notes sit in `Ontology/` and the config names it
- **THEN** `tg ontology` lists them, `tg cypher` turns a declared element into a node of its type, `tg validate` and `tg ontology export` read them, and `tg migrate` chooses relations from them

#### Scenario: Folder outside the project
- **WHEN** any of these commands gets `--schema-folder ../up`
- **THEN** it prints `--schema-folder must stay inside the project` and exits 2

### Requirement: Templates folder
`tg init`, `tg upgrade`, `tg migrate` and `tg gen`, the commands that write or print the code ontology, SHALL take `--templates-folder <dir>` for the folder of the type template notes. Without the flag they SHALL use `templatesFolder` from the project's `.tg/config.json`, else `Templates/`. The value SHALL be checked like a schema folder: a folder below the project root, else a usage error with exit 2 for the flag or a config error for the key, which then falls back to `Templates/`. `tg init`, `tg upgrade` and `tg migrate` SHALL refuse with exit 2 a templates folder equal to the schema folder, where every note declares a type.

#### Scenario: Templates flag over config over default
- **WHEN** `.tg/config.json` holds `{"templatesFolder": "Blueprints"}`
- **THEN** `tg gen ontology-schema.md` links `[[Blueprints/Decision]]`, `--templates-folder Stencils` makes it link `[[Stencils/Decision]]`, and in a project without the key it links `[[Templates/Decision]]`

#### Scenario: Templates folder clashes with the schema folder
- **WHEN** `tg init` gets `--templates-folder Types` in a project whose schema folder is `Types/`, or `--templates-folder ../up`
- **THEN** it reports the problem and exits 2 without writing anything

### Requirement: Schema folder required
Every command that builds the graph from the ontology or exports it (`tg cypher`, the MCP tool `tg_cypher`, and `tg ontology export`) SHALL stop before any other work when its schema folder (the folder [[openspec:tg-cli#Schema folder]] resolves: `--schema-folder`, else `schemaFolder` in `.tg/config.json`, else `Types/`) gives no schema notes, because it is missing, is not a directory or holds no schema note: a markdown note directly inside it whose frontmatter parses as a YAML mapping. It SHALL print the "No ontology declared" message of `tg ontology` (`No ontology declared: Types/ has no schema notes. Run tg init to install one of the packaged ontologies, or add schema notes to Types/.`) to stderr, write nothing to stdout even with `--json`, and exit 2. When the folder holds markdown notes but none of them is a schema note, the message SHALL say so instead of that wording, count the notes and name the first three with the reason each is no schema note (no frontmatter, empty frontmatter, frontmatter that is not valid YAML or not a YAML mapping), for example `No ontology declared: Types/ has one markdown note, but it is not a schema note: README.md has no frontmatter. A schema note declares its types in YAML frontmatter: fix the notes meant as schema notes, or run tg init to install one of the packaged ontologies.` `tg cypher` SHALL also take `--ignore missing-ontology` to carry on without schema notes; `tg ontology export` SHALL NOT, since without schema notes there is nothing to export. `tg ontology` and `tg ontology check` SHALL fail without schema notes as [[openspec:tg-cli#Ontology listing]] and [[openspec:tg-cli#Ontology check]] describe, and `tg schema import` SHALL be exempt, since it creates the folder.

#### Scenario: Missing schema folder
- **WHEN** `tg cypher` or `tg ontology export` runs where there is no `Types/` folder
- **THEN** stderr says `No ontology declared: Types/ has no schema notes` and names `tg init`, and the exit code is 2

#### Scenario: Schema folder without schema notes
- **WHEN** `Types/` exists but holds no `*.md` file directly inside it
- **THEN** the same message is printed and the exit code is 2

#### Scenario: Markdown notes that are no schema notes
- **WHEN** `Types/` holds only `broken.md`, whose frontmatter is not valid YAML, and `plain.md`, which has none
- **THEN** stderr says that `Types/` has 2 markdown notes but none of them is a schema note, names `broken.md` and `plain.md` with their reasons, and the exit code is 2

#### Scenario: Ignore a missing ontology
- **WHEN** `tg cypher --ignore missing-ontology` runs without schema notes
- **THEN** cypher runs the query on a graph without types; `tg ontology export` rejects `--ignore` as an unknown option

### Requirement: Parser options from the project config
`tg validate` and `tg sync` SHALL take `--[no-]frontmatter-edges`, an optional-bool option. Without either form they SHALL use `parser.frontmatterEdges` from the `.tg/config.json` of the `--vault` folder, else read no frontmatter links as edges. A `parser` that is not an object, or a `frontmatterEdges` that is not a boolean, SHALL be reported as a config error and fall back to off, without discarding the config's other keys. `tg sync --placement frontmatter` SHALL read frontmatter links as edges whatever the option and the config say.

#### Scenario: Flag over config over default
- **WHEN** the vault's `.tg/config.json` holds `{"parser": {"frontmatterEdges": true}}` and a note's frontmatter links to a note of the wrong type
- **THEN** `tg validate` reports the link, `tg validate --no-frontmatter-edges` does not, and in a vault without the key only `--frontmatter-edges` reports it

### Requirement: Sync options from the project config
The `parser` object of `.tg/config.json` SHALL hold only options for how notes are read into the graph, and the `sync` object options for the commands that rewrite notes to keep them consistent with each other. `tg sync` SHALL take `--placement`, `--heading`, `--property-winner` and `--deletion-winner`, when not given, from `placement`, `heading`, `propertyWinner` and `deletionWinner` in `sync.inverseEdges`, else use `heading`, `Relations`, `declared` and `keep`. A key with a value the option would refuse, a blank heading, or a `sync` or `inverseEdges` that is not an object SHALL be reported as a config error and fall back to the default. Writing on save is an editor setting and SHALL NOT be read from the config.

#### Scenario: Inverse edge options from the config
- **WHEN** the vault's config holds `{"sync": {"inverseEdges": {"heading": "Links", "deletionWinner": "declared"}}}`
- **THEN** `tg sync --write` writes missing ends under `## Links` and removes lone ends written with the inverse name, while `--deletion-winner keep` completes them instead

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
The CLI SHALL leave out of `notes` and `code` the files that a `.gitignore` in the project ignores, unless `useGitignore` of that setting is `false`, and the files matched by its `exclude` entries, even when `include` names them. An `exclude` entry SHALL be a pattern with the meaning it has in the root `.gitignore`, also with `{a,b}`; one that matches a folder SHALL hold for everything below it, one starting with `!` SHALL bring files back, also ignored ones, and the last match SHALL win. Without `exclude`, dot files and folders at any depth SHALL be left out of both settings, and `lat.md/`, `tg.md/`, Markdown and AsciiDoc files also out of `code`; an `exclude` SHALL replace these defaults. `.git` and `node_modules` at any depth and `.tg` at the root SHALL be left out unless an entry is `!.git`, `!.tg` or `!node_modules`.

#### Scenario: Default excludes
- **WHEN** `code` is `["**", ".claude", "dist", "README.md"]` and annotations stand in `src/a.ts`, `.claude/hook.mjs`, `src/nested/.claude/h.js`, `README.md` and the ignored `dist/out.js`
- **THEN** only `src/a.ts` is scanned

#### Scenario: Nested dot files by default
- **WHEN** the config has no `code` and annotations stand in `packages/a/.storybook/main.ts` and `packages/a/.tg/x.js`
- **THEN** neither is scanned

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

### Requirement: MDX notes
The CLI SHALL read an `.mdx` file as a note when a `notes` entry that ends in `.mdx` matches it; a folder or another glob SHALL NOT add it, and a `!` entry of any form SHALL take it out. It SHALL be read as a Markdown note is: one node per file, with its frontmatter, sections, links and typed edge lines, in every command that reads notes. `.mdx` files in the docs folder SHALL NOT be read as sections.

#### Scenario: MDX page is a note
- **WHEN** `notes` lists `docs/**/*.{md,mdx}` and `docs/setup.mdx` has `type: Guide`, a heading and the line `- explains:: [[limits]]`
- **THEN** `tg cypher` returns the page as a `Guide` with its `explains` edge, and `tg section`, `tg locate` and `tg search` find its section

#### Scenario: MDX needs its own entry
- **WHEN** `notes` is `["docs/**"]`, and then `["docs/**/*.{adoc,md,mdx}"]`
- **THEN** the first reads the `.md` and `.adoc` files below `docs/`, and only the second reads the `.mdx` files too

#### Scenario: MDX in the docs folder
- **WHEN** an `.mdx` file stands in the docs folder
- **THEN** `tg check` reports it as not Markdown

#### Scenario: MDX page with code annotations
- **WHEN** an `.mdx` file holds `{/* @tg: implements:: [[openspec:auth#Login]] */}`, whether or not it is a note
- **THEN** the annotation is read as in any code file, and a `{/* @tg: {audience: admins} */}` comment is reported as no broken edge

### Requirement: Links to MDX notes
A link without an extension SHALL find an `.mdx` note; when `.md` and `.mdx` notes of that name exist in one folder, a wiki link SHALL be ambiguous. A link that ends in `.md` SHALL find the `.mdx` note of that name when no `.md` note matches.

#### Scenario: Links reach an MDX page
- **WHEN** a note links `[[setup]]`, `[Setup](./setup)` or `[Setup](./setup.mdx)` and only `docs/setup.mdx` matches
- **THEN** each link ends at `docs/setup.mdx`

#### Scenario: Same name as Markdown and MDX
- **WHEN** `docs/setup.md` and `docs/setup.mdx` both exist and a note links `[[setup]]`
- **THEN** `tg check` reports the ambiguous link, and `[[setup.mdx]]` ends at the MDX page

### Requirement: MDX syntax in notes
The CLI SHALL leave ESM blocks, JSX tags with their attributes, and expressions out of what it reads from an `.mdx` note, so that none of them makes a heading, an edge, a link or a property, and SHALL report findings at the line in the file. Markdown between JSX tags SHALL be read at any indentation.

#### Scenario: JavaScript makes no findings
- **WHEN** an MDX page holds heading-like, link-like and edge-like text in an `export`, a multi-line JSX attribute, an expression and a comment
- **THEN** the page has no section, link or edge from them

#### Scenario: Markdown inside components
- **WHEN** a heading and an edge line stand indented between `<TabItem>` and `</TabItem>`
- **THEN** the heading is a section and the edge line an edge, at their lines in the file

### Requirement: Edge properties and comments in MDX notes
A property block after an edge SHALL be read when its braces are escaped as `\{` and `\}`; when they are not, the edge SHALL be read without properties and `tg check` SHALL warn. A `{/* @tg: … */}` comment SHALL be read as the HTML comment `<!-- @tg: … -->` is read in a Markdown note. An edge in such a comment SHALL be in the graph once, also when the page is scanned for code annotations.

#### Scenario: Escaped property block
- **WHEN** an MDX page has `- explains:: [[limits]] \{since: "2.3"\}`
- **THEN** the edge has the property `since` with the value `2.3`

#### Scenario: Unescaped property block
- **WHEN** an MDX page has `- explains:: [[limits]] {since: "2.3"}`
- **THEN** the edge has no properties and `tg check` warns at that line how to write them

#### Scenario: MDX comment form
- **WHEN** an MDX page has `{/* @tg: {audience: admins} */}`
- **THEN** its readers get `<!-- @tg: {audience: admins} -->` on the same line, and other MDX comments are left out

#### Scenario: Edge in a comment
- **WHEN** an MDX note has `{/* @tg: explains:: [[limits]] */}`
- **THEN** `tg cypher` has one such edge, with and without `--code`, and `tg check` reports a missing target once
