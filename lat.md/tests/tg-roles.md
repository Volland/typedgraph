---
type: Scenario
openspec: [tg-roles]
lat:
  require-code-mention: true
---
# TG Roles Tests

Test specifications for the roles of `.tg/config.json`. See [[cli#Roles]].

The config, visibility and limited graph are tested in `packages/core/test/roles-config.test.ts` and `roles.test.ts`, `tg role` and the ontology check in `packages/cli/test/roles.test.ts`, the role server in `role-mcp.test.ts`.

## Role config

How the `roles` object is read and checked.

### Minimal role

A role with only a purpose is valid, hides nothing, and has the default budget and marker appearance.

### Schema describes roles

The JSON Schema describes every role key, and accepts and rejects the same values as tg.

### Broken role dropped whole

A role with a misspelt key or an invalid folder is left out with its reason; the other roles and config keys stay.

### Roles that cannot be read

A `roles` value that is no object, or a config that is not JSON, says that no role can be read, not that there are none.

## Visibility

Which nodes of the intent graph a role sees.

### Two queries combined

A role sees what any of its queries returns, sections and requirements alike.

### Nodes, paths and lists only

Queries may return nodes, paths, lists and null; a property, an edge or a number makes the role fail, and an empty `select` sees nothing.

### Selected requirement

A selected requirement brings its scenarios, unless their type is excluded.

### Elements and child sections

A selected element brings the section that holds it; a selected section does not bring its child sections.

### Unset property

A comparison with an unset property selects nothing, and the `coalesce` form selects the node.

### Exclude wins over select

A selected node in an excluded folder stays hidden, whatever the case or form of the folder; a path that only starts alike does not match.

### Exclusion passes down

Everything an excluded node contains is hidden with it.

### Subtypes, aliases and second labels

Excluding a type hides its subtypes, works by alias, and hides a node of which only one label is excluded.

### Code stays visible

No query, folder or type rule hides a code node.

### Graph of notes

Visibility works on a graph of notes, which have no `Section` label.

## Redaction

How hidden content appears in ids, links and text.

### Stable markers

A marker names the role, the type and an opaque id that is the same in every run and differs between roles.

### Excluded under title

With `outside: title` an unselected node shows its type and title, an excluded one only a marker.

### Ancestor in a visible id

The id of a visible child may name an unselected parent, never an excluded one.

### Typed edge lines

A typed edge to a hidden node keeps its name with a marker, or loses its line when silent; other targets on the line stay.

### Alias of a hidden link

The alias goes with the link, in prose, tables, code blocks and source comments.

### Reference and HTML links

Reference links, their definitions and HTML links to a hidden node are redacted like inline ones; other brackets stay.

### Excluded elements

An element of an excluded type is cut out of the visible section around it.

## Full text

The whole source of a requirement or scenario, from the spec index.

### OpenSpec

A requirement gives every paragraph and a scenario its steps, while the `text` property in the graph stays the first paragraph.

### Scenario of a change

A scenario that a change adds to an existing requirement is read from the change's file.

### Other frameworks

Spec Kit, Kiro, GSD, BMAD, OpenFlow and ADR items each give their own text and nothing of their neighbours.

## Command

What `tg role list`, `show` and `resolve` print, and their exit codes.

### List of roles

Each role is listed with purpose, counts and size, as text and JSON.

### One broken role

A broken role is listed with its error beside the others, and the exit code is 1.

### Larger than its budget

A role over its budget shows both numbers and a hint to narrow `select`, with exit 0.

### Unknown role

An unknown name exits 2 with the closest name and the declared roles.

### Broken role unusable

A role with a misspelt `exclude` exits 2 naming the key and prints nothing of the project.

### Other roles survive

A valid role can be shown beside a broken one.

### Unreadable config

With a config that is not JSON, or `roles` that is no object, every subcommand exits 2 with the reason.

### Content without what is hidden

No word planted in the title, text or alias of an excluded section occurs in the content, the preview or the JSON.

### Unselected parent only in ids

The title of an unselected section occurs only inside the id of a visible section below it, and its text nowhere.

### Scenario steps

The content holds the whole requirement and the `WHEN` and `THEN` lines under each scenario's id.

### Draft under review

The files of the subject follow the redacted text as written, and the change's pending requirements occur only there.

### Archived change

An archived or unknown subject exits 2 and lists the active changes; `--subject` without `--content` is a usage error.

### Cited marker

A marker taken from the content resolves to the id, type, file and line of the hidden section.

### Renamed section

A marker of a section that was renamed exits 1 and says so.

### Marker of an undeclared role

A marker whose role name is mistyped exits 1 and names the nearest declared role instead of a renamed section.

## Ontology check

The findings on roles in `tg ontology check`.

### Names in a query

Labels and edge types are found in patterns, conditions and projections.

### Renamed type

A type or edge type nobody declares is `role-unknown-name`, with the closest declared name.

### Names of the graph

`Section`, `CodeFile`, `contains` and `references` are known without being declared.

### Alias and inverse

Declared type aliases and inverse edge names are known.

### Empty and broken roles

A role that sees nothing is `role-empty` and a broken one `role-invalid`, and `--ignore` leaves either out.

### Nothing of the type yet

A role that selects scenarios in a project without any is not reported as empty.

## Limited graph

The graph `tg_cypher` queries behind a role.

### Hidden decisions

A hidden node keeps its labels and has a marker id, `hidden: true` and no other property; `title` adds the title of an unselected one, never of an excluded one.

### Link in a visible summary

Links to hidden nodes in the text of visible ones are redacted, and a link that a shortened text cut off is dropped.

### Count behind a silent role

Silently hidden nodes and their edges are absent, so counts and paths do not see them.

### Edges at a hidden node

An edge at a hidden node stays, without its properties and without an id that names the node.

## Role results

What `tg_locate`, `tg_section`, `tg_refs`, `tg_search` and `tg_expand` give behind a role.

### Command without role support

A command that does not support roles, such as `tg check`, fails when a role is set and prints nothing.

### Hidden section by id

A hidden id is answered with its marker and type, or its type and title where the role shows titles; an excluded one keeps the marker.

### Hidden section behind a silent role

Behind a silent role a hidden section or requirement gets the same answer from every tool as an id that does not exist.

### References of a requirement

`tg_refs` and `tg_expand` answer the id of a visible requirement with its references and location, and a hidden one with its marker.

### Link in a hidden element

A link written inside an element the role hides is in neither section's references from `tg_refs` or `tg_section`; a role that sees the element gets it.

### Hidden element by id

The id of a hidden element gets its marker, or behind a silent role the answer of an unknown id, and links to it do not count as references of its section.

### Markdown notes

A visible Markdown note is found, read and used as a target; a hidden one gives no title, heading, alias or text, also through a link whose name a docs file shares.

### Search with hidden matches

A search returns the visible matches and says how many of each type are hidden, or their titles, or nothing.

### Search finds a requirement

A word of a scenario's steps finds the scenario with its spec id, which `tg_section` prints.

### Search behind a narrow role

A search behind a role embeds nothing but the query and leaves every section in the embedding cache.

### Ontology join behind a role

`tg cypher --ontology` behind a role returns no hidden text in any row, has no instances of an excluded type behind a silent role and marker-only ones behind a marker role, and gives redacted type descriptions without template links.

### Ontology query behind a role

`tg ontology cypher`, and `tg_cypher` with `ontology: "only"`, return every type and edge type `tg ontology` lists to the role, with redacted descriptions, no template links and no sections.

## Role context

What `tg_context` gives behind a role.

### Hidden decision binds the code

A hidden decision that binds the target is an item with its marker and type; its text, title and file are in no field, also not in `supersededBy`.

### Hidden target

A hidden target is answered with its label, or like an unknown one behind a silent role.

### Omitted items

A hidden item that the budget leaves out is listed by its marker.

### Edge of a hidden node

A visible item reached from a hidden node has none of the properties that node wrote on the edge.

### Hidden AsciiDoc note

A hidden AsciiDoc note is refused as a target, by file or by section, and a link to one without sections is redacted.

### Budget cap

The role's budget is the default and the most a caller can ask for.

## Role server

How `tg mcp --role` starts and what it serves.

### Tools behind a role

The server lists exactly eight read-only tools, also with sessions enabled, and none takes a role, sessions, episodes or a check.

### Silent role

The instructions of a silent role do not say that anything is hidden.

### Ontology without findings

`tg_ontology` names types and edge types, and nothing outside the schema folder: no template, and links in descriptions are redacted.

### Unknown role

An unknown role, one with a query that fails, and `--proposed-by` next to `--role` each exit 2 with the reason.

### Role that only hides

A role without `select` is not served.

### Config edited while running

The server keeps hiding what it hid at the start when the config changes.

### Docs edited while running

A new section or spec shows in the next call; the graph is built once for ten calls and one edit more.

### Ignored files edited while running

The snippet of a linked source file that git ignores is read again at each call.

### Role that fails later

Once a query of the role fails on changed docs, every tool returns an error and no content.

## Leaks

Whether a word planted in hidden content comes out anywhere.

### No tool gives hidden text

Words planted in a hidden title, text, alias and edge property stay out of every answer of all eight tools, for each `outside`, for excluded and unselected sections, in text and JSON.

## Read guard

`tg hook claude PreToolUse --role <name>`, in `packages/cli/test/role-agent.test.ts`.

### Read a docs file

Docs, specs, notes and `.tg/` are blocked for `Read`, `Grep` and `Glob`, whatever the form, case or symlink of the path, also in a `tg.md/` folder.

### Search the whole project

`Grep` on any folder that holds docs is blocked, also without a path, and the message asks for a source folder.

### Read source code

Source code, other documents and `Glob` over the project are allowed.

### Unreadable input

Input that is not JSON, names no tool or path, or comes from outside a project is blocked; the edit hook stays silent on the same input.

### Git worktree

The docs of a git worktree are blocked, whether the call names them, runs in the worktree or searches a folder that holds it; its source and drafts stay readable.

### Broken config

While `.tg/config.json` cannot be read every call is blocked, since that file names the notes.

### Excluded folder

The folders a role excludes are blocked, whatever the case or symlink of the path, and `Grep` above one does not name it. The draft stays readable, and a role without the rule reads the folder.

### Excluded folder in a worktree

An excluded folder is blocked in a git worktree when either the main checkout or the worktree declares the role.

### Guard for an unknown role

A role that no project of the call declares, or that is broken, blocks every call and is named.

### Read the draft under review

The files of one active change can be read, searched and listed.

### Read an archived change

Archived changes and the changes folder are blocked, and so is any way out of an active change by `..` or a symlink.

## Agent file

`tg role agent <name>`, in `packages/cli/test/role-agent.test.ts`.

### Print the file

The agent has `Read`, `Grep`, `Glob` and its own server's tools, no project instructions, and the read guard; printing it writes nothing.

### Role the server refuses

A role that `tg mcp --role` refuses gets no agent file, with the same message.

### Edited file

`--write` replaces a file it generated, and keeps one changed by hand, shows the difference and exits 1.
