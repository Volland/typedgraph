## 1. CLI

- [x] 1.1 `completionModel` lists the values of `choice-bool` options, marked `attached`
- [x] 1.2 The bash, zsh, fish and PowerShell scripts complete attached values only after `=` and never skip the next word for them
- [x] 1.3 An attached option typed out in full completes to `name=`, without a trailing space

## 2. Tests and docs

- [x] 2.1 Tests in `packages/cli/test/completion.test.ts`
- [x] 2.2 Update `lat.md/cli.md`, `lat.md/tests/cli-core.md` and the CHANGELOG
- [x] 2.3 `npm test`, `tg check`, `lat check`, `tg ontology check` and `tg drift` pass
