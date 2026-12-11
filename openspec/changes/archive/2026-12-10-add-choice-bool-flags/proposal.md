## Why

An option either takes a value or not: a bool takes none and a choice always needs one. An option such as `--json`, which should work alone and also take a format (`--json=minify`), fits neither.

## What Changes

- **`choice-bool` option kind.** A choice whose value is optional: given alone it is its `defaultChoice` (a new `FlagInfo` field) and, like a bool, never takes the next word; `--name=value` picks one of its choices or hidden choices.
- **Bool words.** After `=`, a bool word that is none of its choices turns it on (the default choice) or leaves it unset, so an option that was a bool keeps accepting `--name=false`.
- **Declarations.** It needs choices and a `defaultChoice` among them and takes no separator; no other kind may declare a `defaultChoice`.
- **Help.** It is labeled `--name[=a|b]`, or `--name[=<placeholder>]` with a placeholder, in the option table and in brackets in usage lines.

## Capabilities

### Modified Capabilities
- `tg-cli`: option parsing and help know the choice-bool kind.

## Impact

- `packages/cli/src/cli/args.mts`: `FlagKind`, `FlagInfo.defaultChoice`, the parsed flag types, `declarationProblem` and `parseArgs`.
- `packages/cli/src/cli/help.mts`: option labels.
- No command uses the kind yet.
