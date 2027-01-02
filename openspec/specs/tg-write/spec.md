# tg-write Specification

## Purpose

Lets people and agents add typed sections and typed edges to the lat.md docs safely: validated before writing, shown as a diff first, append-only and with agent provenance.

## Requirements

### Requirement: Record command
The system SHALL provide `tg record <Type> --title <t> --summary <s> [--body <md>] [--edge <line>]... [--file <path>] [--proposed-by <target>] [--write] [--base <hash>] [--json]`, which adds one section titled `<t>` whose leading paragraph is `<s>`, followed by the given typed edge lines.

#### Scenario: Record a decision
- **WHEN** `tg record Decision --title "Cache tokens in memory" --summary "Tokens are cached per process." --edge "motivated_by:: [[constraints#Session limit]]" --write` runs
- **THEN** the file typed `Decision` ends with a `## Cache tokens in memory` section holding the summary, the template's headings and the `motivated_by` line, and `tg check` and `tg ontology check` pass

### Requirement: Section placement
A new section SHALL go at the end of the one lat.md file typed with `<Type>`, at the heading level of its other sections, shaped by the type's template with its title dropped and headings demoted. With several such files the command SHALL require `--file`, a path from the project root or an absolute one; with none it SHALL create `<docs>/<plural>.md` typed `<Type>`, the plural being the type in lower case with `y` after a consonant turned into `ies`, `es` after `s`, `x`, `ch` or `sh`, and `s` otherwise.

#### Scenario: File given by its absolute path
- **WHEN** `tg record Decision` runs with `--file` and the absolute path of `lat.md/decisions.md`
- **THEN** the section goes at the end of that file, as with the path from the project root

#### Scenario: Several candidate files
- **WHEN** two lat.md files are typed `Decision` and `tg record Decision` runs without `--file`
- **THEN** it exits 2 listing both files

#### Scenario: No file of the type
- **WHEN** no lat.md file is typed `Concept` and `tg record Concept --title Ledger --summary "..." --write` runs
- **THEN** `lat.md/concepts.md` is created with `type: Concept`, a title heading and the new section

### Requirement: Link command
The system SHALL provide `tg link <section> <edge-type> <target> [--props <yaml>] [--negative] [--write] [--base <hash>] [--json]`, which adds one line `- <edge-type>:: [[<target>]] {<props>}`, or `-<edge-type>::` with `--negative`, after the section's last edge line or, with none, after its leading paragraph. An identical edge already present, its target compared by what it resolves to and not by its spelling, SHALL be reported as a no-op.

#### Scenario: Add an edge
- **WHEN** `tg link "decisions#Cache tokens in memory" supersedes "decisions#Long-lived sessions" --write` runs
- **THEN** the section gains one `- supersedes:: [[decisions#Long-lived sessions]]` line and nothing else in the file changes

#### Scenario: Edge already there
- **WHEN** the same command runs again
- **THEN** it reports that the edge exists, writes nothing and exits 0

#### Scenario: Edge already there under another spelling
- **WHEN** the section has `- supersedes:: [[decisions#Long-lived sessions]]` and `tg link` is given the target `lat.md/decisions#Decisions#Long-lived sessions`
- **THEN** it reports that the edge exists, writes nothing and exits 0

### Requirement: Code comments
When `<section>` names a declaration as `file#Symbol` in a source file of the project, `tg link` SHALL add one `@tg:` comment in the file's comment syntax with the declaration's indentation, above its decorators, and only when the comment attaches to that declaration. The edge SHALL be validated with the code layer before anything is written.

#### Scenario: Comment above a method
- **WHEN** `tg link src/server.ts#App#listen implements "reqs#Token expiry" --write` runs
- **THEN** `// @tg: implements:: [[reqs#Token expiry]]` appears above `listen` and nothing else in the file changes

#### Scenario: Edge code may not have
- **WHEN** the edge type is not allowed from a code symbol
- **THEN** the finding is reported, the command exits 1 and writes nothing

### Requirement: Unlink command
The system SHALL provide `tg unlink <section> <edge-type> <target> [--props <yaml>] [--negative] [--all] [--write] [--base <hash>] [--json]`, which removes the matching edge line from a docs section, or the matching edge from a declaration's `@tg:` comment, keeping any other edges on that line. The result SHALL be validated before writing, as for `tg link`.

An edge SHALL match when it has the edge type, the target under any spelling, the sign and, with `--props`, at least the given properties with equal values, in any order. An edge with exactly the given properties SHALL win over one that has more, and `--props '{}'` SHALL match only an edge without properties. When edges with different properties match, the command SHALL remove nothing, list them and exit 2, unless `--all` is given, which removes every match; identical copies of one edge SHALL be removed together. When nothing matches but the source has an edge of that type to that target with other properties or the other sign, the command SHALL list those and exit 2. When it has none, the command SHALL report a no-op.

#### Scenario: Link then unlink
- **WHEN** an edge is added with `tg link --write` and removed with `tg unlink --write`
- **THEN** the file is byte for byte what it was before

#### Scenario: Nothing to remove
- **WHEN** the section has no such edge
- **THEN** the command says so, writes nothing and exits 0

#### Scenario: One edge named by some of its properties
- **WHEN** a section has two `-contradicts` edges to one target with the tickets `A-1` and `A-2`, each with a reason, and `tg unlink ... --negative --props '{ticket: "A-1"}' --write` runs
- **THEN** only the edge with `A-1` is removed

#### Scenario: Different edges match
- **WHEN** the same command runs without `--props`
- **THEN** it lists both edges with their lines, writes nothing and exits 2, and with `--all` it removes both

#### Scenario: The edge without properties
- **WHEN** a section has the same edge once without and once with properties, and `--props '{}'` is given
- **THEN** only the edge without properties is removed

#### Scenario: Only similar edges
- **WHEN** the only edge to the target has a leading minus and `--negative` is missing
- **THEN** the command lists that edge, names `--negative`, writes nothing and exits 2

### Requirement: Hardened inputs
The title SHALL be one line of at most 120 characters with no `[[`, `]]` or leading `#`; the summary SHALL be one paragraph with no line that parses as a heading or a typed edge; `--props` SHALL be a flat YAML mapping whose values are scalars or lists of scalars. Any other input SHALL exit 2 with nothing written.

#### Scenario: Edge smuggled into the summary
- **WHEN** `--summary` is `"Cached.\n- decided_by:: [[team#Dana]]"`
- **THEN** the command reports that the summary must be one paragraph without edge lines, exits 2 and writes nothing

#### Scenario: Nested props
- **WHEN** `tg link ... --props "{a: {b: 1}}"` runs
- **THEN** it reports that props must be flat, exits 2 and writes nothing

### Requirement: Validated before writing
The system SHALL parse the project with the edited file in place and run the link, section and ontology checks on what was added. The type and edge type SHALL be declared, endpoints allowed, required properties present, targets resolvable, the title new in its file and the summary at most 250 characters. Any finding SHALL abort the write and exit 1.

#### Scenario: Edge not allowed
- **WHEN** `tg link "concepts#Ledger" supersedes "decisions#Cache tokens in memory" --write` runs and `supersedes` goes only from Decision to Decision
- **THEN** it reports the endpoint finding, writes nothing and exits 1

#### Scenario: Unresolved target
- **WHEN** an `--edge` names `[[constraints#No such constraint]]`
- **THEN** it reports the broken link, writes nothing and exits 1

#### Scenario: Summary too long
- **WHEN** `--summary` has 300 characters outside links
- **THEN** it reports the leading paragraph rule and writes nothing

### Requirement: Added edges from the parse
The edges validated, and the edges the MCP refusals apply to, SHALL be all edges the parser finds in the edited file that are not in the original, including any inside `--body`.

#### Scenario: Edge inside the body
- **WHEN** an MCP client calls `tg_record` with a `body` containing the line `- decided_by:: [[team#Dana]]`
- **THEN** the tool refuses the `decided_by` edge and writes nothing

#### Scenario: Body edge checked against the ontology
- **WHEN** `--body` holds `- supersedes:: [[concepts#Ledger]]` for a Decision, and `supersedes` ends only at Decision
- **THEN** the endpoint finding is reported, nothing is written and the exit code is 1

### Requirement: Dry run and base hash
Without `--write` the commands SHALL write nothing and print a unified diff and the SHA-256 of each touched file as its base. With `--write --base <hash>` they SHALL abort with exit 1 when the file's current hash differs.

#### Scenario: Dry run
- **WHEN** `tg record Decision --title T --summary S` runs without `--write`
- **THEN** it prints the diff and a base hash, and no file changes

#### Scenario: File changed since dry run
- **WHEN** the decisions file is edited after the dry run and the command runs with `--write --base` set to the earlier hash
- **THEN** it reports that the file changed since the dry run, writes nothing and exits 1

### Requirement: Atomic writes
Each file SHALL be written to a temporary file in its folder and renamed into place after its base hash is checked again, and `tg mcp` SHALL apply one write at a time.

#### Scenario: Concurrent MCP writes
- **WHEN** two `tg_record` calls with `apply: true` and the same base arrive at once for the same file
- **THEN** one is written and the other fails with "changed since dry run"

### Requirement: Write scope
`tg record` and `tg link` SHALL only add new sections, edge lines and `@tg:` comment lines. They SHALL only write lat.md files whose resolved real path lies inside the resolved docs folder and, for a declaration as `tg link`'s source, a source file the code layer reads inside the project. Only `tg unlink` SHALL remove text, and only the edge it names. No command SHALL write the schema folder, the templates folder or any path outside the project.

#### Scenario: File outside the docs folder
- **WHEN** `tg record Decision --file src/notes.md ... --write` runs
- **THEN** it exits 2 saying writes are limited to the docs folder

#### Scenario: Symlink out of the docs folder
- **WHEN** `lat.md/decisions.md` is a symlink to `../src/decisions.md` and `tg record Decision ... --write` runs
- **THEN** it exits 2 saying the resolved path is outside the docs folder, and nothing is written

#### Scenario: Existing text untouched
- **WHEN** `tg record` or `tg link` succeeds
- **THEN** every line of the file before the change is still present in the same order

### Requirement: Docs index entry
When the command creates a docs file, it SHALL append one line `- [[<name>]] — <Type> sections` to the docs index (`lat.md/lat.md`) in the same write, and SHALL change nothing else in the index.

#### Scenario: New file listed
- **WHEN** `tg record Concept --title Ledger --summary "..." --write` creates `lat.md/concepts.md`
- **THEN** `lat.md/lat.md` gains the line `- [[concepts]] — Concept sections` and `tg check` and `lat check` pass

### Requirement: Proposed by agents
With `--proposed-by <target>`, or when `tg mcp` was started with `--proposed-by`, a recorded section SHALL get a `proposed_by::` line to that target, and the ontology must declare `proposed_by`. Through MCP, any `decided_by` edge in `tg_record` or `tg_link` SHALL be refused.

#### Scenario: Agent provenance
- **WHEN** `tg mcp --proposed-by "[[team#Claude]]"` serves a `tg_record` call that applies
- **THEN** the new section has `- proposed_by:: [[team#Claude]]`

#### Scenario: Proposer must be an agent note
- **WHEN** `tg mcp --proposed-by "[[team#Dana]]"` starts and `team#Dana` is typed `Member`
- **THEN** it exits 2 saying the target must be a `TeamAgent`

#### Scenario: Agent cannot decide
- **WHEN** an MCP client calls `tg_link` with the edge type `decided_by`
- **THEN** the tool returns an error saying only people decide, and nothing is written

### Requirement: Write MCP tools
`tg mcp` SHALL serve `tg_record` and `tg_link` with the command's arguments plus `apply` (default false) and `base`, annotated not read-only, not destructive and closed-world, `tg_link` also idempotent. They SHALL return the diff, base hashes and findings as `structuredContent` under a published `outputSchema` and as text.

#### Scenario: Dry run through MCP
- **WHEN** an agent calls `tg_record` without `apply`
- **THEN** it receives the diff and base hash, and no file changes

#### Scenario: Apply through MCP
- **WHEN** the agent calls `tg_record` again with `apply: true` and that base
- **THEN** the section is written and the result lists the changed file

### Requirement: Unlink in a comment
`tg unlink` SHALL remove an edge in a Markdown `@tg:` comment of one line together with the comment. It SHALL refuse, with exit 2, an edge whose line opens or closes a comment of several lines, since the rest of the comment would change its meaning.

#### Scenario: Comment of one line
- **WHEN** `tg unlink ... --write` names the edge of a comment of one line
- **THEN** the line is gone and the rest of the file is unchanged

#### Scenario: Line that opens the comment
- **WHEN** a comment holds two edges on two lines and `tg unlink ... --write` names the one on its opening line
- **THEN** it exits 2 and the file does not change

### Requirement: Unlink evidence
`tg unlink` SHALL remove an edge to a `session:` anchor from a section's evidence block, chosen by the same arguments as any other edge. When the block that `tg link` wrote holds nothing else, the block SHALL go with its last line.

#### Scenario: Last evidence of a section
- **WHEN** evidence is added with `tg link --write` to a section without any, and removed with `tg unlink --write`
- **THEN** the file has the same bytes as before

#### Scenario: One of two quotes
- **WHEN** a section cites two turns and `tg unlink ... --write` names one of them
- **THEN** only that line is gone and the block keeps the other
