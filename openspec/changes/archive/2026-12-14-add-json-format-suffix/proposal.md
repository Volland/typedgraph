## Why

`--json=<format>` lays out JSON, but commands with a `--format` option of their own (`validate`, `drift`, `review`, `context`, `harvest`) need two options to ask for JSON in a given format: `--format json --json=minify`. One value that says both is shorter and reads as what it is.

## What Changes

- **`--format json:<format>`.** Every `--format` that takes `json` also takes `json:pretty`, `json:compact` and `json:minify`, laid out as the matching `--json=<format>`. A format written this way wins over `--json=<format>`; `--format json` still follows `--json=<format>`.
- **Help and errors.** Help keeps listing `text|json|sarif` and names `json:<format>` in the description; an unknown value names `json[:pretty|compact|minify]` among the expected ones. Completion does not offer the hidden values.

## Capabilities

### Modified Capabilities
- `tg-cli`: JSON formats in `--format`.

## Impact

- `packages/cli/src/cli/json.mts`: `JSON_FORMAT_CHOICES`, `formatFlag(choices, description)` and `outputFormat(value, jsonFormat)`.
- `packages/cli/src/commands/{validate,drift,review,context,harvest}.mts`.
