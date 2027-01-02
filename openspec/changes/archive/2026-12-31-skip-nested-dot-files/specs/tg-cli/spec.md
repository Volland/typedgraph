## MODIFIED Requirements

### Requirement: Excluded files
The CLI SHALL leave out of `notes` and `code` the files that a `.gitignore` in the project ignores, unless `useGitignore` of that setting is `false`, and the files matched by its `exclude` entries, even when `include` names them. An `exclude` entry SHALL be a pattern with the meaning it has in the root `.gitignore`, also with `{a,b}`; one that matches a folder SHALL hold for everything below it, one starting with `!` SHALL bring files back, also ignored ones, and the last match SHALL win. Without `exclude`, dot files and folders at any depth SHALL be left out of both settings, and `lat.md/`, `tg.md/`, Markdown and AsciiDoc files also out of `code`; an `exclude` SHALL replace these defaults. `.git` and `node_modules` at any depth and `.tg` at the root SHALL be left out unless an entry is `!.git`, `!.tg` or `!node_modules`.

#### Scenario: Default excludes
- **WHEN** `code` is `["**", ".claude", "dist", "README.md"]` and annotations stand in `src/a.ts`, `.claude/hook.mjs`, `src/nested/.claude/h.js`, `README.md` and the ignored `dist/out.js`
- **THEN** only `src/a.ts` is scanned

#### Scenario: Nested dot files by default
- **WHEN** the config has no `code` and annotations stand in `packages/a/.storybook/main.ts` and `packages/a/.tg/x.js`
- **THEN** neither is scanned

#### Scenario: Everything as code
- **WHEN** `code` is `{"include": ["src", "docs"], "exclude": [], "useGitignore": false}`
- **THEN** every file below `src/` and `docs/` is scanned, Markdown, AsciiDoc and ignored files included

#### Scenario: Files brought back
- **WHEN** `dist/` is ignored and `exclude` is `["!dist/types"]`
- **THEN** the files below `dist/types/` are read and the rest of `dist/` is not

#### Scenario: Git folder
- **WHEN** `include` lists `.git` and `exclude` is `[]`
- **THEN** nothing in it is scanned, while with `["!.git"]` its files are

#### Scenario: Diff of an excluded file
- **WHEN** a diff deletes a file with an `implements` annotation that `code.exclude` matches
- **THEN** `tg impact` reports no lost coverage for it

#### Scenario: Unusable excludes
- **WHEN** `include` or `exclude` is not a list of strings, or `useGitignore` is not a boolean
- **THEN** `tg check` reports a config error that names the setting and the key
