---
description: "Print agent instructions, and move a lat.md project to tg."
---
# Set up and migrate

*Print instructions for agents, and turn a lat.md project into a typed one.*

## tg gen {#tg-gen}

```tg-help
tg gen
```

**Details**

Some targets are `agents.md`, `claude.md`, `cursor-rules.md`, `skill.md` and `graph-skill.md`.

## tg migrate {#tg-migrate}

```tg-help
tg migrate
```

**Details**

Without `--dry-run` it writes at once. The agent setup changes as with `tg init --migrate`. Docs files get a type by their path or SHALL content. A plain link becomes a typed edge line when its sentence names a relation; the candidates come from the ontology in `Types/`. Edges get the properties their type declares: `since` from git, `strength` from MUST or should, `level` from test paths. `@lat:` comments become `@tg: implements::` or `verifies::`.

It lists every link left plain with its sentence and candidates; the `tg-migrate` skill resolves those.
