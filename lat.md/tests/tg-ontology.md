---
type: Scenario
lat:
  require-code-mention: true
---
# TG Ontology Tests

Test specifications for typed edges in docs, `tg ontology` and its check, and the ontology-aware agent guidance described in [[cli#Code ontology]].

## Typed edges in docs

Typed edge lines in doc sections become named edges in the section graph.

### Decision motivated by a constraint

A `motivated_by::` line with `{since: 2}` gives a `motivated_by` edge carrying `since`, `tg check` still passes, and no plain `references` edge joins the two sections.

### Negative edge to a requirement

A `-contradicts::` line to an `openspec:` requirement gives a `contradicts` edge with sign -1 and its `ticket`.

### Code fence ignored

A typed edge line inside a fenced code block adds no edge.

## Ontology listing

`tg ontology` prints the project's types and edge types.

### Code ontology listed

After `tg init`, the JSON listing has six types with `Decision` declaring `status`, and eleven edge types with `motivated_by` from `Decision` to `Constraint`, `Concept` and `Decision`; the text listing shows the same arrow.

### Schema files listed

The text listing counts the schema files in its header and lists each under `Schema files` with its type and edge type counts, a note with only edge types showing `0 types`; the JSON listing gives the same as `files`.

### No ontology

Without schema notes, also when the only notes in `Types/` have unparseable or no frontmatter, `tg ontology` prints the "No ontology declared" message to stderr, nothing to stdout even with `--json`, and exits 2.

### Listing without an ontology on purpose

`tg ontology --ignore missing-ontology` says no types or edge types are declared and exits 0, as do schema notes that declare nothing; `--ignore` takes no other code.

### Schema alias

`tg schema`, `tg schema check` and `tg schema export` give what `tg ontology`, `tg ontology check` and `tg ontology export` give, and `tg help aliases` lists `schema` for `tg ontology`.

Its help lists `ontology export` and `ontology import` under `Import and export:`.

### Type aliases listed and resolved

A type's aliases appear in the text and JSON listings, and a doc file typed with an alias is checked and queried as the primary type.

## Ontology schema files

`tg ontology files` prints the schema notes alone.

### Schema files printed

One line per schema note with its type and edge type counts and nothing else, under `files`; without schema notes it says so and exits 0.

### Plain paths for scripts

`--plain` prints only the relative paths, one per line, and nothing when there are none; it stays uncolored even with a colored theme and `FORCE_COLOR`, and combined with `--json` exits 2.

### Schema files as JSON

`--json` prints an indented array of `relativePath`, `types` and `edgeTypes`, the last two listing the declared names.

## Ontology names

`tg ontology types` and `tg ontology edgeTypes` print the declared names alone.

### Type and edge type names

`types`, `edgeTypes` and `edgetypes` print one name per line, plain or not; `--json` gives the matching array of `tg ontology --json`; `--plain --json` exits 2; nothing declared gives empty plain output; the alias shows only in its command's help.

## Ontology check

`tg ontology check` compares written typed edges with the ontology.

### Unknown edge name

`motivatedBy::` is reported at its file and line with the suggestion `motivated_by`, and the check exits 1.

### Wrong endpoint type

A `supersedes::` edge from a `Concept` section is reported as a wrong source, a `weight` outside its values and an undeclared `owner` property are reported too.

### Unknown type

A doc file typed `Constriant` is reported with the suggestion `Constraint`, and an edge type whose `to` names the undeclared `Decison` is reported at its schema note; the check exits 1.

### Clean ontology use

Declared edges with allowed endpoints and properties pass with exit 0, plain wiki links and `@lat:` comments are ignored, and with `--ignore missing-ontology` a project with no ontology has nothing to check.

### Check without an ontology

Without schema notes the check reports one `missing-ontology` finding on `Types` with no line, in text and as `kind` in `--json`, and exits 1.

### Selecting findings by code

With an undeclared edge and an undeclared doc type, `--only unknown-edge` reports only the first, `--ignore unknown-edge` only the second, `--ignore` wins over `--only`, and ignoring both exits 0.

### Unknown finding code

A code the check never reports, in `--only` or `--ignore`, is named on stderr with the similar codes and exits 2, so a misspelled `--only` does not pass as a clean check.

### Only hides a missing ontology

Without schema notes, `--only unknown-edge` exits 0 and warns on stderr with the message, `--only unknown-edge,missing-ontology` and `--ignore missing-ontology`.

Adding `--ignore missing-ontology` drops the warning, and naming `missing-ontology` in `--only` reports it.

## Missing ontology

Commands that need the ontology to build the graph refuse to run without one.

### Cypher without an ontology

With no schema notes, because `Types/` is missing or holds no `*.md` note with readable frontmatter, `tg cypher` prints the "No ontology declared" message of `tg ontology` to stderr, prints nothing to stdout and exits 2.

`--ignore missing-ontology` runs the query anyway, and a `schemaFolder` in `.tg/config.json` is the folder checked.

When `Types/` holds markdown notes that are no schema notes, the message says so and names each with its reason instead of saying the folder has no schema notes.

## Ontology as a graph

The ontology is queried as a graph, alone or joined with the docs, as [[schema-graph]] describes.

### Schema graph queried

`tg ontology cypher` returns the types `motivated_by` may end at, shows a property's allowed values in its table, finds no `Section` nodes, and exits 2 on a syntax error.

### Joined with the docs

`tg cypher --ontology` takes each typed section to its declared `tgs:SchemaType` through `tgs:instance_of` and checks a written edge against the edge type's `tgs:edge_from`; without the flag there are no schema nodes.

### Query without schema notes

With no schema notes, `tg ontology cypher` exits 2 with the message of `tg cypher`, and with `--ignore missing-ontology` it returns the built-in types in the `--json` layout asked for.

### Inherited edges list closes a type

A type with no `edges` list of its own whose supertype has one reports `openEdges: false`.

### Schema edge names are literal

An ontology that declares schema graph names as inverse or symmetric names leaves the schema edges as written, alone and joined, while its data edges keep their declared meaning.

### Plain names stay free

An ontology with its own `subtype_of` and `has_section` gets no edges mixed with the schema graph's `tgs:subtype_of` and `tgs:has_section`.

### Undeclared type has no instance_of

A note typed with a name no declaration has or uses keeps its label and gets no `tgs:instance_of` edge.

### Opening a schema node

A declared schema node opens its schema note; a built-in or undeclared name opens nothing.

## Ontology-aware guidance

The instructions, skills and OpenSpec guidance teach the ontology.

### Instructions teach the ontology

`tg gen claude.md` mentions `tg ontology`, shows a typed edge line with a property block and lists `tg ontology check` in the checklist; every skill and OpenSpec patch mentions `tg ontology`.

### OpenSpec rules teach typed records

The design rules ask for `Decision` sections with `motivated_by` edges and the task rules include `tg ontology check`.
