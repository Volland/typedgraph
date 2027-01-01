---
type: Scenario
openspec: ["tg-agent-integration#Schema folder choice", "tg-agent-integration#Templates folder choice"]
lat:
  require-code-mention: true
---
# TG Agent Integration Tests

Test specifications for `tg init`, `gen`, `hook`, `mcp` and the bundled skills in `packages/cli`, one section per scenario of the tg-agent-integration spec. See [[cli#Agent integration]].

## Safe init

Nothing is written without consent.

### Dry run

`tg init --dry-run` prints a diff for every file it would create and leaves the project untouched.

### Own folder, not a parent

`tg init` in a subfolder of a folder with `lat.md/` sets up the subfolder and leaves the parent untouched.

### Writes by default

`tg init` writes its files and lists each as created, with no diff; `--write` is still accepted and changes nothing.

### Idempotent write

Running `tg init` twice changes nothing the second time, and the hook entries are not duplicated.

### Unreadable settings files kept

A `.claude/settings.json`, `.mcp.json` or `.codex/hooks.json` that is not a JSON object stays byte-identical with a note naming it, in `tg init`, `tg upgrade`, `tg migrate` and `tg sessions enable`, while a blank file is filled in.

## Migration from lat

Moving an existing lat.md setup.

### Existing block detected

A `lat:begin` block in `CLAUDE.md` is reported with the flag to migrate it, and stays untouched without `--migrate`.

### Migration applied

`--migrate` replaces the lat block with the tg block, swaps lat hooks and the lat MCP entry for tg ones, and leaves everything outside the markers byte-identical.

## Instruction generation

Printing agent instructions.

### Generate

`tg gen claude.md` prints instructions that say to run `tg search` first and `tg check` last, and an unknown target exits 2.

## Agent hooks

Behavior of `tg hook`.

### Prompt hook

The prompt hook emits the search-first reminder, expands `[[refs]]` in the user's prompt and appends the top lexical hits.


### Prompt hook offline

With an embedding provider configured, the prompt hook still answers from the lexical index, makes no network request and creates no graph store.

### Internal failure

Outside a project, or with unreadable input, a hook exits 0 and never blocks the agent.

### Stop hook in a monorepo

In a project that is a subfolder of a git repository the stop hook counts docs changes as docs and ignores code changed in a sibling folder, but still asks for docs when only the project's code changed.

### Project named with --dir

With `--dir` a hook and the read guard work on that project, whatever the working folder is; a `--dir` without a project is a note for a hook and a block for the guard.

### Prompt that starts with a dash

A prompt that starts with `-`, `--watch` or `--help` has its `[[refs]]` expanded; no word of it is read as an option of `tg expand`.

### Unexpected argument

A hook event followed by a word it does not declare is handled as without it and exits 0, where other commands exit 2.

### Cursor init

`tg init --agent cursor --write` writes `.cursor/rules/tg.mdc` and the tg skills under `.cursor/skills/`, and no Cursor hook configuration; `tg hook cursor stop` is for manual hook setup.

## MCP server

The stdio server wraps the CLI.

### Cypher over docs and code

The server lists its ten tools, `tg_ontology` and `tg_trace` among them, and `tg_cypher` returns the same `_type`-tagged result contract as the sidecar for a query over `Section` nodes.

### Input from a file

`tg mcp` exits 0 when its input ends without the stream being closed, as a file or `/dev/null` does, instead of leaving an unsettled promise.

### Text that starts with a dash

Every tool that takes free text, a target, a type or a capability reads `--nope` as that text, so no tool answers with an unknown option.

## Bundled skills

Skills shipped with the package.

### Skills installed

`tg init --write` for Claude Code creates the eight skills (`tg-docs`, `tg-graph`, `tg-trace`, `tg-impact`, `tg-audit`, `tg-migrate`, `tg-team`, `tg-harvest`) under `.claude/skills/`.

## Shared core ontology

The edge types several ontologies share, written by `tg init` as `Types/core-types.md`.

### Core installed

`tg init --write` writes the shared core identical to the gallery's, the code ontology declares no `contradicts`, and a project with gallery types and two-label sections passes `tg ontology check`.

### Contradicts moves to the core

`tg upgrade` on a 0.29 `code-types.md` moves its unchanged `contradicts` to the core, and keeps one with a property of the project's own, with a note.

## Team ontology

The opt-in team ontology that `tg gen team-types.md` prints for the `tg-team` skill.

### Team ontology printed

`tg gen team-types.md` prints a schema declaring `Member`, `Team` and `TeamAgent`, and `tg init --write` writes no `Types/team-types.md`.

### Only people decide

With the printed schema saved, `tg ontology check` reports a `decided_by` edge that ends at a `TeamAgent` section and passes once it points at a `Member`.

## OpenSpec skill patching

How `tg init` makes OpenSpec's own skills and commands tg-aware.

### Skills patched

OpenSpec's apply skill and `/opsx:apply` command end with a `<!-- tg:begin -->` block naming `implements` and `verifies`, their original text is a prefix of the result, and an unrelated OpenSpec skill is untouched.

### Re-run is stable

A second `tg init --write` reports nothing to change and each file keeps exactly one block.

### Regenerated skill

After OpenSpec rewrites a skill without the block, the next run appends it again and keeps the new upstream text.

### Opt out

`--no-openspec` leaves OpenSpec files byte-identical.

### Skills only

`--skills-only` changes only files under `.claude/skills/` and `.claude/commands/`, leaving a lat.md instruction block, hooks and the ontology alone.

### Other agent's skill

An OpenSpec skill in Cursor's `.cursor/skills/` gets the tg block when Cursor is set up, keeping its original text as a prefix.

### Patch text printed

`tg gen openspec-apply.md` prints the apply block and `tg gen impact-skill.md` the impact skill.

## Code ontology

The shared vocabulary that `tg init` installs.

### Ontology installed

`tg init --write` creates `lat.md/code-ontology.md`, the schema `Types/code-types.md` with a `template` link per type and six notes in `Templates/`, and `tg check` still passes.

The note is listed in the lat.md index, and the schema exports to SHACL from the default schema folder with six types, eleven edge types and no diagnostics.

### Ontology kept on re-run

An ontology note that already exists is never overwritten, so a project can edit its vocabulary and run `tg init` again.

### Ontology opt-out

`--no-ontology` writes neither the note, `Types/` nor `Templates/`.

### Old ontology folder noted

An `ontology/code-types.md` from an older `tg init` is left alone and reported in a note pointing to `Types/`.

## Agent selection

Which coding agents `tg init` sets up, and where their skills go.

### Several agents

`--agent claude,codex` writes both `CLAUDE.md` and `AGENTS.md` blocks and the five skills under both `.claude/skills/` and `.agents/skills/`.

### Checklist in a terminal

In a terminal the agent checklist has the detected agents ticked (Cursor, from a `.cursor` folder), and the agents left ticked are set up.

### No terminal

With `--json` nothing is asked and a project with no agent files gets Claude Code.

### Unknown agent

An unknown `--agent` id exits 2 with the accepted ids and writes nothing.

### Detected from OpenSpec

OpenSpec skills under `.agents/skills/` make Codex and generic agents detected; their shared skills folder and `AGENTS.md` are planned once, and the OpenSpec skill there is patched.

### Codex skills

`--agent codex` writes the five skills under `.agents/skills/` and an `AGENTS.md` block, and nothing for Claude Code.

### Pi detected

A `.pi` folder makes Pi the detected agent, with skills planned under `.pi/skills/`.

### Kilo Code and Oh My Pi skills

`--agent kilocode,oh-my-pi` writes the five skills under `.kilocode/skills/` and `.omp/skills/` and an `AGENTS.md` block.

## Setup parts

Choosing which parts `tg init` sets up or updates.

### Only the OpenSpec config

`--only openspec` changes only `openspec/config.yaml` and creates no instruction file.

### Skip instructions

`--skip instructions` installs skills without `CLAUDE.md`; an unknown part name exits 2.

### Nothing for the agent

`--agent cursor --only hooks` and `--only specs` in an empty folder say that the chosen parts write nothing, while a second run of a part that is set up, declared roles included, says "already set up".

### Parts checklist

In a terminal the parts checklist lists all six parts (the spec frameworks part named `specs`) with every part ticked, and only the ticked parts are written.

## Default roles

The `roles` part of `tg init`, described in [[cli#Roles#Default roles]], in `packages/cli/test/init-roles.test.ts`.

### New project

An empty project gets `reviewer`, `security` and `qa` with an agent file each, `tg check` and `tg ontology check` pass at once, and a second run changes nothing.

### Roles see typed intent

With typed docs and a spec, `reviewer` and `security` see a constraint and the decision it binds but no other decision, `security` a SHALL NOT requirement, and `qa` requirements and scenarios.

### Own roles kept

A config with roles, even an empty list, gets none unasked. `--roles` adds the missing ones, keeps other keys, and writes the agent of a declared role from its own definition.

### Roles checklist

A terminal run offers the three ticked, and later only the ones not declared, unticked.

### Left out

`--roles none`, `--skip roles`, no code ontology and `--dry-run` write no role, an unknown name exits 2, and without Claude Code no agent file is written.

### Files of the project kept

An agent file written by hand and a config that is not JSON are left as they are, with a note.

## Integrations

Fitting the generated files to other tools with `--integrations`; `lat` asks for `lat check` wherever they ask for `tg check`.

### No integration by default

By default no generated file asks for `lat check`, and leaving it out of a bundled template keeps the rest of its text.

With `--integrations lat`, `CLAUDE.md`, the skills and the OpenSpec block and rules ask for it; a re-run keeps it, `--integrations none` removes it and an unknown name exits 2.

### Conditional sections

`{{if:lat-integration}}` text is kept only with the `lat` integration and `{{else}}` text only without it; marker-only lines vanish, and unknown, stray or nested markers are errors.

### Integrations checklist

In a terminal an integrations checklist offers `lat` unticked, apart from the parts; ticking it adds `lat check`, and once the project asks for it `lat` is offered ticked.

### Choice kept

`tg upgrade` and the Claude Code hooks ask for `lat check` only in a project whose generated instructions or skills do.

## Interactive setup

The confirmation step of `tg init` in a terminal.

### Confirmed

After the checklists a terminal run writes the files and lists each as created or updated, asking nothing more.

### Declined

Unticking every agent writes nothing; `--yes` skips the checklists and writes with the defaults.

### Dry run in a terminal

With `--dry-run` a terminal run still shows the checklists, then prints the diff and writes nothing.

## OpenSpec config rules

The tg rules `tg init` adds to `openspec/config.yaml`.

### Rules added

The project's schema, comment and own task rule survive, `tg:` rules for proposal, specs, design and tasks follow the project's rules, and the task rules ask for `implements`, `verifies` and `openspec:` frontmatter.

### Rules re-run is stable

A second run leaves the config untouched, and a stale `tg:` rule is replaced by the current wording.

### No OpenSpec

A project without `openspec/config.yaml` gets no `openspec/` files.

## Docs folder choice

How `tg init` picks the docs folder it creates.

### Asked in a terminal

With neither folder present, a terminal run asks once; picking `tg.md` creates `tg.md/tg.md` and writes instructions and skills that name `tg.md/`, and `tg check` passes.

### Flag for scripts

`--docs tg.md --write` creates `tg.md/tg.md` and `tg.md/code-ontology.md` and no `lat.md/`; an unknown folder name exits 2.

### Existing lat.md kept

With `lat.md/` present, `--docs tg.md` creates no `tg.md/` and notes that `lat.md/` is used; an existing folder is never asked about.

### Default without a terminal

Outside a terminal init asks nothing and plans `lat.md/lat.md`.

## Schema folder choice

How `tg init` and `tg upgrade` use a schema folder other than `Types/`, described in [[cli#Code ontology#Schema folder]].

### Init into another folder

`--schema-folder Ontology` writes the three ontology notes to `Ontology/`, names it in `CLAUDE.md`, the guide and the spec ontology, and records it in `.tg/config.json`.

Both checks pass, no `Types/` exists, and a second init or an upgrade without the flag changes nothing.

### Default folder writes no config

Without the flag, or with `--schema-folder Types`, and with `--roles none`, no `.tg/` is created; a new folder replaces only `schemaFolder` in an existing config.

## Templates folder choice

How `tg init` uses a templates folder other than `Templates/`, described in [[cli#Code ontology#Templates folder]].

### Init writes templates into another folder

`--templates-folder Blueprints` writes a note per type to `Blueprints/`, links them from `Types/code-types.md` and records the folder in `.tg/config.json`.

Both checks pass, no `Templates/` exists, a second init or an upgrade changes nothing, and the default folder writes no config.
