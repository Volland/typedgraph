---
name: tg-docs
description: Write and maintain the lat.md/ documentation folder as a typed graph with the tg CLI - typed files (Decision, Requirement, Constraint, ...), named edges with properties between sections, requirements and code, checked against the project ontology in {{schema-folder}}. Use when creating, editing or reviewing files in lat.md/, recording a decision or constraint, or linking code to docs with @lat or @tg comments.
---

# Maintaining lat.md/ as a typed graph

`lat.md/` records what the project does and why. With `tg` it is not just linked Markdown: files have **types**, links have **names and properties**, and the project's **ontology** in `{{schema-folder}}` says which types and edges exist. Plain untyped sections and bare wiki links are what lat.md already gives you; use the graph.

## Workflow

1. **Learn the vocabulary.** `tg ontology` lists the types, the edge types with their endpoints, and the properties each edge takes, each with a description of what it means, plus the headings and XML elements a section of each type may hold. Read it once per session, and again whenever you need a relation you have not used yet. The project may have added its own types and edges to `{{schema-folder}}`: prefer a fitting domain type over a generic one.
2. **Find what exists.** `tg search "<topic>"`, then `tg section "<id>"`. For the docs that bind a piece of code, run `tg context <file or path#symbol>`: it ranks the constraints, decisions, requirements and debt reached through typed edges and cites each with its file and line. Extend a section instead of duplicating it. For relations, ask the graph: `tg cypher "MATCH (s {title: '<title>'})-[r]-(x) RETURN type(r), x.title, r"`.
3. **Write typed.** Put new content in the file whose `type:` matches it (`decisions.md` for a Decision, `constraints.md` for a Constraint, ...); create the file with the right `type:` frontmatter if it does not exist, and list it in the index. To add a whole section or one edge line, prefer `tg record <Type> --title ... --summary ... --edge "type:: [[target]]"` and `tg link <section> <edge-type> <target>` (or the `tg_record` and `tg_link` MCP tools): they place the section, fill the type's template, update the index and check links and the ontology before writing. Run them without `--write` first, read the diff, then apply with `--write --base <hash>`. To remove an edge, use `tg unlink <section> <edge-type> <target>`, with `--props '{ticket: "…"}'` when several edges share the type and target and `--negative` for one with a minus. Record only a decision with a rejected alternative or a constraint that binds code.
4. **Name every relation** as a typed edge line after the section's leading paragraph, with the facts about the relation as properties.
5. **Link the code**: `// @tg: implements:: [[...]]` above the declarations that realize the section or requirement.
6. **Check**: `tg check` (links, structure){{if:lat-integration}}, `lat check` (lat.md's own validator){{end}} and `tg ontology check` (edge names, endpoints, properties) until {{if:lat-integration}}all three{{else}}both{{end}} pass.

## Typed files

```markdown
---
type: Decision            # or [Requirement, Scenario] for a mixed file
---
# Decisions
```

Every section below the title gets the label, so `MATCH (d:Decision)` finds it. Pick the type by what the text *is*:

| The text says | Type |
| --- | --- |
| we chose X over Y because Z | `Decision` (an ADR is one) |
| the system SHALL ... | `Requirement` |
| given / when / then, a checkable example | `Scenario` |
| a rule nobody here chose: law, SLA, platform limit | `Constraint` |
| what a domain term means exactly | `Concept` |
| a unit of work moving intent and code together | `Change` |

## Typed edges

After the leading paragraph, one edge per line. Each is an ordinary `[[wiki link]]` for `tg check` and a named edge in the graph:

```markdown
## Short-lived access tokens

Access tokens expire after 15 minutes and refresh tokens rotate on every use.

- motivated_by:: [[constraints#Session limit]] {weight: primary}
- supersedes:: [[decisions#Long-lived sessions]] {since: "2.3", reason: "audit finding"}
- -contradicts:: [[decisions#Stateless gateway]] {ticket: "PLAT-481", until: "2026-Q4"}
```

- The edge starts at the section the line is in and ends at a section, a spec requirement or scenario of any framework (`[[openspec:auth#Token expiry]]`, `[[speckit:001-auth#FR-001]]`, `[[kiro:auth#Requirement 1#1.2]]`, `[[adr:0003]]`), or code (`[[src/auth/token.ts#refresh]]`).
- Use only edge names `tg ontology` lists. The direction matters: `motivated_by` goes from the Decision to its reason.
- **Facts about the relation go in `{...}`**: dates and versions (`since`, `until`), tickets, `confidence`, `strength`, `weight`, `reason`. Use the properties the edge type declares; a sentence may explain more, but only a property can be queried.
- A leading `-` (`-contradicts::`) means a known conflict, and nothing else.
- **A relation with no name in the ontology** is a schema change: add an edge type to the schema note in `{{schema-folder}}` (`from`, `to`, `properties`) and use it. Do not invent a one-off synonym.
- **An edge readers do not see** goes in a comment on a line of its own, one edge per line: `<!-- @tg: motivated_by:: [[constraints#Session limit]] {since: "2.3"} -->`. Prefer visible edge lines; hide one where the page is written for people who do not know the graph.

## Parts inside a section: elements

A section can mark its parts with XML elements that the ontology declares for its type, such as a Decision's `<option>`, a Requirement's `<rule>` or `<example>`, or a Constraint's `<exception>`. `tg ontology` prints each tag with its attributes and what it means. Put the tags on their own lines with blank lines inside, so the Markdown and links in between are still read:

```markdown
## Short-lived access tokens

Access tokens expire after 15 minutes and refresh tokens rotate on every use.

<option id="redis-sessions" outcome="rejected">

Server sessions in Redis: one more stateful service to run.

- motivated_by:: [[constraints#Session limit]]

</option>
```

- **An `id` makes a part addressable**: `[[decisions#^redis-sessions]]` from docs, `// @tg: implements:: [[requirements#^lockout]]` from code, `[[adr:0003#^redis]]` or `[[openspec:auth#^lockout]]` in spec files. Ids are unique per file; `tg check` reports a missing or repeated one.
- **A typed edge line inside an element starts at the element**, not at its section, so the reason belongs to the option it explains.
- **Choose the smallest thing that answers the question.** Keep prose when nothing points at the part and nobody checks it. Use an element when the part lives only inside its section but something must link to it, query it or check it (an option, a rule, an exception). Use a heading when readers navigate to it. Use a separate typed section when it has its own life: its own edges from several places, its own status, or more than a few paragraphs.
- Give an element an `id` only when something links to it; an element without an `id` stays text unless the ontology gives its tag a `type`.
- `tg ontology check` reports attribute values outside the declared ones, unclosed tags, and elements or headings a type marks `required`.
- **Nesting follows the declaration.** A tag that `tg ontology` lists under another element's `elements:` (an `<input>` under `<example>`) means something only inside that element. A type's own tags mean the same at any depth, and a wrapper such as `<details>` changes nothing.
- **Declaring a new tag is a schema change in `{{schema-folder}}`**: a mapping under the type's `elements:` with a `description`, its `attributes` (each with only `values`, `required`, `kind` or `description`; every element already has `id`), and nested `elements` if it has parts. Add `required: true` or `many: false` only when a document is wrong without them. Write a plain string only for a tag that has nothing but a description.

## Rules `tg check` enforces

- Every section starts with a leading paragraph of at most 250 characters (wiki-link text not counted), before any child heading or edge list.
- Every `[[link]]` resolves: to a section id, to an element id (`file#^id`), to a source file, or to a symbol (`file#Class#method`).
- Every folder has an index file named after it (`lat.md/lat.md`, `tests/tests.md`) listing its children as `- [[name]] — description`.
- Files with `require-code-mention: true` in frontmatter need an `@lat:` or `@tg:` comment in code for every leaf section.

`tg ontology check` adds: every typed edge (in docs and code) uses a declared edge type, its source and target types are allowed, and its properties are declared with allowed values.

## Section ids

`lat.md/dir/file#Heading#Sub` is the full id. `file#Heading#Sub` works when the file name is unique. Matching ignores case. A level-1 heading can be skipped: `file#Sub`.

## Typed edges in code

`// @tg: implements:: [[decisions#Short-lived access tokens]] {since: "2.3"}` makes a named edge from the next declaration. Use `-type::` for a negative edge. A bare `// @tg: [[x]]` or `// @lat: [[x]]` is a plain link; prefer a named one.

Spec requirements are targets too (see the `tg-trace` skill for each framework's ids): `// @tg: implements:: [[openspec:auth#Login]] {confidence: partial}` on code, `// @tg: verifies:: [[openspec:auth#Login#Expired token]] {level: integration}` above a test call (it attaches to the test, with its name). `tg check` rejects a target that does not resolve and suggests the nearest one; `tg trace [capability] --gaps` lists requirements with no implementation or unverified scenarios.

## Evidence from agent sessions

With sessions enabled (`tg sessions enable`), a section may cite the agent session it came from. Session links go only in an evidence block after the leading paragraph, because lat.md's own validator reports a `session:` link anywhere else as broken:

```markdown
<!-- tg:evidence
- evidenced_by:: [[session:claude/5f1c2a9e#t42]] {quote: "don't cache tokens on disk", at: 2026-12-10}
-->
```

Each line needs a `quote` of at most 200 characters, in the turn's own words. `tg record --edge` and `tg link … evidenced_by session:…` write the block for you and refuse a quote the cited turn does not hold. The transcript is evidence; the section stays the source of truth. The `tg-harvest` skill finds candidates.

## Test specs

Describe tests as leaf sections in `lat.md/tests/*.md` typed `Scenario`, link each to what it proves with `- refines:: [[requirements#...]]` or an OpenSpec requirement, and put exactly one `@lat:` comment next to the test that covers each.

## Review checklist

When reviewing a change to `lat.md/`, ask:

- Is every new file typed, and is each section in the file its type says?
- Is every relation written as a typed edge with a declared name, not only as prose?
- Are options, rules and exceptions that something must point at marked as elements with ids, and is the rest left as prose?
- Do the facts that belong on the relation (since, ticket, strength) appear as properties?
- Does `tg ontology check` pass?
