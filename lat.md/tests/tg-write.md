---
type: Scenario
openspec: [tg-write]
lat:
  require-code-mention: true
---
# TG Write Tests

Test specifications for `tg record`, `tg link` and the `tg_record` and `tg_link` MCP tools, in `packages/cli/test/write.test.ts`, on a fixture with the code, core and team ontologies. See [[cli#Agent writes]].

## Record command

A recorded decision ends its file with the summary, the edge and the template's demoted headings, without the template's empty edge lines, and `tg check` and `tg ontology check` still pass.

## Section placement

Two files of the type need `--file`; a type without a file gets `<docs>/<plural>.md` with its frontmatter and title; plurals follow the y, s, x, ch and sh rules.

An absolute `--file` names the same file as its path from the project root, and one outside the docs folder exits 2.

## Link command

An edge goes after the leading paragraph, a second one after the first, a negative edge stays outside an element, and the same edge again is a no-op that writes nothing.

It is also one with the target spelled as a full id or in another case; code symbols that differ in case stay two targets.

## Hardened inputs

An edge line in the summary, nested props, and titles with link brackets, a leading `#`, a line break or over 120 characters exit 2 with nothing written.

## Validated before writing

An edge the ontology does not allow, a broken link, a summary over 250 characters, an undeclared type and a title already in the file are findings, exit 1, with nothing written.

## Added edges from the parse

A `decided_by` line hidden in an MCP body is refused, and a body edge with the wrong target type is reported like an `--edge`.

## Dry run and base hash

A dry run prints the diff and base and writes nothing; a `--base` from before a person's edit is refused, and the current base applies.

## Atomic writes

Two concurrent MCP writes with the same base: one is written, the other reports that the file changed since the dry run.

## Write scope

A file outside the docs folder and a symlink out of it exit 2. Over 25 seeded random titles, summaries and bodies, every earlier line stays in order, no `decided_by` is written, and the project stays clean.

## Docs index entry

Creating `concepts.md` appends exactly `- [[concepts]] — Concept sections` to the docs index, and the index check passes.

## Proposed by agents

An MCP server started with a proposer adds `proposed_by`, `tg mcp` refuses a `Member` as proposer, `tg_link` refuses `decided_by`, a person may write it on the command line, and `tg init` names the one `TeamAgent`.

## Write MCP tools

A dry run returns the diff and base without writing, `apply` with that base writes and lists the file, and only the two write tools are not read-only.

## Drawings and code sources

Scenarios for drawings and for edges written into or taken out of code, in `packages/cli/test/drawings-and-code-writes.test.ts`.

### Drawn text is not an edge

A drawing's text makes no edge, its broken links are reported, and `tg link` refuses to write into it.

### Comment attaches to the declaration

`tg link` from a method or a decorated Python member writes a comment that the scanner attaches to it, and refuses disallowed types, missing targets and paths outside the project.

### Unlink restores the file

Removing what link added gives the original bytes back, in docs and in code, and a shared comment line keeps its other edges.

### Unlink picks the edge

Some of its properties name an edge, an exact match wins and `{}` is the plain edge; different matches are refused without `--all`, in docs and in code.

### Unlink lists similar edges

When only an edge with other properties or the other sign exists, `tg unlink` lists it and exits 2 instead of saying there is nothing to do.

### Unlink in a comment

`tg unlink` removes a hidden edge with its comment, and refuses a line that opens or closes a comment of several lines.

### Unlink evidence

`tg unlink` removes an edge to a session from the evidence block, and the block with its last line, which gives the bytes back that `tg link` started from. A block that holds a person's note stays.
