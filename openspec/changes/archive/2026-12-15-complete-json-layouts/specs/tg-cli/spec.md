## MODIFIED Requirements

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
