---
type: Scenario
lat:
  require-code-mention: true
---
# Inverse Edges Tests

Test specifications for inverse and symmetric edge types (TGS 0.7), described in [[graph-model#Inverse edges]].

## Inverse name read

`inverseEdge` is read on an edge type, a symmetric edge type names itself, and a value that is not a name is reported.

## Inverse declared as a mapping

`inverseEdge: {name, uri, visualization, description}` is read, a name alone reads like the name form, a symmetric type's extras are reported, and inverse-named edges take their own style over the edge type's.

## Edge type and inverse names

Inverse names and edge type keys with `:`, `/`, `.`, spaces or backticks, or a leading `-`, are read and kept, and reported as `invalid-name` with their Cypher form in backticks; `x-` and `a-b` raise nothing.

## Conflicting inverse names

An inverse name declared as an edge type, or claimed by two edge types, is an `inverse-conflict` and is ignored.

## Repeated inverse declarations

An edge type that repeats an inverse, ends swapped and with the same properties, is an `inverse-duplicate` warning and is dropped; ends that do not swap are a conflict.

## Inverse name is the same edge

In the canonical view, an edge written with the inverse name is the declared edge turned around, while the graph keeps it as written.

## Both ends merge into one edge

The two written ends of one edge merge into one; differing properties, and an end that denies what the other asserts, are `inverse-mismatch`.

## Symmetric edges hold both ways

A symmetric edge written from both ends is one edge, and each end reads it under the same name.

## Edges read from either end

An edge is named by its type at its declared source and by its inverse name at its declared target.

## Validation reads the declared direction

Endpoints, edge properties and counts are checked on the declared direction, and an edge written from the other end satisfies a required edge.

## Lone ends reported

An edge of an inverse or symmetric type written at one end only is `missing-inverse` at that end; both-ended edges, self-loops and edges to stubs are not.

## tg validate checks inverse edges

`tg validate` reports lone ends and mismatches as warnings and a conflicting inverse as an error that fails the run, with SARIF rule texts for each code.

## Ontology check knows inverse names

`tg ontology check` accepts an inverse name, checks its ends swapped and reports ends that disagree; `tg ontology` lists inverses.

## Queries match either name

With the ontology, a Cypher pattern with the declared name or the inverse name matches the edge whichever end wrote it, and a symmetric edge matches both ways.

## Directed symmetric patterns match undirected

With the ontology, a directed pattern on a symmetric type returns the rows of the undirected one, single-hop and variable-length. In an alternation only the symmetric type is undirected; without the ontology the pattern stays directed.

## Directed symmetric patterns noticed

A directed Cypher pattern on a symmetric edge type gets one notice per type, naming the undirected form; undirected patterns get none.

## Missing ends are written

The maintainer adds the missing end of an inverse or symmetric edge to the other note, under a heading, at the end or in frontmatter, limited to given notes, and a second run changes nothing.

## Frontmatter ends keep their properties

A missing end written in frontmatter carries the edge's properties as a mapping, in any shape of property, and a second run changes nothing.

A frontmatter end that loses a mismatch is rewritten in place, several in one property in the same run, so a second run changes nothing; one sharing its entry with other links is reported.

## Frontmatter comments are kept

Adding or rewriting a frontmatter end keeps YAML comments: lines around the entry stay put, a key's comments follow that key, and a flow list over several lines is reported, not touched.

## Mismatches are fixed

The losing end's property block is rewritten with the winner's properties, the winner being the declared end or the more recently edited note; this choice is independent of the one for deletions.

## Deleted edges are mirrored on request

With `deletionWinner` set to `declared` or `last-edited`, a lone end that source of truth finds left over (written with the inverse name, or older than its other note) is removed; with `keep` it is completed.

## tg sync writes on request

`tg sync` lists missing and differing ends as a dry run (exit 1), writes them with `--write`, and takes placement, heading, both sources of truth and deletions as flags.

## tg inverses is an alias of tg sync

`tg inverses`, the command's former name, runs `tg sync` with the same output and exit code, and `tg sync --help` and `tg help inverses` list it on an `Aliases:` line.

## tg sync reads the config's schema folder

`tg sync` finds the inverse names in the `schemaFolder` of the vault's `.tg/config.json`, `--schema-folder` wins over it, and a folder outside the vault is a usage error, exit 2.

## tg sync with nothing it can apply

When every pair is skipped, a dry run lists the skips with 0 changes, exits 0 and does not suggest `--write`.

## tg inverses options from the config

`tg inverses` reads frontmatter links as edges when the vault's `.tg/config.json` sets `parser.frontmatterEdges`, and not with `--no-frontmatter-edges`.

Without their flags, placement, heading and both sources of truth come from `sync.inverseEdges`: the config's heading and deletion winner apply, `--deletion-winner keep` overrides the latter, and frontmatter placement from the config writes frontmatter links.

## Config errors are reported

With a broken value in `.tg/config.json`, or a file that is not JSON, `tg sync` says what is wrong on stderr and goes on with the defaults; output and exit code stay the same.

## Plugin writes inverse edges on command and on save

The Obsidian plugin syncs with its settings (placement, heading and the two sources of truth; off, heading, declared and keep by default), limited to saved notes, once saves pause and never for its own writes.

## VS Code writes inverse edges on command and on save

VS Code declares the Obsidian commands and the five inverse-edge settings with the same defaults, falls back to them for unknown values, re-indexes only for frontmatter placement, and writes the missing end into the workspace.

## Inverse edges survive SHACL

The SHACL export writes the inverse as a `tgs:inverseEdge` blank node (IRI, name, description, visualization), type rules for the inverse name use its IRI, and import and a second export give it back unchanged.

## Backlinks named from the note's side

The VS Code backlinks view groups an incoming edge under the name it has at the open note: an incoming `worksAt` is listed as `hasEmployee`.

## Type details show inverse names

A type's details list an inverse name as an outgoing edge of the declared target type and as an incoming edge of the declared source type.

## TGS 0.7 published with inverse edges

Archived TGS 0.7 documents `inverseEdge` and its JSON Schema names 0.7, 0.6 stays unchanged in the archive, and every 0.6 example reads the same.

## Inverse edges on inherited types

An edge written with its inverse name is checked against the declared ends with supertypes applied: an `Employee` that is a `Person` satisfies `from: Person`, and a query on the supertype finds it.

See [[tests/type-inheritance]] for the supertype rules this combines with.
