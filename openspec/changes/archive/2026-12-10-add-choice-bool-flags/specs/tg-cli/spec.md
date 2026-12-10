## MODIFIED Requirements

### Requirement: Help, version and usage errors
The CLI SHALL print its version with `--version` or `-V`, general usage with `--help` or `-h`, a command's usage and options with `tg <command> --help` or `tg help <command>`, and SHALL exit 2 naming the problem for an unknown command, an unknown option or an option missing its value. In help, an option SHALL be labeled `--name` when it takes no value, an optional bool option `--[no-]name`, and an option whose value is optional `--name[=` followed by its placeholder in angle brackets when it declares one, else its choices joined with `|`, and `]`; a string or choice option SHALL add its raw placeholder as is when it declares one, else its placeholder in angle brackets when it declares one, else its choices joined with `|` without brackets, else its default as is, else `<value>`, followed by `[,...]` (with its separator) when several values may be given in one; names that share one declaration SHALL share a line, single-letter names first as `-x`; and a command's own declaration of a global option SHALL replace the global one in its help. Descriptions, and the command summaries of the general usage, SHALL wrap at 80 columns, continuing under the description column, and a label wider than 30 characters SHALL stand on its own line with its description below. In the general usage the global options and the commands SHALL share one description column. A command's help SHALL list its sub-commands and its positional arguments before its options, an argument labeled `<name>` when required, else `[name]`, with its placeholder in place of the name, an argument with a raw placeholder labeled by it as is, an argument with choices and no placeholder labeled by its choices joined with `|`, bare when required, else in square brackets, `...` after a variadic one and its default added to the description; `tg help` and `--help` SHALL follow sub-command names to the sub-command's help. An option declared deprecated SHALL still be accepted, SHALL be listed under `Deprecated options:` after the command's options, or under `Deprecated global options:` after the global options when it is a global one, and SHALL be left out of usage lines. A command's usage lines SHALL be generated from its declarations: one for the command when it has no sub-commands or also runs without one, then one per sub-command, each giving the path, the argument labels and every option of the command, in brackets unless required, aliases joined with `|`; usage errors SHALL print the same lines.

#### Scenario: Unknown command
- **WHEN** `tg frobnicate` runs
- **THEN** stderr names the unknown command and suggests `tg --help`, and the exit code is 2

#### Scenario: Command options
- **WHEN** `tg search --help` or `tg help search` runs
- **THEN** stdout shows the command's summary and usage, each of its options with a description, then the global options, in the layout of `tg --help`, and the exit code is 0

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

#### Scenario: Wrapped command summaries
- **WHEN** a command's summary would run past 80 columns in the general usage
- **THEN** it wraps at word boundaries, each continuation line indented to the summary column, and no line is wider than 80 columns

#### Scenario: Wrapped option help
- **WHEN** an option's label is wider than 30 characters, or its description would run past 80 columns
- **THEN** the label stands on a line of its own with its description starting on the next line under the description column, descriptions wrap at word boundaries under that column, and the column is as wide as the widest label that fits

#### Scenario: Argument labels in help
- **WHEN** a command declares a required variadic argument `query`, an optional argument `dir` with default `.`, a required argument `out` with placeholder `out.ttl`, an optional argument `scope` with choices `md` and `index`, a required argument `format` with choices `json` and `yaml`, a required argument `path` with raw placeholder `a/b`, an optional argument `where` with raw placeholder `.`, and an optional variadic argument `capability`
- **THEN** its help lists under `Arguments:` the labels `<query...>`, `[dir]` with `(default: .)` after its description, `<out.ttl>`, `[md|index]`, `json|yaml`, `a/b`, `[.]` and `[capability...]`

#### Scenario: Sub-command help
- **WHEN** `tg help schema export` or `tg schema export --help` runs
- **THEN** stdout shows `tg schema export`, its usage, its `<out.ttl>` argument and only the options of `schema export`, while `tg help schema` lists `export` and `import` under `Commands:`

#### Scenario: Deprecated options in help
- **WHEN** `init` declares the option `dry-run` and the deprecated options `write` and `no-ontology`, and the global option `legacy` is deprecated
- **THEN** its help lists `--dry-run` under `Options:`, `--write` and `--no-ontology` under `Deprecated options:` between `Options:` and `Global options:`, and `--legacy` under `Deprecated global options:` after `Global options:`, and its usage line names only `--dry-run`

#### Scenario: Optional bool in help
- **WHEN** a command declares the optional bool option `my-flag`, and the optional bool option `color` with the alias `c`
- **THEN** its usage shows `[--[no-]my-flag] [-c|--[no-]color]` and its options table labels them `--[no-]my-flag` and `-c, --[no-]color`

#### Scenario: Choice-bool in help
- **WHEN** a command declares a choice option `json` whose value is optional, with choices `pretty` and `minify`, and one `out` with placeholder `format`
- **THEN** its usage shows `[--json[=pretty|minify]] [--out[=<format>]]` and its options table labels them `--json[=pretty|minify]` and `--out[=<format>]`

#### Scenario: Usage from declarations
- **WHEN** `search` declares the required variadic argument `query`, the option `limit` with default `5` and the bool option `lexical`
- **THEN** its help shows `Usage: tg search <query...> [--limit 5] [--lexical]`, and `tg help ontology`, which also runs alone, shows a line for `tg ontology` and one per sub-command

#### Scenario: Unknown sub-command help
- **WHEN** `tg help schema frobnicate` runs
- **THEN** stderr names `schema frobnicate` as an unknown command and the exit code is 2, while `tg search frobnicate --help` shows the help of `search`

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
