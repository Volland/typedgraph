## Why

`--json` takes an optional layout (`pretty`, `compact`, `minify`), but the completion scripts left it out of their value tables so that a bare `--json` would not swallow the next word. Tab after `--json=` therefore offered nothing, and the layouts could only be typed out.

## What Changes

- **`--json=<Tab>` offers the layouts.** Every shell completes `pretty`, `compact` and `minify` after `--json=`, on each command that prints JSON.
- **`--json<Tab>` adds the `=`.** A `--json` typed out in full completes to `--json=`, with no space after it, so the next Tab offers the layouts.
- **A bare `--json` still takes no value.** The word after it is completed as a command, sub-command or argument, as before.

## Capabilities

### Modified Capabilities
- `tg-cli`: Shell completion.

## Impact

- `[[openspec:tg-cli#Shell completion]]`, explained by `[[cli#Shell completion]]`.
- `packages/cli/src/cli/completion.mts`: `choice-bool` options enter the model's option values, marked `attached`, and the bash, zsh, fish and PowerShell walkers do not skip the word after them; typed out in full, such an option completes to `name=`.
