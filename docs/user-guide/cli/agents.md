---
description: "Connect coding agents through MCP, hooks and roles, and search their past sessions."
---
# Agent integration

*Let agents read the graph, and learn from what they did before.*

## tg mcp

```tg-help
tg mcp
```

[Agents and hooks](../agents.md) lists the tools it serves.

## tg hook

```tg-help
tg hook
```

`tg init` registers the Claude Code prompt, edit and stop hooks, and `tg sessions enable` the session hooks of Claude Code and Codex. Add `tg hook cursor stop` to your Cursor hook configuration yourself. See [Agents and hooks](../agents.md).

### tg hook claude

```tg-help
tg hook claude
```

#### tg hook claude UserPromptSubmit

```tg-help
tg hook claude UserPromptSubmit
```

#### tg hook claude PreToolUse

```tg-help
tg hook claude PreToolUse
```

#### tg hook claude Stop

```tg-help
tg hook claude Stop
```

#### tg hook claude SessionEnd

```tg-help
tg hook claude SessionEnd
```

#### tg hook claude SessionStart

```tg-help
tg hook claude SessionStart
```

### tg hook codex

```tg-help
tg hook codex
```

#### tg hook codex SessionEnd

```tg-help
tg hook codex SessionEnd
```

#### tg hook codex SessionStart

```tg-help
tg hook codex SessionStart
```

### tg hook cursor

```tg-help
tg hook cursor
```

#### tg hook cursor stop

```tg-help
tg hook cursor stop
```

## tg role

```tg-help
tg role
```

[Roles](../roles.md) explains how to declare one.

### tg role list

```tg-help
tg role list
```

### tg role show

```tg-help
tg role show
```

### tg role resolve

```tg-help
tg role resolve
```

### tg role agent

```tg-help
tg role agent
```

## tg sessions

```tg-help
tg sessions
```

Reading sessions is off until you run `tg sessions enable` in a project. tg then reads only the transcripts whose working folder is this project, and stores a redacted copy in `.tg/sessions/`, which git ignores. Put `tg:no-index` in a prompt to keep that session out, or `tg:private` to keep only that episode's tool names and files. To remove the copy, run `tg sessions enable --off` and then `tg sessions prune --older-than 0`.

### tg sessions enable

```tg-help
tg sessions enable
```

### tg sessions index

```tg-help
tg sessions index
```

### tg sessions list

```tg-help
tg sessions list
```

### tg sessions show

```tg-help
tg sessions show
```

### tg sessions search

```tg-help
tg sessions search
```

### tg sessions status

```tg-help
tg sessions status
```

### tg sessions prune

```tg-help
tg sessions prune
```

## tg harvest

```tg-help
tg harvest
```

Harvest finds candidates with fixed rules, without a model, so expect some that are not real decisions. Enable and index sessions first:

```bash
tg sessions enable
tg sessions index
tg harvest
```

Each candidate has a quote, the turns it cites and a suggested `tg record`, or `tg link` when a similar section exists (`possible-duplicate`). `binds` lists the intent that already applies to its files, and `outcome` says whether the code was `kept`, `changed` or is `gone`. Read the turns with `tg sessions show <anchor>`, replace the `TODO` summary, and run the command; it writes nothing without `--write`. Dismiss the rest with `tg harvest dismiss`. The `tg-harvest` skill has an agent do these steps.

### tg harvest dismiss

```tg-help
tg harvest dismiss
```
