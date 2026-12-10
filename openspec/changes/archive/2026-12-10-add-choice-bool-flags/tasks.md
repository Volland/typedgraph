## 1. CLI

- [x] 1.1 Add `choice-bool` to `FlagKind` and `defaultChoice` to `FlagInfo`, typed as the union of the choices or `undefined` without a default
- [x] 1.2 Parse `--name` as the default choice, `--name=<choice>`, and bool words after `=`; refuse bad declarations
- [x] 1.3 Label it `--name[=a|b]` or `--name[=<placeholder>]` in help and usage

## 2. Tests and docs

- [x] 2.1 Parsing, typing and help tests in `packages/cli/test/cli-core.test.ts` and `help.test.ts`
- [x] 2.2 Update `lat.md/cli.md` and `lat.md/tests/cli-core.md`
- [x] 2.3 `npm test`, `tg check`, `lat check` and `tg ontology check` pass
