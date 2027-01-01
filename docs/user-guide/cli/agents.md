---
description: "Connect coding agents through MCP, hooks and roles, and search their past sessions."
---
# Agent integration

*Let agents read the graph, and learn from what they did before.*

## tg mcp {#tg-mcp}

```tg-help
tg mcp
```

**Details**

[Agents and hooks](../agents.html#cli-agents) lists the tools it serves.

## tg hook {#tg-hook}

```tg-help
tg hook
```

**Details**

`tg init` sets these up; see [Agents and hooks](../agents.html#cli-agents).

### tg hook claude {#tg-hook-claude}

```tg-help
tg hook claude
```

#### tg hook claude UserPromptSubmit {#tg-hook-claude-userpromptsubmit}

```tg-help
tg hook claude UserPromptSubmit
```

#### tg hook claude PreToolUse {#tg-hook-claude-pretooluse}

```tg-help
tg hook claude PreToolUse
```

#### tg hook claude Stop {#tg-hook-claude-stop}

```tg-help
tg hook claude Stop
```

#### tg hook claude SessionEnd {#tg-hook-claude-sessionend}

```tg-help
tg hook claude SessionEnd
```

#### tg hook claude SessionStart {#tg-hook-claude-sessionstart}

```tg-help
tg hook claude SessionStart
```

### tg hook codex {#tg-hook-codex}

```tg-help
tg hook codex
```

#### tg hook codex SessionEnd {#tg-hook-codex-sessionend}

```tg-help
tg hook codex SessionEnd
```

#### tg hook codex SessionStart {#tg-hook-codex-sessionstart}

```tg-help
tg hook codex SessionStart
```

### tg hook cursor {#tg-hook-cursor}

```tg-help
tg hook cursor
```

#### tg hook cursor stop {#tg-hook-cursor-stop}

```tg-help
tg hook cursor stop
```

## tg role {#tg-role}

```tg-help
tg role
```

**Details**

[Roles](../roles.html#roles) explains how to declare one.

### tg role list {#tg-role-list}

```tg-help
tg role list
```

### tg role show {#tg-role-show}

```tg-help
tg role show
```

### tg role resolve {#tg-role-resolve}

```tg-help
tg role resolve
```

### tg role agent {#tg-role-agent}

```tg-help
tg role agent
```

## tg sessions {#tg-sessions}

```tg-help
tg sessions
```

**Details**

Reading sessions is off until you run `tg sessions enable` in a project.

### tg sessions enable {#tg-sessions-enable}

```tg-help
tg sessions enable
```

### tg sessions index {#tg-sessions-index}

```tg-help
tg sessions index
```

### tg sessions list {#tg-sessions-list}

```tg-help
tg sessions list
```

### tg sessions show {#tg-sessions-show}

```tg-help
tg sessions show
```

### tg sessions search {#tg-sessions-search}

```tg-help
tg sessions search
```

### tg sessions status {#tg-sessions-status}

```tg-help
tg sessions status
```

### tg sessions prune {#tg-sessions-prune}

```tg-help
tg sessions prune
```

## tg harvest {#tg-harvest}

```tg-help
tg harvest
```

### tg harvest dismiss {#tg-harvest-dismiss}

```tg-help
tg harvest dismiss
```
