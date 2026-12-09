## Why

A `bool` option is false unless given, so a command cannot tell "not given" from "turned off". Options that override a configured or detected value need three states, true, false or not given, and a way to turn them off on the command line.

## What Changes

- **`optional-bool` option kind.** It parses like `bool`, but has no value unless given (`flags.get` is `undefined`, typed `boolean | undefined`), and counts as given when false.
- **Negation.** `--no-name` sets it to false; `--name=true|false|1|0` and `--no-name=true|false|1|0` spell the value out, the `no-` form giving its opposite. Only optional-bool options take `--no-`, and an option declared as `no-name` keeps its name.
- **Help.** It is labeled `--[no-]name` in the option table and `[--[no-]name]` in usage lines.

## Capabilities

### Modified Capabilities
- `tg-cli`: option parsing and help know the optional bool kind.

## Impact

- `packages/cli/src/cli/args.mts`: `FlagKind`, the parsed flag types and `parseArgs`.
- `packages/cli/src/cli/help.mts`: option labels.
- No command uses the kind yet.
