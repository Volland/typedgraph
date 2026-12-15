## Why

`--format json:<format>` won silently over `--json=<format>`, so `--json=minify --format json:pretty` printed indented JSON and dropped a layout the caller wrote out. Like `--json` beside a non-JSON `--format`, two layouts are a request the CLI cannot honor.

## What Changes

- **Two layouts are a usage error.** `--json=<format>` beside `--format json:<other>` prints `--json=<format> and --format json:<other> ask for different JSON layouts; give one of them` and exits 2. The same layout written twice is fine. **BREAKING** for scripts that relied on `--format` winning.
- **`--json` alone names no layout.** `--json` and `--json=true` go with any `--format json:<format>`; only a layout written after `--json=` is checked. The last `--json` on the command line counts.

## Capabilities

### Modified Capabilities
- `tg-cli`: Output and exit codes.

## Impact

- `[[openspec:tg-cli#Output and exit codes]]`, explained by `[[cli#JSON output#JSON formats in --format]]` and `[[cli#JSON output#Conflicting output options]]`.
- `packages/cli/src/cli/args.mts`: `FlagValues.written(key)` tells a choice-bool value written after `=` from its `defaultChoice`.
- `packages/cli/src/cli/context.mts` and `cli.mts`: `Ctx.jsonFormatGiven`.
- `packages/cli/src/cli/json.mts`: `outputFormat` checks it against `json:<format>`.
