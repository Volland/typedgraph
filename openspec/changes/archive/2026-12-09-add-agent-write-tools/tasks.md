## 1. Section writer

- [x] 1.1 In `packages/core/src/latmd/`, find a section's last edge line or leading paragraph end and a file's section heading level; insert text there and nowhere else
- [x] 1.2 Template shaping: read `<templates>/<Type>.md`, drop the title, demote headings, fill `{{title}}`, keep only filled edge lines
- [x] 1.3 Placement by type and creation of `<docs>/<plural>.md`; annotate with `@tg: implements:: [[openspec:tg-write#Section placement]]`
- [x] 1.4 Docs index entry for a new file; annotate with `@tg: implements:: [[openspec:tg-write#Docs index entry]]`

## 2. Commands

- [x] 2.1 `tg record`; annotate with `@tg: implements:: [[openspec:tg-write#Record command]]`
- [x] 2.2 `tg link` with `--props`, `--negative` and the no-op case; annotate with `@tg: implements:: [[openspec:tg-write#Link command]]`
- [x] 2.3 Validation of the edited project; annotate with `@tg: implements:: [[openspec:tg-write#Validated before writing]]`
- [x] 2.4 Input checks for title, summary and props; annotate with `@tg: implements:: [[openspec:tg-write#Hardened inputs]]`
- [x] 2.5 Added edges as the parse difference, fed to validation and the MCP refusals; annotate with `@tg: implements:: [[openspec:tg-write#Added edges from the parse]]`
- [x] 2.6 Dry run diff, SHA-256 base and `--base` check; annotate with `@tg: implements:: [[openspec:tg-write#Dry run and base hash]]`
- [x] 2.7 `realpath` containment, symlink refusal and append-only guards; annotate with `@tg: implements:: [[openspec:tg-write#Write scope]]`
- [x] 2.8 Temporary file and rename with a second hash check, and a write queue in the MCP server; annotate with `@tg: implements:: [[openspec:tg-write#Atomic writes]]`
- [x] 2.9 `--proposed-by` (refusing a target that is not a `TeamAgent`) and the MCP refusal of `decided_by`; annotate with `@tg: implements:: [[openspec:tg-write#Proposed by agents]]`

## 3. MCP

- [x] 3.1 `tg_record` and `tg_link` in `createTgMcpServer` with `apply` and `base`, tool annotations, `outputSchema` and `structuredContent`, and `tg mcp --proposed-by`; annotate with `@tg: implements:: [[openspec:tg-write#Write MCP tools]]` and keep `@tg: implements:: [[openspec:tg-agent-integration#MCP server]]`
- [x] 3.2 `tg init` and `tg upgrade` add `--proposed-by` to the MCP entry when the team ontology and a `TeamAgent` note exist
- [x] 3.3 A write step in the `tg-docs` and `tg-team` skills: when to record, always dry run first, never `decided_by`

## 4. Tests

- [x] 4.1 A test per scenario on a fixture project with the code and team ontologies, each with `@tg: verifies:: [[openspec:tg-write#<Requirement>#<Scenario>]]` directly above the `it(`
- [x] 4.2 Test the modified scenario with `@tg: verifies:: [[openspec:tg-agent-integration#MCP server#Write tools marked]]`
- [x] 4.3 A property test that any successful write keeps every earlier line in order, and a fuzz test feeding random titles, summaries, bodies and props that asserts no unvalidated edge is ever written
- [x] 4.4 Test specs in `lat.md/tests/` with `@lat:` refs

## 5. Docs and checks

- [x] 5.1 Record the design's decisions as typed `Decision` sections with `motivated_by` edges; document the commands in `lat.md/cli.md` with `tg-write` in its `openspec:` frontmatter; update [[cli#Agent integration]]
- [x] 5.2 Run `tg check`, `lat check`, `tg ontology check` and `tg trace tg-write --gaps` and close every gap
