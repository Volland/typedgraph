## 1. CLI

- [x] 1.1 Move `json` out of `GLOBAL_FLAGS` and declare `json: jsonFlag('pretty')` on each command that prints JSON
- [x] 1.2 In `run()`, report `tg <command> does not print JSON; leave out --json` for a rejected `--json`, and print a `UsageError` as a usage error
- [x] 1.3 `outputFormat(ctx, given, fallback)` rejects `--json` beside a `--format` that is not JSON; `validate`, `drift`, `review`, `context` and `harvest` call it before any work
- [x] 1.4 Annotate `outputFormat` with `@tg: implements:: [[cli#JSON output#Conflicting output options]]`

## 2. Tests and docs

- [x] 2.1 Tests in `packages/cli/test/cli-core.test.ts` and `json-output.test.ts`, annotated with `@tg: verifies:: [[openspec:tg-cli#Output and exit codes#No JSON output]]` and `#Conflicting output options`
- [x] 2.2 Update `lat.md/cli.md`, `lat.md/tests/cli-core.md`, the CLI README and the CHANGELOG
- [x] 2.3 `npm test`, `tg check`, `lat check`, `tg ontology check` and `tg trace tg-cli --gaps` pass
