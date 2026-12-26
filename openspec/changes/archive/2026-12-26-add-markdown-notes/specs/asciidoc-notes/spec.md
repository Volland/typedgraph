# Spec Delta

## MODIFIED Requirements

### Requirement: Hosts index AsciiDoc notes
The Obsidian plugin, the VS Code extension, the sidecar and the `tg` CLI SHALL index `.adoc` notes alongside Markdown notes. Vault hosts SHALL index them by default with a setting to turn them off. The Obsidian plugin SHALL NOT register itself as the editor for `.adoc` files. The CLI SHALL read `.adoc` files matched by the `notes` entries, globs or folders, of its config as notes and SHALL NOT scan `.adoc` files as source code.

#### Scenario: Obsidian graph
- **WHEN** a vault contains `book/ch03.adoc` with `type: Chapter`
- **THEN** a Cypher query `MATCH (c:Chapter) RETURN c` in a `graph-query` block returns it

#### Scenario: Setting off
- **WHEN** AsciiDoc indexing is turned off in a vault host
- **THEN** no `.adoc` file appears in the graph

#### Scenario: CLI notes glob
- **WHEN** the `tg` config has `notes: ["book/**/*.adoc"]`
- **THEN** `tg check` validates links in those files and reports no code annotations for them
