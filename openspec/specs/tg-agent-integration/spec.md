# tg-agent-integration Specification

## Purpose
Defines how `tg` plugs into coding agents: setup, instruction generation, hooks, an MCP server and skills, without silently editing user files.

## Requirements

### Requirement: Safe init
`tg init` SHALL set up the directory it is given, or the working directory, and never a parent project found above it. It SHALL write the files it plans unless `--dry-run` is given, in which case it SHALL print a diff of every file it would create or change and modify none. `--write` SHALL be accepted and change nothing. Re-running `tg init` SHALL change only what is out of date.

#### Scenario: Dry run
- **WHEN** `tg init --dry-run` runs
- **THEN** a diff is printed and no file is modified

#### Scenario: Writes by default
- **WHEN** `tg init` runs without a terminal in a new project
- **THEN** the planned files are written and listed

#### Scenario: Own folder, not a parent
- **WHEN** `tg init` runs in `~/work/app/` and `~/work/` holds a docs folder
- **THEN** the files are written under `~/work/app/` and nothing under `~/work/` changes

#### Scenario: Idempotent write
- **WHEN** `tg init` runs twice
- **THEN** the second run changes nothing

### Requirement: Migration from lat
The system SHALL detect an existing lat.md instruction block and, only with `--migrate`, replace it with a tg block that uses `tg` command names.

#### Scenario: Existing block detected
- **WHEN** `CLAUDE.md` contains a `lat:begin` block
- **THEN** `tg init` reports it and states how to migrate

#### Scenario: Migration applied
- **WHEN** `tg init --migrate` runs
- **THEN** the lat block is replaced by a tg block and text outside the markers is untouched

### Requirement: Instruction generation
The system SHALL print agent instruction text for `agents.md`, `claude.md` and `cursor-rules.md` with `tg gen`.

#### Scenario: Generate
- **WHEN** `tg gen claude.md` runs
- **THEN** it prints instructions telling the agent to run `tg search` before work and `tg check` after

### Requirement: Agent hooks
The system SHALL handle agent hook events through `tg hook` and SHALL exit 0 even when an internal error occurs, printing a note instead, and SHALL ignore arguments it does not declare rather than refuse them, since exit 2 would block the agent. An event SHALL be handled for the project of `--dir` when it is given, else for the nearest project from the working folder. `tg init` SHALL install hooks for Claude Code only; for Cursor it SHALL write rules and skills, and `tg hook cursor stop` SHALL stay available for users who add it to their Cursor hook configuration themselves. The stop hook SHALL compare the code and docs lines changed since `HEAD` in the project folder only, also when it is a subfolder of the git repository.

#### Scenario: Prompt hook
- **WHEN** a prompt-submit event arrives
- **THEN** the hook output tells the agent to search first and expands any `[[refs]]` in the prompt

#### Scenario: Internal failure
- **WHEN** the project cannot be read
- **THEN** the hook exits 0 with a note and does not block the agent

#### Scenario: Project named with --dir
- **WHEN** `tg hook claude Stop --dir ../app` runs outside `../app`, whose `tg check` fails
- **THEN** the hook asks to fix the errors of `../app`; when `../app` holds no project, it prints a note and exits 0

#### Scenario: Prompt that starts with a dash
- **WHEN** a prompt such as `--watch is broken, see [[auth#Login]]` arrives
- **THEN** its `[[refs]]` are expanded like those of any other prompt, and no word of it is read as an option

#### Scenario: Unexpected argument
- **WHEN** a hook command line carries an extra word, such as `tg hook claude Stop x`
- **THEN** the hook handles the event as without it and exits 0

#### Scenario: Cursor init
- **WHEN** `tg init --agent cursor --write` runs
- **THEN** `.cursor/rules/tg.mdc` and the tg skills under `.cursor/skills/` are written and no Cursor hook configuration is created

#### Scenario: Stop hook in a monorepo
- **WHEN** the project is a subfolder of a git repository, its code and its docs both changed, and so did code in a sibling folder
- **THEN** `tg hook claude Stop` counts the project's docs changes, ignores the sibling folder and prints nothing

### Requirement: MCP server
The system SHALL serve the tools `tg_locate`, `tg_section`, `tg_refs`, `tg_search`, `tg_expand`, `tg_check`, `tg_cypher` and `tg_edges` over stdio MCP with `tg mcp`. Each SHALL share its implementation with the CLI command of the same name and be marked read-only unless it writes files. Text an agent passes to a tool SHALL never be read as an option of that command. The server SHALL report the server name `tg` and the installed CLI version, and SHALL end with exit code 0 when its input ends. Tools added by other capabilities, such as `tg_trace`, SHALL follow the same `tg_` naming. Tools that read the session cache (`tg_sessions_search`, `tg_sessions_show` and `tg_harvest`) SHALL be listed only when sessions are enabled.

#### Scenario: Cypher over docs and code
- **WHEN** an agent calls `tg_cypher` with a query over `Section` and `CodeSymbol` nodes
- **THEN** it receives the same `_type`-tagged result contract as the sidecar

#### Scenario: Text that starts with a dash
- **WHEN** an agent calls `tg_search` with the query `--json output` or `tg_expand` with `--force and [[auth#Login]]`
- **THEN** the words are searched for and the reference is expanded, as for any other text

#### Scenario: Tool names
- **WHEN** an MCP client lists the tools of `tg mcp`
- **THEN** every tool name starts with `tg_` and the list includes `tg_locate`, `tg_section`, `tg_refs`, `tg_search`, `tg_expand`, `tg_check`, `tg_cypher` and `tg_edges`

#### Scenario: End of input
- **WHEN** `tg mcp` reads its requests from a file, or from `/dev/null`
- **THEN** it answers each of them, prints no warning and exits 0

#### Scenario: Write tools marked
- **WHEN** an MCP client lists the tools of `tg mcp`
- **THEN** `tg_record` and `tg_link` are marked not read-only and not destructive, and every other tool is marked read-only

#### Scenario: Session tools gated
- **WHEN** an MCP client lists the tools of `tg mcp` in a project without sessions enabled
- **THEN** none of `tg_sessions_search`, `tg_sessions_show` and `tg_harvest` is listed

### Requirement: Bundled skills
The system SHALL ship eight skills and install all of them with `tg init --write` into the skills folder of every selected agent:
- `tg-docs`: docs maintenance;
- `tg-graph`: graph queries;
- `tg-trace`: OpenSpec traceability;
- `tg-impact`: change impact;
- `tg-audit`: spec audit;
- `tg-migrate`: lat.md to typed graph migration;
- `tg-team`: the team map, covering who owns, knows and decided what;
- `tg-harvest`: proposing intent from past agent sessions.

#### Scenario: Skills installed
- **WHEN** `tg init --write` runs for Claude Code
- **THEN** all eight skills exist under the project's skills directory

### Requirement: Team ontology template
`tg gen team-types.md` SHALL print the team ontology, a schema note declaring the types `Member`, `Team` and `TeamAgent` and the edge types `member_of`, `owns`, `knows_about`, `decided_by`, `proposed_by`, `acts_for` and `hands_off_to`, whose `decided_by` ends only at `Member`. Its type names SHALL NOT be ones another gallery ontology declares, so it composes with OKF's `Person` and the agents ontology's `Agent` through notes with two labels. `tg init` SHALL NOT write it, so a project adds the team map only by choice.

#### Scenario: Team ontology printed
- **WHEN** `tg gen team-types.md` runs
- **THEN** it prints a schema note declaring `Member`, `Team` and `TeamAgent`, and `tg init --write` in a new project writes no `Types/team-types.md`

#### Scenario: Only people decide
- **WHEN** a project saves that output as `Types/team-types.md` and a decision has `decided_by:: [[agents#Bot]]` where `agents.md` is typed `TeamAgent`
- **THEN** `tg ontology check` reports that `decided_by` ends at Member, not TeamAgent, and passes once the edge points at a member

### Requirement: Shared core ontology
`tg init --write` SHALL write the shared core `Types/core-types.md`, the edge types several ontologies share (`contradicts`, `derived_from`, `cites`), identical to the gallery's core and rewritten by later runs, and the code ontology SHALL NOT declare those edge types itself. A `Types/code-types.md` from an earlier version that declares `contradicts` unchanged SHALL lose that declaration to the core on `tg init` or `tg upgrade`; one the project changed SHALL be kept, with a note, and the core then left out.

#### Scenario: Core installed
- **WHEN** `tg init --write` runs in a new project
- **THEN** `Types/core-types.md` equals the gallery core, `Types/code-types.md` declares no `contradicts` edge type, and gallery types with sections labelled from two ontologies pass `tg ontology check`

#### Scenario: Contradicts moves to the core
- **WHEN** `tg upgrade` runs on a project whose `Types/code-types.md` is the 0.29 file
- **THEN** its `contradicts` edge type is removed, `Types/core-types.md` is written, and a `contradicts` declaration with a property of the project's own is kept with a note

### Requirement: Code ontology install
`tg init --write` SHALL install the code ontology guide `lat.md/code-ontology.md`, its schema `Types/code-types.md` and one template note per type under `Templates/`, each only when absent, SHALL link each type to its template, SHALL list the guide in the `lat.md` index so `tg check` stays clean, SHALL note an `ontology/code-types.md` left by an older version, and SHALL skip all of them when the `ontology` part is not selected.

#### Scenario: Types and templates
- **WHEN** `tg init --write` runs in a new project
- **THEN** `Types/code-types.md` declares Decision with `template: "[[Templates/Decision]]"` and `Templates/Decision.md` exists

#### Scenario: Existing ontology kept
- **WHEN** `lat.md/code-ontology.md` exists with local edits and `tg init --write` runs
- **THEN** the file is unchanged

#### Scenario: Opt out
- **WHEN** `tg init --write --no-ontology` runs in a new project
- **THEN** neither `lat.md/code-ontology.md`, `Types/` nor `Templates/` is created

### Requirement: Claude Code registration
For Claude Code, `tg init --write` SHALL register `tg hook claude UserPromptSubmit` and `tg hook claude Stop` in `.claude/settings.json`. When `sessions.enabled` is true in `.tg/config.json`, `tg init --write`, `tg upgrade` and `tg sessions enable` SHALL also register `tg hook claude SessionEnd` and `tg hook claude SessionStart`. `tg init --write` SHALL register an MCP server `tg` (`tg mcp`) in `.mcp.json`. Every other setting, hook and server SHALL be preserved, and with `--migrate` the `lat` MCP server SHALL be removed.

#### Scenario: Other servers kept
- **WHEN** `.mcp.json` already defines a server `github` and `tg init --write` runs
- **THEN** `.mcp.json` defines both `github` and `tg`

#### Scenario: Session hook only when enabled
- **WHEN** `tg init --write` runs in a project without `sessions.enabled`
- **THEN** `.claude/settings.json` has no `SessionEnd` entry for `tg`

#### Scenario: Session hook when enabled
- **WHEN** `tg upgrade` runs in a project with `sessions.enabled: true`
- **THEN** `.claude/settings.json` has a `SessionEnd` entry running `tg hook claude SessionEnd` and a `SessionStart` entry running `tg hook claude SessionStart`

### Requirement: Prompt hook stays offline
The prompt-submit hook SHALL search the project lexically only and SHALL NOT call an embedding provider or any other network service, even when one is configured.

#### Scenario: Provider configured
- **WHEN** `TG_EMBED_PROVIDER=openai` is set and a prompt-submit event arrives
- **THEN** the hook output includes lexical search hits and no network request is made

### Requirement: OpenSpec skill patching
When OpenSpec skills exist in a selected agent's skills folder, or OpenSpec commands for Claude Code exist, `tg init` SHALL append to each propose, apply, archive and explore skill or command a block bounded by `<!-- tg:begin -->` and `<!-- tg:end -->` with the `tg` steps for that stage, SHALL replace only that block on later runs, SHALL leave every other OpenSpec file and all text outside the block unchanged, and SHALL skip patching with `--no-openspec`.

#### Scenario: Skills patched
- **WHEN** `.claude/skills/openspec-apply-change/SKILL.md` and `.claude/commands/opsx/apply.md` exist and `tg init --write` runs
- **THEN** both end with a tg block that tells the agent to annotate code with `implements` and tests with `verifies`, and their original text is unchanged

#### Scenario: Other agent's OpenSpec skill
- **WHEN** `.cursor/skills/openspec-apply-change/SKILL.md` exists and `tg init --agent cursor --write` runs
- **THEN** that skill ends with the tg block

#### Scenario: Re-run is stable
- **WHEN** `tg init --write` runs a second time
- **THEN** each patched file still holds exactly one tg block and no change is reported

#### Scenario: Regenerated skill
- **WHEN** OpenSpec regenerates a patched skill without the block and `tg init --write` runs again
- **THEN** the block is appended again

#### Scenario: Opt out
- **WHEN** `tg init --write --no-openspec` runs
- **THEN** no OpenSpec file changes

### Requirement: Skills-only init
`tg init --skills-only` SHALL set up only the `skills` and `openspec` parts for the selected agents, leaving instruction files, hooks, MCP configuration, `lat.md/` and the ontology untouched.

#### Scenario: Existing lat.md project
- **WHEN** a project with a lat.md instruction block runs `tg init --skills-only --write`
- **THEN** only files under `.claude/skills/` and `.claude/commands/` change

### Requirement: Skill text available
`tg gen` SHALL print every bundled skill and every OpenSpec patch block by name.

#### Scenario: Print a patch
- **WHEN** `tg gen openspec-apply.md` runs
- **THEN** it prints the block that `tg init` appends to the apply skill

### Requirement: Agent selection
`tg init` SHALL set up one or more coding agents chosen from `claude`, `codex`, `cursor`, `github-copilot`, `opencode`, `kilocode`, `pi`, `oh-my-pi` and `agents`, given as a comma-separated `--agent` list, and SHALL exit with an error for an unknown id. Without `--agent`, in an interactive setup it SHALL show a checklist of every agent with the detected ones ticked. Otherwise it SHALL use the detected agents, or `claude` when none is detected.

#### Scenario: Several agents
- **WHEN** `tg init --agent claude,codex --write` runs
- **THEN** both Claude Code and Codex are set up

#### Scenario: Checklist in a terminal
- **WHEN** `tg init` runs in a terminal without `--agent` in a project with a `.cursor` folder
- **THEN** it shows the agents with Cursor ticked and sets up the agents left ticked

#### Scenario: No terminal
- **WHEN** `tg init --json` runs without `--agent` in a project with no agent files
- **THEN** it asks nothing and sets up Claude Code

#### Scenario: Unknown agent
- **WHEN** `tg init --agent vim` runs
- **THEN** it exits with an error naming the accepted ids and writes nothing

### Requirement: Setup parts
`tg init` SHALL set up any of six parts:
- `instructions`: the tg block in `CLAUDE.md` or `AGENTS.md`, or Cursor's rules file.
- `hooks`: Claude Code hooks and the `tg` MCP server.
- `skills`.
- `specs`: the spec framework step, framework skill patches, OpenSpec config rules and framework scaffolds; `openspec` is accepted as an older name for it.
- `ontology`.
- `roles`: default roles in `.tg/config.json` and their agent files, see Default roles.

`--only` and `--skip` SHALL take comma-separated part names. `--no-ontology` and `--no-openspec` SHALL skip the `ontology` and `specs` parts. `--skills-only` SHALL mean `skills` and `specs`. Without any of these flags, an interactive setup SHALL show a checklist of the parts with all ticked; otherwise every part SHALL be set up. An unknown part name SHALL be an error. When the chosen parts have no file for the chosen agents, the output SHALL say so instead of reporting the project as already set up.

#### Scenario: Only the OpenSpec config
- **WHEN** a project has `openspec/config.yaml` and `tg init --only openspec --write` runs
- **THEN** only OpenSpec files change and `CLAUDE.md` and `AGENTS.md` are not created

#### Scenario: Nothing for the agent
- **WHEN** `tg init --agent cursor --only hooks` runs in an empty folder
- **THEN** it says that the chosen parts write nothing for Cursor, does not say that the folder is already set up, and exits 0

#### Scenario: Skip instructions
- **WHEN** `tg init --skip instructions --write` runs
- **THEN** no `CLAUDE.md` or `AGENTS.md` is created and the skills are installed

#### Scenario: Parts checklist
- **WHEN** an interactive `tg init` runs in a project without `openspec/`
- **THEN** the parts checklist shows every part ticked, including `specs`

### Requirement: Default roles
The `roles` part of `tg init` SHALL offer the default roles `reviewer`, `security` and `qa`, declare the chosen ones in `.tg/config.json` and, when Claude Code is set up, write the agent file of each.
- **Choice:** `--roles` takes comma-separated names or `none`, and an unknown name SHALL be an error. Without it an interactive run SHALL show a checklist of the default roles the project does not declare, ticked only when the config has no `roles`. Any other run SHALL add all of them when the config has no `roles`, and none otherwise.
- **Kept:** a declared role SHALL never be changed, and its agent file SHALL follow the project's own definition. An agent file that tg did not generate or that was edited SHALL be kept, with a note. A config that cannot be read SHALL be left as it is, with a note.
- **Ontology:** the roles SHALL be added only when the project has, or the same run installs, the code ontology's types and edge they query.

#### Scenario: New project
- **WHEN** `tg init --agent claude` runs in an empty project
- **THEN** the three roles are declared, each has `.claude/agents/tg-<name>.md`, and `tg ontology check` passes

#### Scenario: Own roles kept
- **WHEN** a project declares its own `reviewer` and `tg init` runs, then `tg init --roles reviewer,qa`
- **THEN** the first run adds no role, and the second adds only `qa` and writes the agent of the project's `reviewer`

#### Scenario: Roles checklist
- **WHEN** an interactive `tg init` runs in a project without roles, only `qa` stays ticked, and it runs again
- **THEN** the first checklist has all three ticked and the second offers `reviewer` and `security` unticked

#### Scenario: Left out
- **WHEN** `tg init` runs with `--roles none`, with `--skip roles`, or without the code ontology
- **THEN** no role is declared and no agent file is written

#### Scenario: Files of the project kept
- **WHEN** `.claude/agents/tg-qa.md` was written by hand, or `.tg/config.json` is not valid JSON
- **THEN** that file is left as it is and a note says so

### Requirement: Integrations
`tg init` SHALL fit the generated instructions, skills, spec framework steps and OpenSpec config rules to other tools the project uses, chosen with `--integrations` (comma-separated ids, or `none`). The `lat` integration SHALL make them ask for `lat check` wherever they ask for `tg check`. Without the flag, an interactive setup that writes instructions, skills or spec steps SHALL show an integrations checklist after the spec frameworks, with the integrations the project's generated files already use ticked; otherwise those integrations SHALL be used, which is none for a new project. An unknown integration SHALL be an error. With no integration, no generated file SHALL ask for `lat check`. `tg upgrade`, `tg gen` and the agent hooks SHALL follow the integrations the generated instructions and skills record, and `tg gen` SHALL also take `--integrations`. The templates SHALL mark the text an integration adds as `{{if:lat-integration}}...{{end}}`, with an optional `{{else}}` text for its absence.

#### Scenario: No integration by default
- **WHEN** `tg init --yes` runs in a project with an OpenSpec skill and `openspec/config.yaml`
- **THEN** no generated file asks for `lat check`; with `--integrations lat` `CLAUDE.md`, the tg skills, the OpenSpec block and rules do, a re-run keeps them, `--integrations none` takes them out and `--integrations nope` exits with an error

#### Scenario: Conditional sections
- **WHEN** a bundled template holds `{{if:lat-integration}}...{{end}}` or `{{if:lat-integration}}...{{else}}...{{end}}`
- **THEN** the first text is kept only with the `lat` integration, the `{{else}}` text only without it, a line holding only a marker is removed, and an unknown condition, a stray marker or a nested condition is an error

#### Scenario: Integrations checklist
- **WHEN** an interactive `tg init` runs
- **THEN** an integrations checklist offers `lat` unticked, not as a part, and ticking it adds `lat check` to the generated files; once they ask for it, `lat` is offered ticked

#### Scenario: Choice kept
- **WHEN** `tg upgrade` or a hook runs in a project set up with or without the `lat` integration
- **THEN** upgraded files and hook messages ask for `lat check` exactly when the setup did

### Requirement: Interactive setup
`tg init` SHALL treat a run as interactive when the CLI is interactive (a terminal on standard input and output, unless `--[no-]interactive` says otherwise, see the `tg-cli` Interactive mode requirement) and neither `--json` nor `--yes` is given. An interactive run SHALL show its checklists, then write the files and list each one as created or updated, without a further question, and write nothing when every agent or every part is left unticked; with `--dry-run` it SHALL print the diff instead. A non-interactive run SHALL never prompt. A checklist SHALL redraw in place when its options wrap. When it is taller than the terminal it SHALL shorten each option to one row, and show the options around the cursor when those do not fit either.

#### Scenario: Long options in a narrow terminal
- **WHEN** the spec frameworks checklist is shown in a terminal of 80 columns and 12 rows and the person moves through it
- **THEN** every framework, OpenSpec first, is on the screen once

#### Scenario: Terminal shorter than the list
- **WHEN** a checklist has more options than the terminal has rows
- **THEN** the title and the option under the cursor are always on the screen

#### Scenario: Confirmed
- **WHEN** an interactive `tg init` finishes its checklists with at least one agent and one part ticked
- **THEN** the files are written and each is listed as created or updated

#### Scenario: Declined
- **WHEN** the person leaves every agent or every part unticked
- **THEN** nothing is written

#### Scenario: Dry run in a terminal
- **WHEN** an interactive `tg init --dry-run` finishes its checklists
- **THEN** a diff is printed and no file is written

### Requirement: Agent detection
`tg init` SHALL detect an agent as in use when its own folder or instruction file exists or when OpenSpec skills exist in its skills folder: `.claude` or `CLAUDE.md` for Claude Code, `.codex` for Codex, `.cursor` for Cursor, `.github/skills` or `.github/copilot-instructions.md` for GitHub Copilot, `.opencode` for OpenCode, `.kilocode` for Kilo Code, `.pi` for Pi, `.omp` for Oh My Pi, and `.agents` or `AGENTS.md` for generic agents.

#### Scenario: OpenSpec set up Codex
- **WHEN** `.agents/skills/openspec-propose/SKILL.md` exists and `tg init --json` runs without `--agent`
- **THEN** generic agents are detected and the tg skills are planned under `.agents/skills/`

#### Scenario: Pi detected
- **WHEN** a project has a `.pi` folder and `tg init --json` runs without `--agent`
- **THEN** Pi is detected and the tg skills are planned under `.pi/skills/`

### Requirement: Skills per agent
`tg init --write` SHALL install every bundled skill as `<skills folder>/<name>/SKILL.md` for each selected agent, where the skills folder is `.claude/skills` for Claude Code, `.agents/skills` for Codex and generic agents, `.cursor/skills` for Cursor, `.github/skills` for GitHub Copilot and `.opencode/skills` for OpenCode, `.kilocode/skills` for Kilo Code, `.pi/skills` for Pi, `.omp/skills` for Oh My Pi, writing a folder shared by two agents once.

#### Scenario: Codex skills
- **WHEN** `tg init --agent codex --write` runs
- **THEN** the five tg skills exist under `.agents/skills/` and `AGENTS.md` holds the tg block

#### Scenario: Kilo Code and Oh My Pi skills
- **WHEN** `tg init --agent kilocode,oh-my-pi` runs
- **THEN** the five tg skills exist under `.kilocode/skills/` and `.omp/skills/` and `AGENTS.md` holds the tg block

### Requirement: OpenSpec config rules
When `openspec/config.yaml` exists, `tg init` SHALL add tg rules to its `rules` mapping for the `proposal`, `specs`, `design` and `tasks` artifacts, each rule starting with `tg:`, SHALL on later runs replace only rules starting with `tg:`, SHALL keep every other rule, key and comment, SHALL NOT create the file when it is absent, and SHALL skip it with `--no-openspec`. The rules SHALL teach OpenSpec to annotate what it generates: `specs` rules keep requirement and scenario names citable, and `tasks` rules ask for an `implements` annotation on the code of each requirement, a `verifies` annotation on the test of each scenario, the capability in the `openspec:` frontmatter of the lat.md file that explains it, and a final `tg check` and `tg trace` step.

#### Scenario: Rules added
- **WHEN** `openspec/config.yaml` holds `schema: spec-driven`, a comment and a `tasks` rule of the project, and `tg init --write` runs
- **THEN** the file keeps the schema, the comment and the project's rule and gains `tg:` rules for proposal, specs, design and tasks

#### Scenario: Re-run is stable
- **WHEN** `tg init --write` runs a second time
- **THEN** `openspec/config.yaml` is unchanged

#### Scenario: No OpenSpec
- **WHEN** a project has no `openspec/config.yaml` and `tg init --write` runs
- **THEN** no `openspec/` file is created

### Requirement: Docs folder choice
`tg init` SHALL use the project's existing docs folder, `lat.md/` before `tg.md/`. When neither exists it SHALL create the folder named by `--docs lat.md` or `--docs tg.md`, else in an interactive setup ask which of the two to create, describing `lat.md/` as compatible with the `lat` command, else create `lat.md/`. When `--docs` names the other folder than an existing one, the existing folder SHALL be used and a note SHALL say so. The index, ontology guide, agent instructions, skills and hook messages it installs SHALL name the folder in use. An unknown `--docs` value SHALL be an error.

#### Scenario: Asked in a terminal
- **WHEN** an interactive `tg init` runs in a project with neither folder and the person picks `tg.md`
- **THEN** `tg.md/tg.md` is created and `CLAUDE.md` tells the agent to keep `tg.md/` in sync

#### Scenario: Flag for scripts
- **WHEN** `tg init --docs tg.md --write` runs in a project with neither folder
- **THEN** `tg.md/tg.md` and `tg.md/code-ontology.md` are created and no `lat.md/` exists

#### Scenario: Existing lat.md kept
- **WHEN** `tg init --docs tg.md --write` runs in a project that has `lat.md/`
- **THEN** no `tg.md/` is created, the instructions name `lat.md/`, and a note says `lat.md/` is used

#### Scenario: Default without a terminal
- **WHEN** `tg init --json` runs in a project with neither folder
- **THEN** it plans `lat.md/lat.md` and asks nothing

### Requirement: Ontology-aware guidance
The agent instruction block, the Cursor rules, the bundled skills and the OpenSpec skill patches SHALL teach agents to discover the project's ontology with `tg ontology` before writing docs, to type a docs file by its kind with `type:` frontmatter, to write relations between sections, requirements and code as typed edge lines with the ontology's edge names and to put facts about a relation in the edge's properties, and to run `tg ontology check` with `tg check` when they finish. The OpenSpec config rules SHALL ask that design decisions and constraints of a change be recorded as typed sections with typed edges, and that task lists include `tg ontology check`.

#### Scenario: Instructions teach the ontology
- **WHEN** `tg gen claude.md` runs
- **THEN** the text tells the agent to run `tg ontology`, shows a typed edge line with a property block between two sections, and lists `tg ontology check` in the post-task checklist

#### Scenario: OpenSpec rules teach typed records
- **WHEN** `tg init` adds rules to `openspec/config.yaml`
- **THEN** the design rules ask for `Decision` sections with `motivated_by` edges and the task rules include `tg ontology check`

### Requirement: Schema folder choice
`tg init`, `tg upgrade` and the setup step of `tg migrate` SHALL write the ontology notes (`code-types.md`, `core-types.md`, `spec-types.md`) into the schema folder of the `tg-cli` Schema folder requirement instead of `Types/`, and the instruction block, Cursor rules, skills, ontology guide and spec ontology they write SHALL name that folder. The bundled templates SHALL name the schema folder only through the `{{schema-folder}}` placeholder, which `tg init`, `tg upgrade`, `tg migrate` and `tg gen` fill with the folder; `tg gen` SHALL take the folder from `--schema-folder`, else the project's `.tg/config.json`, else `Types/`. A folder given with `--schema-folder` that differs from the one the project uses SHALL be recorded as `schemaFolder` in `.tg/config.json`, keeping the file's other keys, with the `.tg/.gitignore` beside it; the default folder in a project without the key SHALL write no config. `tg upgrade` SHALL refresh the ontology in the project's schema folder and SHALL never create the project's own `code-types.md`.

#### Scenario: Init into another folder
- **WHEN** `tg init --yes --schema-folder Ontology --spec adr` runs in an empty project
- **THEN** `Ontology/` holds the three ontology notes, no `Types/` exists, `.tg/config.json` is `{"schemaFolder": "Ontology"}`, `CLAUDE.md` names `Ontology/`, and a later `tg init` or `tg upgrade` without the flag changes nothing

#### Scenario: Default folder writes no config
- **WHEN** `tg init` runs without `--schema-folder`, or with `--schema-folder Types`, and `--roles none` in a project without `.tg/config.json`
- **THEN** no `.tg/` folder is created; and with a config holding `notes` and `schemaFolder: Ontology`, `--schema-folder Schemas` changes only `schemaFolder`

#### Scenario: Upgrade follows the folder
- **WHEN** the config names `Ontology` and `Ontology/core-types.md` is outdated, or a `Types/` project runs `tg upgrade --schema-folder Ontology`
- **THEN** the first upgrade replaces `Ontology/core-types.md`; the second records the folder in `.tg/config.json` and writes the shared core there, but not `Ontology/code-types.md`

### Requirement: Templates folder choice
`tg init` and the setup step of `tg migrate` SHALL write the type template notes into the templates folder of the `tg-cli` Templates folder requirement instead of `Templates/`, and the code ontology schema and guide they and `tg upgrade` write SHALL name that folder. The bundled templates SHALL name it only through the `{{templates-folder}}` placeholder. A folder given with `--templates-folder` that differs from the one the project uses SHALL be recorded as `templatesFolder` in `.tg/config.json`, keeping the file's other keys; the default folder in a project without the key SHALL write no config. `tg upgrade` SHALL never create the template notes.

#### Scenario: Init writes templates into another folder
- **WHEN** `tg init --yes --templates-folder Blueprints` runs in an empty project
- **THEN** `Blueprints/` holds a note per code ontology type, no `Templates/` exists, `Types/code-types.md` links `[[Blueprints/Decision]]`, `.tg/config.json` is `{"templatesFolder": "Blueprints"}`, and a later `tg init` or `tg upgrade` without the flag changes nothing

### Requirement: Unreadable settings files kept
`tg init`, `tg upgrade`, `tg migrate` and `tg sessions enable` SHALL leave a `.claude/settings.json`, `.mcp.json` or `.codex/hooks.json` that is not a JSON object exactly as it is, print a note that names the file and says that it was not changed, and carry on with the other files. A missing or blank file SHALL count as an empty object.

#### Scenario: Comment and trailing comma
- **WHEN** `.claude/settings.json` holds a comment and `.mcp.json` a trailing comma, and `tg init --only hooks` runs
- **THEN** both files are unchanged, a note names each, and the command exits 0

#### Scenario: Sessions enable with a broken hooks file
- **WHEN** `.claude/settings.json` and `.codex/hooks.json` do not parse and `tg sessions enable` or `tg sessions enable --off` runs
- **THEN** `.tg/config.json` is updated, both files are unchanged, and a note names each

### Requirement: Codex session hooks
When Codex is a selected agent and `sessions.enabled` is true, `tg init --write`, `tg upgrade` and `tg sessions enable` SHALL register `tg hook codex SessionEnd` and `tg hook codex SessionStart` in the project's `.codex/hooks.json`, preserving every other hook. `tg sessions enable --off` SHALL remove them. The output SHALL say that Codex runs project hooks only in a trusted project.

#### Scenario: Codex hooks registered
- **WHEN** `tg sessions enable --agent codex` runs in a project set up for Codex
- **THEN** `.codex/hooks.json` has `SessionEnd` and `SessionStart` entries running `tg hook codex`, and any existing hook is kept

### Requirement: Role server
`tg mcp --role <name>` SHALL list exactly `tg_locate`, `tg_section`, `tg_refs`, `tg_search`, `tg_expand`, `tg_cypher`, `tg_context` and `tg_ontology`, all read-only, whether or not sessions are enabled. These SHALL replace the tools of [[openspec:tg-agent-integration#MCP server]]. It SHALL give the role's purpose, and the fact that some content may be hidden unless the role is `silent`, as the server's instructions. No tool SHALL take a role as an argument.

#### Scenario: Tools behind a role
- **WHEN** a client lists the tools of `tg mcp --role reviewer` in a project with sessions enabled
- **THEN** it sees those eight tools, and no write, analysis or session tool

#### Scenario: Silent role
- **WHEN** the role has `outside: silent`
- **THEN** the server's instructions do not say that anything is hidden

### Requirement: Role ontology listing
Behind a role, `tg_ontology` SHALL list the ontology only and SHALL NOT take `check`, whose findings cite sections the role may hide.

#### Scenario: Ontology without findings
- **WHEN** a client reads the input schema of `tg_ontology` behind a role
- **THEN** it has no `check` argument, and the result names types and edge types but no section or file outside the schema folder

### Requirement: Role server start
The server SHALL refuse to start with exit code 2 when the role is unknown or broken, when it has no `select`, or when `--proposed-by` is also given. The role's definition SHALL be read once at start, while docs and code SHALL be read as they are at each call. When a query of the role fails later, every tool SHALL return an error and no content.

#### Scenario: Unknown role
- **WHEN** `tg mcp --role nobody` runs in a project without that role
- **THEN** it exits 2 naming the declared roles, and serves nothing

#### Scenario: Role that only hides
- **WHEN** `tg mcp --role quiet` runs and that role has an `exclude` but no `select`
- **THEN** it exits 2, saying that a role needs a `select` to be served, and serves nothing

#### Scenario: Config edited while running
- **WHEN** the role's `exclude` is removed from the config while the server runs
- **THEN** the server keeps hiding what it hid

#### Scenario: Docs edited while running
- **WHEN** a section that the role selects is added while the server runs
- **THEN** the next call can show it

### Requirement: Role results
`tg_locate`, `tg_section`, `tg_refs`, `tg_search` and `tg_expand` SHALL return only visible content, with links redacted as the role requires. A link inside an element the role hides SHALL NOT count as a reference. Hidden matches SHALL follow `outside`: with `title` their type and title, with `marker` a count per type, with `silent` nothing. Asking for a hidden section by its exact id SHALL give its marker, its title or, with `silent`, the same answer as for a section that does not exist.

#### Scenario: Hidden section by id
- **WHEN** an agent behind a `marker` role calls `tg_section` with the id of a hidden Decision
- **THEN** it gets the marker and type, and no text of the section

#### Scenario: Hidden section behind a silent role
- **WHEN** the same call is made behind a `silent` role
- **THEN** the answer is the one an unknown id gets

#### Scenario: Link in a hidden element
- **WHEN** the one link from a visible section to another is inside an element the role hides, and an agent calls `tg_refs` or `tg_section` with either section
- **THEN** neither is listed as a reference of the other

#### Scenario: Search with hidden matches
- **WHEN** a search matches two visible sections and three hidden Decisions behind a `marker` role
- **THEN** the two sections are returned with the line that 3 Decisions matched and are hidden, and no hidden title

### Requirement: Role requirement lookup
Behind a role, `tg_locate`, `tg_section`, `tg_refs`, `tg_expand` and `tg_search` SHALL cover visible requirements and scenarios as well as sections, under the rules of [[openspec:tg-agent-integration#Role results]].

#### Scenario: Search finds a requirement
- **WHEN** an agent behind a role that sees a requirement searches for words in one of its scenario's steps
- **THEN** the scenario is returned with its `openspec:` id, which `tg_section` accepts

#### Scenario: References of a requirement behind a role
- **WHEN** an agent calls `tg_refs` or `tg_expand` with the id of a visible requirement, and then of a hidden one
- **THEN** the first is answered with its references or location, and the second as `tg_section` answers a hidden id

### Requirement: Role graph queries
`tg_cypher` SHALL run on a graph limited by the role. With `silent`, hidden nodes and their edges SHALL be absent. Otherwise a hidden node SHALL keep its labels and edges and have `hidden: true`, its marker as id and no other property, except its title where the role shows titles. Edge properties at a hidden node SHALL be left out. Links in the text properties of visible nodes, such as `summary` and `text`, SHALL be redacted as the role requires.

#### Scenario: Query over hidden decisions
- **WHEN** an agent behind a `marker` role runs `MATCH (d:Decision) RETURN d`
- **THEN** hidden Decisions are returned with marker ids and labels, and without title, summary, file or section

#### Scenario: Link in a visible summary
- **WHEN** a visible section's first paragraph links to a hidden Decision and an agent behind a `marker` role returns its `summary`
- **THEN** the summary holds the marker, and neither the Decision's id nor the link's alias

#### Scenario: Count behind a silent role
- **WHEN** an agent behind a `silent` role that hides every Decision runs `MATCH (d:Decision) RETURN count(d)`
- **THEN** the result is 0

### Requirement: Role context
`tg_context` SHALL find the intent that binds its target on the whole graph, and then replace hidden items as `outside` says. This SHALL cover every field that can name a section, including the omitted items, and the properties of an edge that a hidden node wrote. A hidden target SHALL be answered as `tg_section` answers it, before any intent is walked. The role's budget SHALL be the default and the maximum. Past agent episodes SHALL NOT be included.

#### Scenario: Hidden decision binds the code
- **WHEN** code implements a Decision that a `marker` role hides
- **THEN** the context has an item with the marker and the type Decision, and its text and title appear in no field

#### Scenario: Hidden target behind a silent role
- **WHEN** an agent behind a `silent` role calls `tg_context` with the id of a hidden section
- **THEN** the answer is the one an unknown target gets

#### Scenario: Omitted items
- **WHEN** the budget leaves out an item that the role hides
- **THEN** its id in the list of omitted items is the marker

#### Scenario: Budget cap
- **WHEN** an agent asks for a budget of 20000 behind a role with a budget of 4000
- **THEN** the result fits 4000

### Requirement: Role search cache
A search behind a role SHALL NOT remove anything from the project's embedding cache.

#### Scenario: Search behind a narrow role
- **WHEN** embeddings are cached for every section and an agent searches behind a role that sees 20 of them
- **THEN** the cache still holds every section, and the next search without a role embeds nothing again

### Requirement: Role agent file
`tg role agent <name>` SHALL print a Claude Code agent file named `tg-<name>` whose tools are `Read`, `Grep`, `Glob` and the role server's, with that server defined inline, project instructions left out and the read guard registered. `--write` SHALL write it to `.claude/agents/tg-<name>.md`, and SHALL refuse to replace a file whose text tg did not generate. The command SHALL say that the folder must be trusted and which Claude Code version is needed.

#### Scenario: Print the file
- **WHEN** `tg role agent reviewer` runs
- **THEN** the file is printed with no `Bash`, `Edit`, `Write`, `Agent` or `Skill` tool, and nothing is written

#### Scenario: Role the server refuses
- **WHEN** `tg role agent quiet` runs and that role has no `select`
- **THEN** it exits 2 with the server's reason, and prints and writes no agent file

#### Scenario: Edited file
- **WHEN** `.claude/agents/tg-reviewer.md` was changed by hand and `tg role agent reviewer --write` runs
- **THEN** it exits 1, shows the difference and leaves the file as it is

### Requirement: Role read guard
`tg hook claude PreToolUse --role <name>` SHALL block `Read`, `Grep` and `Glob` on the docs folder, spec folders, note files, `.tg/` and the folders the role excludes, and `Grep` on any folder that holds one of them, including a call without a path. The message SHALL name the tg tools to use, or a narrower folder. It SHALL block when it cannot read its input or the project's config, and when the role is unknown or broken. Other files SHALL be allowed.

#### Scenario: Read a docs file
- **WHEN** the agent calls `Read` on `lat.md/decisions.md`, given as a relative path, an absolute path or through `src/../lat.md/decisions.md`
- **THEN** the call is blocked with a message naming `tg_section`

#### Scenario: Search the whole project
- **WHEN** the agent calls `Grep` without a path
- **THEN** the call is blocked with a message to name a source folder

#### Scenario: Read source code
- **WHEN** the agent calls `Read` on `src/auth.ts`
- **THEN** the call is allowed

#### Scenario: Unreadable input
- **WHEN** the hook gets input that is not JSON
- **THEN** the call is blocked

#### Scenario: Excluded folder
- **WHEN** the role excludes `docs/private` and the agent calls `Read` on `docs/private/plan.md`, or `Grep` on `docs`
- **THEN** the call is blocked, and the message for `Grep` does not name the excluded folder

#### Scenario: Guard for an unknown role
- **WHEN** the hook runs with `--role nobody` and no project of the call declares that role
- **THEN** every `Read`, `Grep` and `Glob` is blocked, with a message naming the role

### Requirement: Read guard in worktrees
The read guard SHALL block the docs of every project that the path or the working folder is in, not only of the one the hook starts in, and `Grep` on any folder that holds Claude Code's git worktrees.

#### Scenario: Read docs in a worktree
- **WHEN** the agent works in a git worktree of the project and calls `Read` on its `lat.md/decisions.md`, or calls `Grep` on `.claude`, which holds the worktree
- **THEN** the call is blocked

### Requirement: Draft readable behind a role
The read guard SHALL allow `Read`, `Grep` and `Glob` within one active OpenSpec change, since a draft is what a reviewer reads, and SHALL block archived changes. The agent file SHALL say that the caller names the change to review and that the agent may read its files.

#### Scenario: Read the draft under review
- **WHEN** the agent calls `Read` on `openspec/changes/add-login/design.md` and `add-login` is an active change
- **THEN** the call is allowed

#### Scenario: Read an archived change
- **WHEN** the agent calls `Read` on a file below `openspec/changes/archive/`, or `Grep` on `openspec/changes`
- **THEN** the call is blocked
