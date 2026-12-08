## Why

The project calls the typed graph agent memory, but every tool of `tg mcp` and the sidecar is read-only. An agent that makes a decision, finds a constraint or links code to a requirement has to hand-edit markdown, guess the section layout and edge syntax, and hope `tg ontology check` passes afterwards. Most do not try. The roadmap has named this the main gap since Oct 8, 2026. The team ontology (0.29) already gives the governance: an agent may be `proposed_by`, only a `Member` may be `decided_by`, and the pull request is where a person decides.

## What Changes

- New command `tg record <Type> --title <t> --summary <s> [--body <md>] [--edge "<type>:: [[target]] {props}"]... [--file <path>] [--proposed-by <target>] [--write] [--base <hash>]`: adds a typed section to the lat.md file of that type (or `--file`), shaped by the type's template, with typed edge lines.
- New command `tg link <section> <edge-type> <target> [--props <yaml>] [--negative] [--write] [--base <hash>]`: adds one typed edge line to an existing section.
- **Dry run by default:** both print a unified diff and a base hash per touched file; `--write` applies it, and with `--base` refuses when the file changed since the dry run.
- **Validated before writing:** the type and edge type must be declared, endpoints allowed, required properties present, targets resolvable, the title new in its file and the summary a valid leading paragraph (at most 250 characters). The edges checked are the ones the parser finds in the edited file and not in the original, wherever they came from, so an edge line smuggled into `--summary` or `--body` is held to the same rules. Any finding means nothing is written.
- **Hardened inputs:** the title is one line without link brackets or heading markers; the summary is one paragraph with no edge or heading line; `--props` is a flat YAML mapping of scalars and lists.
- **Append-only and scoped:** only new sections and new edge lines, only under the docs folder after resolving symlinks; never code, the schema folder, templates or existing prose. A new docs file also gets its one line in the docs index (`lat.md/lat.md`), so `tg check` and `lat check` pass. An edge already present is a no-op.
- **Atomic:** each file is written to a temporary file and renamed into place after the base hash is checked again; the MCP server applies one write at a time.
- **Agents propose, people decide:** with the team ontology, writes carry `proposed_by`; through MCP, `decided_by` edges are refused.
- MCP tools `tg_record` and `tg_link`, annotated not read-only, not destructive and closed-world (`tg_link` idempotent), dry-run unless `apply` is true, with structured results under an `outputSchema`.

## Capabilities

### New Capabilities
- `tg-write`: the record and link commands, placement, validation, dry run and concurrency, write scope, provenance and the two MCP tools.

### Modified Capabilities
- `tg-agent-integration`: [[openspec:tg-agent-integration#MCP server]] no longer says every tool is read-only; write tools are marked as such.

## Impact

- `packages/cli`: `src/commands/record.mts`, `src/commands/link.mts`, a section writer on the lat.md parser in `packages/core/src/latmd/`, the diff printer in `src/diff.mts`, the template reader used by `tg gen`; `tg mcp --proposed-by`; both tools in the MCP server; a write step in the `tg-docs` and `tg-team` skills.
- lat.md: [[cli#Agent integration]], [[cli#Code ontology#Typed docs]], [[code-ontology]], a new section in `lat.md/cli.md`, test specs.
- Binding decisions: [[architecture#Source of truth]] (markdown stays the source of truth; tools edit it, never a store), [[cli#Code ontology#Typed docs]], [[openspec:tg-agent-integration#Team ontology template]] (only people decide).
- Requirements added: [[openspec:tg-write#Record command]], [[openspec:tg-write#Section placement]], [[openspec:tg-write#Link command]], [[openspec:tg-write#Hardened inputs]], [[openspec:tg-write#Validated before writing]], [[openspec:tg-write#Added edges from the parse]], [[openspec:tg-write#Dry run and base hash]], [[openspec:tg-write#Atomic writes]], [[openspec:tg-write#Write scope]], [[openspec:tg-write#Docs index entry]], [[openspec:tg-write#Proposed by agents]], [[openspec:tg-write#Write MCP tools]]. Modified: [[openspec:tg-agent-integration#MCP server]].
