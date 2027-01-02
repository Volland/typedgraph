---
type: Scenario
openspec: ["schema-notes#Schema folder from the project config", "schema-notes#Type aliases", "schema-notes#Type alias conflicts", "schema-notes#Aliases in type references", "graph-model#Type aliases resolve to the primary name"]
lat:
  require-code-mention: true
---
# Schema Notes Tests

Test specifications for type schemas declared in notes, described in [[graph-model#Schema notes]], covering every scenario in the schema-notes spec.

## Schema found by location

A note directly inside the schema folder is the schema for the type named by its title; nested or outside notes are not schemas.

## No schemas no effect

Without schema notes there are no schemas, no diagnostics and no validation output.

## Property declarations read

Properties declared as a map, a kind shorthand or a list are read with kind, default and required flag.

## Unknown kind becomes text

An unsupported kind falls back to text and produces a diagnostic naming the schema note and the property.

## Disallowed edge reported

An edge whose type is missing from the source type's allow-list is reported at its line; a schema without a list allows every edge type.

## Missing required property reported

A note lacking a required property gets a diagnostic naming the property, and stays in the graph.

## Multi-label merge

For a multi-label note the first declaration of a property wins and allowed edge lists are combined.

## Template applied

A note created from a type has `type`, every declared default (scalars and lists) and the template body.

## Schema changes apply live

Editing a schema note changes the next validation result without rebuilding anything else.

## Scaffold is a valid schema

The scaffold for a new schema note parses without diagnostics and leaves edges unrestricted.

## Multi-type notes

One schema note can declare several types under `schemas:`, alongside the title type under `schema:`; notes in subfolders or outside the schema folder declare nothing.

## Property attributes read

Properties read `many`, `values`, `uri` and the `datetime` and `list` kinds.

## Edge map form

Edges declared as a map read target types, `many` and `required`, and a malformed `edges` value is reported.

## Edge types read

Edge types under `edgeTypes:` read endpoints, properties, `uri` and visualization.

## Duplicate types reported

A type declared in two notes uses the first by path and a diagnostic names both notes.

## Identifiers expanded

CURIEs expand with built-in and declared prefixes, `owl:` among the built-in ones since TGS 0.8, full IRIs pass through, and an unknown prefix is reported.

## TGS version handling

A newer minor version reads with unknown keys reported; another major version is reported and its schema ignored.

## Value and cardinality validation

Values outside an enum, lists in single-valued properties, missing required edges and repeated single edges are reported.

## Edge property validation

Missing required and enum-violating edge properties are reported at the edge's line and undeclared properties are accepted.

## Edge endpoint validation

An edge to or from the wrong type is reported, while stubs and untyped notes are not.

## Names a Cypher query escapes

Types, edge types and properties named with spaces, dots, hyphens or backticks are declared, validated and queried by those names; the types and the edge type are reported as `invalid-name` with their backtick forms.

## Type names that are not plain

A type name that is empty or padded with whitespace is reported as `invalid-name` because no note can have it, one that is not a plain name with its backtick form; both are still read.

## Reserved names

A type, edge type or inverse name of `tgs:` and a plain name raises nothing, while `schema:Thing`, `tgs:a-b` and `tg:x` are reported as `invalid-name`.

## Template note used

A `template` link in a wikilink, markdown link or path form picks the template body ahead of the schema note's body.

## Template generated

A type with no template gets a generated one with property placeholders and edge lines that create no edges.

## Schema folder from tg config

The plugin's "Sync settings with .tg/config.json" setting, described in [[graph-model#Schema notes#Schema folder from tg config]].

### Config file values

A usable `schemaFolder` is read with a trailing slash, `..` and non-JSON are ignored, and a new folder is merged into the file keeping its other keys.

### New configuration follows the file

With no saved plugin data, sync turns on and the schema folder becomes the file's when the vault has `.tg/config.json`; without the file, or with saved data, nothing changes.

### Setting change writes the file

A new schema folder is written into the file with its other keys kept, a file that already agrees is not rewritten, a missing file is created, and a non-object file is left alone.

### File change updates the setting

An outside edit of the file is adopted when pulled, once; pulling after the plugin's own write changes nothing.

### External change monitoring

The watch gets `.tg/config.json` with `Vault.getFileByPath`, adds its user to the `TExternalFile` on start, once, and removes it on stop; a missing file is tried again on the next start, and an indexed file gets no user.

### Roles read without sync

The config's `roles` and the reason for each broken one are read apart from the synced settings, a listener hears each change once, and a file that is broken is not taken for one without roles.

### Parser options synced

"Frontmatter links as edges" is pushed as `parser.frontmatterEdges`, keeping the rest of `parser`, but not into a file without the key while off.

An outside edit to it is adopted together with the folder, in one change, and a value that is not a boolean is not adopted.

### Inverse edge options synced

Placement, heading, property winner and deletion winner sync as `sync.inverseEdges`, merged into it key by key; a default the file does not name, a blank heading and on-save are never written.

An unknown placement in the file is not adopted, and a setting that differs from it is written over it.

### Sync toggle in the settings

"Sync settings with .tg/config.json" follows "Schema folder" in the settings list, is off by default and goes through the plugin's `setTgConfigSync`.

## Type aliases

Tests for `aliases`: other names for a type, which the graph and every check replace with the primary name.

### Aliases read

`aliases` takes one name or a list; repeats are dropped, and an alias equal to the type's own name is ignored with a diagnostic.

### Note typed with an alias validated

A note whose `type` is an alias is validated against the primary type's schema, including edge endpoint checks.

### Alias conflicts reported

Declared type names win over aliases wherever they are declared; of two equal aliases the first by path wins. A dropped alias is reported naming both notes.

### Aliases in declarations resolved

An alias used in `is`, as an edge target, an edge type endpoint or an element type is replaced by the primary name before inheritance resolves, and reported as a `type-alias` warning.

### Graph labels use the primary name

A note typed with an alias gets the primary type's label and `type` property, keeping the written shape; changing the aliases relabels nodes and notifies listeners.

### Aliases follow the schema folder

A vault graph that tracks its schema folder relabels nodes as soon as an alias is added or removed there.

### Lattice files typed with an alias

Sections of a `lat.md` file whose `type:` is an alias get the primary type's label, and its edge and document rules apply to them.
