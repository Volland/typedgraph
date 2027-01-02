# Tasks

## 1. Read MDX

- [x] 1.1 Convert MDX to Markdown with its lines kept, annotated and verified by `packages/core/test/mdx.test.ts`
- [x] 1.2 Use it in the graph, the section index, search text and chunks
- [x] 1.3 Warn about unescaped property blocks, verified by `packages/cli/test/mdx-notes.test.ts`

## 2. Notes in the CLI

- [x] 2.1 Match `.mdx` files in `notes`, in checks, roles, impact and review, verified by the same tests and `packages/cli/test/role-mcp.test.ts`
- [x] 2.2 Resolve links to and between MDX pages, verified by the same tests
- [x] 2.3 Ask an `.mdx` entry for MDX notes, verified by `packages/cli/test/config-files.test.ts`

## 3. Documentation

- [x] 3.1 Record the decisions in `lat.md/mdx.md`, the test specs in `lat.md/tests/mdx-notes.md`, and update help, the config schema, the site, the README and the changelog
- [x] 3.2 Run `tg check`, `lat check`, `tg ontology check` and `tg trace tg-cli`
