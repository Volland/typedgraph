## 1. CLI

- [x] 1.1 `FlagValues.written` and `setWritten` in `cli/args.mts`, set for a choice written after `=` and cleared otherwise
- [x] 1.2 `Ctx.jsonFormatGiven`, set by `run()` from `written('json')`
- [x] 1.3 `outputFormat` throws a `UsageError` when `Ctx.jsonFormatGiven` and a `json:<format>` differ

## 2. Tests and docs

- [x] 2.1 Tests in `packages/cli/test/cli-core.test.ts`, `json-output.test.ts` and `validate.test.ts`
- [x] 2.2 Update `lat.md/cli.md`, `lat.md/tests/cli-core.md` and the CHANGELOG
- [x] 2.3 `npm test`, `tg check`, `lat check`, `tg ontology check` and `tg drift` pass
