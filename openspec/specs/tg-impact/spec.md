# tg-impact Specification

## Purpose

Maps a code or docs change to everything in the typed graph that depends on it, deterministically, for people, agents, hooks and CI.

## Requirements

### Requirement: Impact command
The system SHALL provide `tg impact [target ...] [--since <ref>] [--staged] [--tests] [--json]`, where a target is a file path, a folder, `path#symbol`, a lat.md section (by id, short id or `lat.md/file.md#Heading`) or a spec requirement. A folder SHALL mean the annotated code files, lat.md sections and spec requirements below it. It SHALL NOT modify any file, and SHALL exit 0 on success and 2 on a bad target or ref.

#### Scenario: Unknown ref
- **WHEN** `tg impact --since no-such-ref` runs
- **THEN** it reports that git cannot resolve the ref and exits 2

#### Scenario: Unknown symbol
- **WHEN** `tg impact src/auth/token.ts#nope` runs and the file declares no `nope`
- **THEN** it reports the missing symbol and exits 2

#### Scenario: Folder
- **WHEN** `tg impact src` runs and two files below `src` carry `implements` annotations
- **THEN** it reports both files with their requirements, and files without annotations are not listed

### Requirement: Target paths
A target path SHALL mean the same file or folder however it is written: with `./` or `..`, absolute inside the project, or relative to the current folder when that lies inside the project. A plain path that exists both below the project root and below the current folder SHALL mean the one below the root; a path starting with `./` or `../` SHALL be read from the current folder first. A path that names nothing in the project SHALL exit 2, never report that nothing binds it.

#### Scenario: Same file, other spelling
- **WHEN** `src/auth/token.ts` implements a requirement and `tg impact` runs with `./src/auth/token.ts`, `src/../src/auth/token.ts` or the absolute path
- **THEN** it reports the same intent as for `src/auth/token.ts`

#### Scenario: Path from a subfolder
- **WHEN** `tg impact token.ts` runs in `src/auth` and the project root has no `token.ts`
- **THEN** it reports the intent of `src/auth/token.ts`

### Requirement: Code to intent
For each changed or named code symbol the system SHALL report the requirements and decisions it `implements`, their scenarios with the tests that `verifies` them, the `Constraint` sections whose `constrains` edges reach the symbol or those requirements, the `contradicts` edges touching the symbol with `ticket` and `until`, and the lat.md sections that reference those requirements.

#### Scenario: Named symbol
- **WHEN** `tg impact src/auth/token.ts#refresh` runs and `refresh` carries `@tg: implements:: [[openspec:auth#Token expiry]]`, whose scenario `Expired token` is verified by `test/token.test.ts`
- **THEN** the output lists `openspec:auth#Token expiry`, its scenario with `test/token.test.ts`, and the lat.md sections that reference the requirement

#### Scenario: Binding constraint
- **WHEN** a `Constraint` section has `constrains:: [[openspec:auth#Token expiry]] {strength: must}` and `refresh` implements that requirement
- **THEN** the impact of `refresh` lists the constraint with `strength: must`

### Requirement: Intent to code
For each changed or named lat.md section or spec requirement the system SHALL report the code that `implements` it and the tests that `verifies` it or its scenarios. A lat.md section or spec requirement the change removed SHALL be reported as removed when code still points at it.

#### Scenario: Changed docs section
- **WHEN** `tg impact --since main` runs after the leading paragraph of `lat.md/auth.md#Tokens` changed and two functions carry `@tg: implements:: [[auth#Tokens]]`
- **THEN** the output lists `auth#Tokens` as changed with both functions as its dependents

#### Scenario: Removed docs section
- **WHEN** the change deletes `lat.md/auth.md`, or only its section `Tokens`, and two functions still carry `@tg: implements:: [[auth#Tokens]]`
- **THEN** `tg impact --since main` lists `auth#Tokens` as removed with both functions

#### Scenario: Named section or requirement
- **WHEN** `tg impact 'lat.md/auth.md#Tokens'` or `tg impact 'auth#Tokens'` runs and two functions implement that section
- **THEN** the output lists the section with both functions, and a heading that does not exist exits 2

### Requirement: Changed symbols from a diff
With `--since <ref>` the system SHALL diff the merge base of `<ref>` and `HEAD` against the working tree, and with `--staged` the index against `HEAD`, reading declarations, annotations and docs as they are in the index. It SHALL map each changed hunk to the innermost declaration containing a changed line, follow a renamed file to its new path and report a declaration the change removed as removed. When the project is a subfolder of the git repository, paths SHALL be read relative to the project and changes outside it SHALL be left out.

#### Scenario: Hunk inside a method
- **WHEN** the diff changes a line inside `Session#refresh`
- **THEN** `Session#refresh` is reported as changed, not the whole file

#### Scenario: Hunk at file level
- **WHEN** the diff changes only an import line
- **THEN** the file is reported as changed and its file-level annotations are used

#### Scenario: Removed declaration
- **WHEN** the diff deletes the function `legacyRefresh`
- **THEN** `legacyRefresh` is reported as removed with the annotations it carried at the merge base

#### Scenario: Branch diff
- **WHEN** a branch was cut from `main`, `main` has since gained a commit changing `src/billing.ts`, and the branch changed only `src/auth/token.ts`
- **THEN** `tg impact --since main` reports `src/auth/token.ts` and not `src/billing.ts`

#### Scenario: Unstaged edits beside staged ones
- **WHEN** a change of `refresh` is staged and its `implements` line is then deleted without staging
- **THEN** `tg impact --staged` reports `refresh` with its requirement and no lost coverage

#### Scenario: Project in a subfolder
- **WHEN** the project is the folder `pkg` of a git repository and the working tree changes a line of `pkg/src/auth/token.ts` and of `other/a.ts`
- **THEN** `tg impact --since main` reports the changed declaration of `src/auth/token.ts`, no lost coverage and nothing about `other/a.ts`

### Requirement: Files without reliable symbols
A hunk in a file whose language the symbol provider does not read, or whose scan is reported as not reliable, SHALL count for the whole file, so that every annotation in it is used.

#### Scenario: Unsupported language
- **WHEN** the diff changes a line of `lib/auth.rb`, which carries a file-level and a method-level `@tg:` annotation
- **THEN** the file is reported as changed and both annotations' targets are listed

#### Scenario: Unbalanced file
- **WHEN** the diff changes a TypeScript file whose scan is not reliable
- **THEN** the file is reported as changed instead of a guessed symbol

### Requirement: Impact without git
Outside a git work tree, `--since` and `--staged` SHALL exit 2 with a message saying they need git, while explicit targets SHALL still work.

#### Scenario: Not a repository
- **WHEN** `tg impact --since main` runs outside a git work tree
- **THEN** it exits 2 saying `--since` needs git, and `tg impact src/a.ts` in the same folder still succeeds

### Requirement: Lost coverage
The system SHALL compare the annotations at the merge base with those in the working tree, reading only the files in the diff, and SHALL list as lost every `implements` or `verifies` edge the change removed, marking a requirement or scenario left with no implementer or no verifying test.

#### Scenario: Last test removed
- **WHEN** the change deletes the only test annotated `@tg: verifies:: [[openspec:auth#Token expiry#Expired token]]`
- **THEN** the output lists that edge as lost and marks the scenario as now unverified

#### Scenario: Other implementer remains
- **WHEN** the change removes one of two `implements` edges to the same requirement
- **THEN** the edge is listed as lost and the requirement is not marked unimplemented

### Requirement: Test selection
`tg impact --tests` SHALL print only the distinct paths of test files that verify the scenarios reached by the change, one per line in sorted order, and nothing else.

#### Scenario: Tests for a diff
- **WHEN** `tg impact --since main --tests` runs and the change reaches scenarios verified by `test/a.test.ts` and `test/b.test.ts`
- **THEN** the output is exactly those two paths, one per line

### Requirement: Stable JSON output
`--json` output SHALL carry a top-level `version` of 1, follow a published JSON Schema and list items in a deterministic order. Adding a field SHALL keep the version; removing or renaming one SHALL raise it.

#### Scenario: Versioned output
- **WHEN** `tg impact src/auth/token.ts --json` runs
- **THEN** the output has `"version": 1` and validates against the published schema

#### Scenario: Same input, same bytes
- **WHEN** the command runs twice on an unchanged tree
- **THEN** both outputs are byte-identical

### Requirement: Impact MCP tool
`tg mcp` SHALL serve `tg_impact` with the arguments `targets`, `since` and `staged` (the result always carries the `tests` list), annotated read-only and closed-world, with the JSON Schema as its `outputSchema` and the result as `structuredContent` and as text. The `tg-impact` skill SHALL call this command or tool before and after an edit instead of composing Cypher queries.

#### Scenario: Tool listed
- **WHEN** an MCP client lists the tools of `tg mcp`
- **THEN** the list includes `tg_impact`, marked read-only, with an output schema

#### Scenario: Structured result
- **WHEN** an agent calls `tg_impact` with `targets: ["src/auth/token.ts#refresh"]`
- **THEN** the result's `structuredContent` equals the command's `--json` output
