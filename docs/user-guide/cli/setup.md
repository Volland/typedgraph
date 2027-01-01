---
description: "Print agent instructions, and move a lat.md project to tg."
---
# Set up and migrate

*Print instructions for agents, and turn a lat.md project into a typed one.*

## tg gen {#tg-gen}

```text
tg gen <target>
```

Print `agents.md`, `claude.md`, `cursor-rules.md`, `skill.md` or `graph-skill.md`.

## tg migrate {#tg-migrate}

```text
tg migrate [<dir>] [--dry-run] [--json] [--infer] [--keep-lat]
    [--no-setup] [--no-since] [--schema-folder Types] [--force]
```

Migrate a lat.md project to an ontology-aware tg project: swap the agent setup (as `tg init --migrate`), type docs files by their path or SHALL content, turn each plain link whose sentence names a relation into a typed edge line (candidates come from the ontology in `Types/`; `--infer` also applies a single candidate without a cue word), add the properties the edge type declares (`since` from git, `strength` from MUST or should, `level` from test paths), and upgrade `@lat:` comments to `@tg: implements::` or `verifies::`. Writes by default, refuses files with uncommitted changes unless `--force`, and lists every link left plain with its sentence and candidates; the `tg-migrate` skill resolves those.
