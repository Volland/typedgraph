---
description: "Set a project up, move data in and out, and complete commands in your shell."
---
# Set up and migrate

*Start a project or keep its setup current, and exchange notes with other tools.*

## tg init {#tg-init}

```tg-help
tg init
```

**Details**

[Agents and hooks](../agents.html#cli-agents) describes what each part writes.

## tg upgrade {#tg-upgrade}

```tg-help
tg upgrade
```

## tg migrate {#tg-migrate}

```tg-help
tg migrate
```

**Details**

Without `--dry-run` it writes at once. The agent setup changes as with `tg init --migrate`. Docs files get a type by their path or SHALL content. A plain link becomes a typed edge line when its sentence names a relation; the candidates come from the ontology in `Types/`. Edges get the properties their type declares: `since` from git, `strength` from MUST or should, `level` from test paths. `@lat:` comments become `@tg: implements::` or `verifies::`.

It lists every link left plain with its sentence and candidates; the `tg-migrate` skill resolves those.

## tg export {#tg-export}

```tg-help
tg export
```

**Details**

[Export and import](../export.html#export) says what each format keeps and changes.

## tg import {#tg-import}

```tg-help
tg import
```

**Details**

It never changes the source.

## tg completion {#tg-completion}

```tg-help
tg completion
```

### tg completion bash {#tg-completion-bash}

```tg-help
tg completion bash
```

### tg completion zsh {#tg-completion-zsh}

```tg-help
tg completion zsh
```

### tg completion fish {#tg-completion-fish}

```tg-help
tg completion fish
```

### tg completion powershell {#tg-completion-powershell}

```tg-help
tg completion powershell
```

### tg completion sections {#tg-completion-sections}

```tg-help
tg completion sections
```

## tg gen {#tg-gen}

```tg-help
tg gen
```

**Details**

Some targets are `agents.md`, `claude.md`, `cursor-rules.md`, `skill.md` and `graph-skill.md`.

