---
description: "Set a project up, move data in and out, and complete commands in your shell."
---
# Set up and migrate

*Start a project or keep its setup current, and exchange notes with other tools.*

## tg init

```tg-help
tg init
```

[Agents and hooks](../agents.md) describes what each part writes.

## tg upgrade

```tg-help
tg upgrade
```

## tg migrate

```tg-help
tg migrate
```

Without `--dry-run` it writes at once. The agent setup changes as with `tg init --migrate`, for the agents it detects, or Claude Code when it finds none. Docs files get a type by their path or SHALL content. A plain link becomes a typed edge line when its sentence names a relation; the candidates come from the ontology in the schema folder (`Types/`), or from the bundled code ontology when the project has none. Edges get the properties their type declares: `since` from git, `strength` from MUST or should, `level` from test paths. `@lat:` comments become `@tg: implements::` or `verifies::`.

It lists the first 20 links it left plain, with the reason and the candidates; `tg migrate --dry-run --json` lists all of them with their sentences. The `tg-migrate` skill resolves those.

## tg export

```tg-help
tg export
```

[Export and import](../export.md) says what each format keeps and changes.

## tg import

```tg-help
tg import
```

Importing never changes the source. With `--mount` the folder is a symlink, so later edits do change it.

## tg completion

```tg-help
tg completion
```

Load the script your shell needs, and save a saved one again after upgrading tg:

```bash
eval "$(tg completion bash)"                                     # in ~/.bashrc
source <(tg completion zsh)                                      # in ~/.zshrc, after compinit
tg completion fish > ~/.config/fish/completions/tg.fish          # once
tg completion powershell | Out-String | Invoke-Expression        # in $PROFILE
```

### tg completion bash

```tg-help
tg completion bash
```

### tg completion zsh

```tg-help
tg completion zsh
```

### tg completion fish

```tg-help
tg completion fish
```

### tg completion powershell

```tg-help
tg completion powershell
```

### tg completion sections

```tg-help
tg completion sections
```

## tg gen

```tg-help
tg gen
```

Use it to see what `tg init` would write, to compare your copy after an update, or to add a file that `tg init` leaves out, such as the team ontology. Run `tg gen` alone for the list of targets.

```bash
tg gen ontology.md | diff lat.md/code-ontology.md -
tg gen team-types.md > Types/team-types.md
```

For the agent instructions use `tg init`: `tg gen claude.md` prints them without the markers that later runs look for.

