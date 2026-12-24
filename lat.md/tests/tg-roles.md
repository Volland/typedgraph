---
type: Scenario
openspec: [tg-roles]
lat:
  require-code-mention: true
---
# TG Roles Tests

Test specifications for the roles of `.tg/config.json`: the config and visibility in `packages/core/test/roles-config.test.ts` and `roles.test.ts`, `tg role` and the ontology check in `packages/cli/test/roles.test.ts`. See [[cli#Roles]].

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
