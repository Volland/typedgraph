---
type: Scenario
lat:
  require-code-mention: true
---
# TG Vault Integration Tests

Test specifications for exporting vault notes to a lat.md folder, importing one, and reading one in place inside Obsidian. See [[cli#Vault integration]].

## Read in place

How a lat.md folder behaves inside a vault.

### Nested heading link

A link like `[[architecture#Monorepo layout#core]]` or a short id resolves through the lat resolver to the section and its line, which the plugin opens on click, while the file stays byte-identical.

### Code link

A link like `[[src/config.ts#getConfigDir]]` resolves to a code target, which the plugin reports instead of opening a nonexistent note.

### Indexing leaves files untouched

Building the plugin's vault index over a vault with a root and a nested lat.md folder reads their sections and leaves every file byte-identical, with any vault write failing the test.

### tg.md folder

Notes in a nested `tg.md/` folder are lattice notes, and nested-heading links in them resolve to the section line as in `lat.md/`.

## Export projection

What `tg export` produces.

### Typed edge flattened

A line `knows:: [[Bob]] {since: 2020}` becomes `knows: [[Bob]]` with the property block gone, negative edges say "(negative)", embeds become their value, and the source vault is unchanged.

### Valid output

The exported folder gets headings, directory index files and resolvable links so that both `tg check` and `lat check` pass on it.

## Loss report

Saying what was lost.

### Report shown

Export prints a count per kind of dropped or flattened construct with examples and states that a round trip is not guaranteed.

### AsciiDoc notes left out

`tg export` in the lat.md and OKF formats names an `.adoc` note in the report, does not count it as exported, and writes a link to it as text.

## Safe export target

Never clobbering files.

### Non-empty target

Export into a non-empty folder exits 2 and changes nothing unless `--force` is given, and it refuses a target inside the exported notes.

### Target is a file

An existing file as the `tg export` target, with or without `--force`, or as the `--into` of `tg import`, exits 2 with "is a file, not a folder" and stays as it is.

## Import

Adopting an existing folder.

### Copy

`tg import` copies a lat.md folder into the vault, or mounts it as a symlink with `--mount`, refuses a non-empty destination and never touches the source.

### Not a docs folder

A project without `lat.md/` or `tg.md/`, a clone named `lat.md/`, a file and a missing path all exit 2 and create nothing, while a `tg.md/` folder is imported.

### Project with tg.md

Without `--into`, a project whose docs are in `tg.md/` refuses the import and gets no `lat.md/`, while an empty `tg.md/` is filled.

### Into another folder

`--into notes` says that `tg check` reads the folder only through a `notes` entry, while `--into lat.md/shared` and the default destination point to `tg check`.

### Mount onto an empty folder

`--mount` replaces an empty `lat.md/` with the symlink, and refuses one that holds a file.
