---
type: Scenario
openspec: [tg-impact]
lat:
  require-code-mention: true
---
# TG Impact Tests

Test specifications for `tg impact` and the `tg_impact` MCP tool, run on temporary git repositories in `packages/cli/test/impact.test.ts`. See [[cli#Change impact]].

## Impact command

A ref git cannot resolve, a missing symbol and a ref holding shell syntax all exit 2, and the shell syntax reaches git as one argument.


## Folder target

A folder lists its annotated files and only those, a docs folder its sections and requirements, and a folder without either says that it has no typed intent.

## Target paths

A bound file gives the same JSON as `./` path, with `..`, as an absolute path and from a subfolder; a path outside the project exits 2.

## Code to intent

A named method lists the requirement it implements, the scenario with its test, the docs section that explains the requirement and the constraint with `strength: must`.

## Intent to code

Editing a lat.md section's paragraph lists the two functions that implement that section.

### Removed section

Deleting the docs file, only its section or a requirement in a spec lists it as removed with the code still pointing at it; once the annotations are gone too nothing is listed as removed.

### Named section or requirement

A section named by short id, full id or `lat.md/auth.md#Tokens`, and a requirement or scenario by its spec id, lists the code and tests pointing at it; an unknown heading or id exits 2.

## Changed symbols from a diff

A change inside a method names the method, an import change names the file, a deleted function is reported as removed with its old annotations, and a branch diff ignores commits made on `main` after the branch point.


## Staged changes

With an `implements` line deleted, lines added above and a new implementer written but not staged, `--staged` still names the staged method with its requirement and reports no lost coverage.

## Project in a subfolder

With the project in a subfolder of the repository, `--since`, `--staged` and `tg review` name the changed method with project paths, report no lost coverage and leave a changed sibling folder out.

## Files without reliable symbols

A Ruby file and a TypeScript file whose scan does not balance count whole, with every annotation's target listed.


## Impact without git

Outside a git work tree `--since` exits 2 naming git, and a file target still works.

## Lost coverage

Deleting the only test of a scenario marks it unverified; removing one of two implementers is lost but leaves the requirement implemented.

## Test selection

`--tests` prints exactly the test files that verify what the diff reaches, sorted.

## Stable JSON output

The JSON carries `version: 1`, parses with the published schema, and two runs on one tree give the same bytes.

## Impact MCP tool

`tg_impact` is listed read-only and closed-world with an output schema, and its structured content equals the command's `--json` output.
