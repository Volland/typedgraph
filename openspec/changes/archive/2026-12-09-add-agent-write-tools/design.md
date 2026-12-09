## Context

lat.md files are typed per file (`type: Decision` in the frontmatter), and each `##` section is a node whose leading paragraph comes first and whose typed edges are `- type:: [[target]] {props}` list lines. `Templates/<Type>.md` holds a note-level skeleton (`# {{title}}`, `##` headings, declared elements, empty edge lines). The MCP server wraps CLI commands in-process (`createTgMcpServer`), and every tool is annotated read-only today. `tg ontology check` already reports edges the ontology does not allow; `tg check` reports links that do not resolve and leading paragraphs that break the 250-character rule.

## Goals / Non-Goals

**Goals:**
- An agent can record a decision, constraint or concept and link code intent in one call, with the result valid by construction.
- Every write is a reviewable diff before it happens and a plain markdown change after.
- Writes cannot damage what people wrote.

**Non-Goals:**
- Editing or deleting existing sections, prose or edges; a person does that in the editor.
- Writing `@tg:` annotations into code; agents edit code with their own tools, and `tg check` validates the result.
- Writing to the schema folder or templates.
- A server-side store or queue of proposals; the git branch is the queue.

## Decisions

**1. CLI commands first, MCP tools wrap them.** `tg record` and `tg link` are ordinary commands, and `tg_record` and `tg_link` call them in-process like every other tool. Motivated by the existing design of `createTgMcpServer`, where tools are the CLI commands, so the CLI, scripts and agents cannot disagree.

**2. Validate the edited document, not the inputs.** The command builds the new file text, parses the project with that text in place of the file, and runs the same checks as `tg check` and `tg ontology check` restricted to the new section or edge line. A finding aborts the write. Rejected: validating arguments separately, which duplicates the parser's rules and drifts from them.

**3. Validate what the parser sees, not what the arguments say.** The set of added edges is the difference between the edges parsed from the original file and from the edited one. Every added edge is checked, and the MCP refusal of `decided_by` applies to it, even when it arrived inside `--summary` or `--body`. Inputs are also hardened up front: a title with a line break, `[[`, `]]` or a leading `#`, a summary with a blank line or a line that parses as a heading or edge, and `--props` that are not a flat mapping are rejected with exit 2. Rejected: escaping input text, which changes what the caller asked to write.

**4. Append-only edits at fixed points.** A new section goes at the end of its file at the heading level of the file's other sections. A new edge line goes after the section's last edge line, or after its leading paragraph when it has none. Nothing else moves, so diffs are minimal and reviews easy. Rejected: re-rendering whole sections from a model, which would rewrite people's formatting.

**5. Dry run returns a base hash; apply checks it.** The hash is SHA-256 of the file text. Without `--base`, `--write` applies to the current text after validating again. With it, a mismatch aborts with "changed since dry run". This gives agents optimistic concurrency against a person editing the same file.

**6. Placement by type.** `tg record Decision` writes to the one lat.md file typed `Decision`; with several, it asks for `--file`; with none, it creates `<docs>/<plural>.md` with `type: Decision`, where the plural is the type in lower case with `y` after a consonant turned into `ies`, `es` added after `s`, `x`, `ch` or `sh`, and `s` otherwise (`decisions.md`, `policies.md`). The new file's entry is appended to the docs index (`lat.md/lat.md`) as `- [[<name>]] — <type> sections`, the one edit of an existing file besides the target. `--file` may name a file whose type list includes the type.

**7. Paths are resolved before they are trusted.** The target path is resolved with `realpath` (its parent folder for a new file) and must lie inside the resolved docs folder; a symlink anywhere on the way that leaves it is refused. Writes go to a temporary file in the same folder and are renamed into place after the base hash is checked once more, so a reader never sees half a file. The MCP server queues writes and applies one at a time.

**8. Templates shape sections.** The type's template is read, its `#` title dropped and its headings demoted by one level, `{{title}}` filled, and edge lines kept only when `--edge` fills them. Required elements and headings the ontology declares are kept, so the new section passes the document shape checks. `--body` replaces the template body; it must still satisfy them.

**9. Provenance through the team ontology, not a new mechanism.** `tg mcp --proposed-by "[[team#Claude]]"` (written by `tg init` when `Types/team-types.md` exists and a `TeamAgent` note is chosen) makes every MCP write add `proposed_by::`. Through MCP, any `decided_by` edge is refused. On the CLI a person may write `decided_by`. `tg mcp` refuses to start (exit 2) when the `--proposed-by` target does not resolve to a note typed `TeamAgent`. Constrained by [[openspec:tg-agent-integration#Team ontology template]]. MCP's own refusal is a guard rail, not a security boundary: an agent with file tools can still write `decided_by` by hand, which the Phase B Action should catch by comparing added `decided_by` lines with the pull request's human approvers.

## Risks / Trade-offs

- [Agents flood the docs with low-value sections] → Dry run by default and the PR as the gate; the `tg-docs` skill says to record only decisions with a rejected alternative or a constraint that binds code.
- [Two agents append to the same file] → The base hash turns the second write into a conflict, which the agent resolves by running the dry run again.
- [Templates without a `{{title}}` or with note-only frontmatter] → Template frontmatter is ignored for sections; a template that cannot be demoted falls back to the summary alone, with a warning.

## Migration Plan

Additive. Existing MCP clients see two new tools. `tg upgrade` adds `--proposed-by` to the MCP entry only when the project already has the team ontology and a `TeamAgent` note to name.
