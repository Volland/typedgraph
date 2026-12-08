## 1. CLI

- [x] 1.1 Add `optional-bool` to `FlagKind`, typed `boolean | undefined` without a default
- [x] 1.2 Parse `--name`, `--no-name` and their `=true|false|1|0` forms; false counts as given
- [x] 1.3 Label it `--[no-]name` in help and usage

## 2. Tests and docs

- [x] 2.1 Parsing, typing and help tests in `packages/cli/test/cli-core.test.ts` and `help.test.ts`
- [x] 2.2 Update `lat.md/cli.md` and `lat.md/tests/cli-core.md`
- [x] 2.3 `npm test`, `tg check`, `lat check` and `tg ontology check` pass
