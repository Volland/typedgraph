## Why

`--json` was a global option, so every command took it, and about twenty that print no JSON (`import`, `gen`, `completion`, `help`, the hooks, ...) ignored it without a word: a script that asked `tg import ... --json` for a result got a sentence. Commands with a `--format` of their own also disagreed on `--json --format md`: `drift`, `validate` and `review` printed the `--format`, while `context` and `harvest` printed JSON. Both are requests the CLI cannot honor, so they should fail loudly.

## What Changes

- **`--json` only where there is JSON.** `--json` stops being a global option; each command that prints JSON declares it (`jsonFlag('pretty')`, or `jsonFlag('minify')` as before), so help and completion offer it only there. Any other command given `--json`, in any format, prints `tg <command> does not print JSON; leave out --json` and exits 2. **BREAKING** for scripts that passed `--json` to such a command.
- **No `--json` beside another `--format`.** `--json` beside a `--format` that is neither `json` nor `json:<format>` prints `--json and --format <value> ask for different output; give one of them` and exits 2, before the command does any work. **BREAKING** for `tg context` and `tg harvest`, which printed JSON for `--json --format md`, and for `tg drift`, `tg validate` and `tg review`, which printed the `--format`. `--format json:<format>` still wins over `--json=<format>`.

## Capabilities

### Modified Capabilities
- `tg-cli`: Output and exit codes.

## Impact

- `[[openspec:tg-cli#Output and exit codes]]`, explained by `[[cli#JSON output]]`, `[[cli#JSON output#JSON formats in --format]]` and the new `[[cli#JSON output#Conflicting output options]]`.
- `packages/cli/src/cli.mts`: `json` leaves `GLOBAL_FLAGS`; `run()` names the command when the parser rejects `--json`, and prints a `UsageError` (new, `cli/usage-error.mts`) as a usage error.
- `packages/cli/src/cli/json.mts`: `outputFormat(ctx, given, fallback)` reads `--json` too and throws a `UsageError` on a conflict.
- The commands that print JSON declare `json`: `check`, `okf check`, `validate`, `ontology`, `ontology check`, `sync`, `trace`, `impact`, `context`, `drift`, `review`, `record`, `link`, `migrate`, `export`, `schema export`, `schema import`, every `sessions` command, `harvest` and `harvest dismiss` (besides the nine that already declared `jsonFlag('minify')`).
