# Proposal

## Why

`tg` scans every file outside the docs folder for code annotations. A project whose docs or fixtures show annotations as examples gets findings for them and cannot leave those files out. A `notes` entry also has no way to say "these two formats".

## What Changes

- A new `code` list in `.tg/config.json` names the files scanned for code annotations. Without it every file is, as before.
- `notes` and `code` entries may name files, folders or globs of either, with `{a,b}`.
- Both may be an object with `include`, `exclude` and `useGitignore`. A list means only `include`. `exclude` replaces what is left out by default, so `[]` also reads Markdown and the docs folders as code.
- `tg check` warns when the `code` entries together match no file.

## Capabilities

### New Capabilities

### Modified Capabilities
- `tg-cli`: adds file lists with braces, the `code` setting and what both settings leave out.
- `symbol-provider`: the walk of notes and code follows those settings.

## Impact

`packages/core` (config), `packages/cli` (project, checks, impact, help), `spec/tg-config.schema.json`. Existing configs read the same files as before.

Binds: [[cli#Annotations]], [[cli#Compatibility contract]], [[openspec:tg-cli#Markdown notes outside the docs folder]].
