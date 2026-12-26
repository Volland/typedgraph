# Spec Delta

## ADDED Requirements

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
`tg_locate`, `tg_section`, `tg_refs`, `tg_search` and `tg_expand` SHALL return only visible content, with links redacted as the role requires. Hidden matches SHALL follow `outside`: with `title` their type and title, with `marker` a count per type, with `silent` nothing. Asking for a hidden section by its exact id SHALL give its marker, its title or, with `silent`, the same answer as for a section that does not exist.

#### Scenario: Hidden section by id
- **WHEN** an agent behind a `marker` role calls `tg_section` with the id of a hidden Decision
- **THEN** it gets the marker and type, and no text of the section

#### Scenario: Hidden section behind a silent role
- **WHEN** the same call is made behind a `silent` role
- **THEN** the answer is the one an unknown id gets

#### Scenario: Search with hidden matches
- **WHEN** a search matches two visible sections and three hidden Decisions behind a `marker` role
- **THEN** the two sections are returned with the line that 3 Decisions matched and are hidden, and no hidden title

### Requirement: Role requirement lookup
Behind a role, `tg_locate`, `tg_section` and `tg_search` SHALL cover visible requirements and scenarios as well as sections, under the rules of [[openspec:tg-agent-integration#Role results]].

#### Scenario: Search finds a requirement
- **WHEN** an agent behind a role that sees a requirement searches for words in one of its scenario's steps
- **THEN** the scenario is returned with its `openspec:` id, which `tg_section` accepts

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
`tg hook claude PreToolUse --role <name>` SHALL block `Read`, `Grep` and `Glob` on the docs folder, spec folders, note files and `.tg/`, and `Grep` on any folder that holds one of them, including a call without a path. The message SHALL name the tg tools to use, or a narrower folder. It SHALL block when it cannot read its input or the project's config. Other files SHALL be allowed.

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
