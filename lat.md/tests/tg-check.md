---
type: Scenario
lat:
  require-code-mention: true
---
# TG Check Tests

Test specifications for `tg locate`, `section`, `refs`, `expand` and `check`, including the differential suite that compares `tg check` with `lat check`. See [[cli#Compatibility contract]].

## Locate and section

Reading sections from the command line.

### Fuzzy locate

A misspelled name still finds the section and prints its id and file range, while a nonsense query exits 1.

### Word inside a name

A word that is only part of a section name is not located; the message names the exact and fuzzy match it tried and points to `tg search`.

### Incoming references

`tg section` lists the sections and the code lines that reference the section being shown.

### Outgoing references

`tg section` lists each linked requirement, scenario, document element and code symbol once, and a link to a missing section or symbol as not found.

### Text in the JSON

`tg section --json` holds the section's markdown, heading included, as `text`, like the JSON of a requirement.

## Refs and expand

References and ref expansion.

### Code reference listed

`tg refs` lists code files and lines carrying an annotation that targets the section, and `--scope md` hides them.

### Expand text

`tg expand` rewrites short refs to full ids and appends a context block with locations.

### Unknown ref

A ref that no section name is close to is named, with a request to correct it, and exits 1.

## Check

Validation verdicts.

### Uncovered test spec

A leaf section in a file with `require-code-mention: true` that no annotation targets is reported with its file and line, and the command exits 1.

### Clean project

A project with no findings prints a success line and exits 0.

## Colored output

How `tg check` colors its lat-style lines, described in [[cli#Color output]].

### Colored findings

With color on, the location, each `[[link]]` and the error count carry color codes, and removing them gives the same findings and count as `--no-color`, which prints none.

### Colored success

With color on, a clean project's success line is green.

## Parity with lat.md

Differential tests against the real `lat check`, in the version `package.json` pins, whichever `lat` is on the PATH.

### This repository

Both tools report no findings on this repository's own `lat.md/`.

### Seeded breakage

On a fixture with a broken link, a missing symbol, a bad code reference, an uncovered spec, a missing index entry and two leading-paragraph violations both tools report identical findings.

### Upstream project

On a snapshot of the upstream lat.md project, which has over two hundred findings, both tools report the same set; the only normalized difference is the message for `.mjs`, `.cjs`, `.mts` and `.cts` source links that tg accepts.

## Spec ids

`tg section`, `tg locate`, `tg refs` and `tg expand` on requirements and scenarios.

### Requirement by id

A requirement is printed whole, with the steps of its scenarios, its file and lines, and the sections and code that reference it.

### Scenario by id

A scenario is printed alone, with its steps, file and lines.

### Locate by name

A section and a requirement of the same name are both listed, the section first; part of a name finds specs only when no section has the name.

### Section named like the requirement

A spec id is looked up in the specs only, so a section with a similar id does not take its place.

### References of a requirement

`tg refs` lists the sections and code that point at a requirement, by scope and as JSON, and not those of its scenarios.

### Expand a spec id

`tg expand` writes the id as the spec does and gives the file, lines and first line of text, also when a section has a similar name.

### Unknown spec ref

`tg expand` suggests the nearest requirement for a spec ref that names none, and exits 1.

### Unknown spec id

An unknown spec id exits 1 with the nearest requirement when there is one.
