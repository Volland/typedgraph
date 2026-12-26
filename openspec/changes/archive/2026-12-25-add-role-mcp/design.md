# Design

## Context

See proposal.md for the motivation. `add-agent-roles` provides `roleVisibility`, `markerOf` and `redactLinks`. What shapes this change:

- Each MCP tool runs its CLI command in-process through `run([...])` (`mcp-server.mts`), and each command opens its own `Project`.
- `VectorCache.vectorsFor` rewrites the cache to hold exactly the docs it is given (`packages/cli/src/embed.mts`).
- `tg context` prints the ids of omitted items (`contextMarkdown`), which hold headings.
- `tg locate` takes about 0.2 s here, and any command that builds the graph about 1.9 s (Dec 23, 2026).
- `tg_section`, `tg_locate` and `tg_search` know docs sections only. `tg_context` cuts a text at 300 characters, and scenario nodes have no steps, so no tool gives an agent a whole requirement.
- `tg_ontology` with `check` reports findings with the file and line of sections anywhere in the project.
- `tg_check` and `tg_trace` report what is missing. On a limited project they would report hidden content as broken links and gaps.

## Goals / Non-Goals

**Goals:**
- An agent behind a role gets hidden text from no tool, and a hidden title only as part of a visible section's id.
- A reviewer can read the whole draft it reviews, and every requirement its role sees.
- Without a role, commands change only by accepting spec ids.

**Non-Goals:**
- A security boundary. An agent with `Bash` can read the docs, and source comments can name hidden sections.
- Agents other than Claude Code. They can use `tg mcp --role` where they allow a server per agent, or `tg role show --content`.
- Analysis tools behind a role. They would have to run on the whole graph and redact each report format.
- Writing behind a role.

## Decisions

**1. A list of allowed tools, not a list of blocked ones.** A tool added later stays out until someone decides how a role limits it.
- Rejected: configuring tools per role. Nobody has needed fewer than these eight, and a role could then list a tool that is not redacted.

**2. The role travels in the command context, not as a public flag.** `Io` gets an optional `role`, set only by the server, and each of the eight commands reads it. A command that is run with a role and does not support one fails.
- Rejected: a filter inside `Project`. `tg context` must walk the whole graph to say that hidden intent binds the code, and `tg review` and the write commands open projects of their own, past any filter.
- Rejected: redacting the finished text. Titles would have to be found by string matching.
- Rejected: a global `--role` option. It suggests a restriction that any caller could leave out.

**3. The limited graph is a copy.** `limitGraph(graph, visibility, role)` builds the graph `tg_cypher` queries. Filtering rows afterwards would leave counts, aggregates and `WHERE` conditions working on hidden values.

**4. The role server keeps its role view between calls.** It holds visibility and the limited graph, and rebuilds them when the path, size or modification time of a file it read has changed. Otherwise each `tg_section` call would go from 0.2 s to about 2 s.
- Rejected: a cache on disk, a second store to keep correct for a process that lives as long as the session.

**5. Search embeds every section, then ranks the visible ones.** Passing only visible docs to `vectorsFor` would empty the shared cache for everyone else. The lexical index is built from visible docs, so hidden words do not affect ranking.

**6. The agent file uses `tools` as an allowlist.** Naming `mcp__tg-<role>__*` there already leaves out the full `tg` server and everything else the agent would inherit, so the `disallowedTools` line in the idea note is not needed.

**7. The guard allows `Glob` over the project.** It returns file names only, and `**/*.ts` without a path is its normal use. `Grep` over the project would print docs text, so it needs a source folder.

**8. The guard fails closed, unlike tg's other hooks.** The edit hook stays silent on errors because it only adds context. This one exists to block.

**9. The guard lets the agent read active changes.** Without this a design reviewer could not open the design: the files are in a spec folder and no tool serves them.
- Rejected: `tg mcp --role <name> --subject <change>`. The agent file is written once for a role and starts the same server for every review, so the change would have to be edited into it each time.
- Rejected: a tool that serves the draft. It would repeat `Read`, and agents without file access have `tg role show --content --subject`.
- The agent can open other active changes too. Its caller names the one to review; the guard cannot know which that is.

**10. `tg section` and `tg locate` accept spec ids for everyone, and only the role server searches requirements.** A spec id is looked up in the specs only: 450 of the 2154 spec ids here were similar enough to a section, mostly its test spec, to print that section instead (Dec 25, 2026). No other query changes. Adding requirements to `tg search` would change its ranking, which `improve-tg-search-ranking` and `add-hybrid-ranking` are working on. Behind a role they are ranked by words in a list of their own, so neither the ranking of sections nor the embedding cache changes.

**11. `tg_ontology` has no `check` behind a role.** Its findings cite hidden sections, and checking docs is the author's work, not a reviewer's.

**12. The server refuses a role without `select`.** In the experiment a selected 5% of the docs found as many planted flaws as all of them, while hiding decisions alone gained too little to pass. A role with a `select` may still use `exclude`, which only narrows it. `tg role list` and `show` keep working for every role.

## Parts

The generated agent file:

```yaml
---
name: tg-reviewer
description: <the role's purpose>
tools: Read, Grep, Glob, mcp__tg-reviewer__*
omitClaudeMd: true
mcpServers:
  - tg-reviewer: { type: stdio, command: tg, args: [mcp, --role, reviewer] }
hooks:
  PreToolUse:
    - matcher: "Read|Grep|Glob"
      hooks:
        - { type: command, command: "tg hook claude PreToolUse --role reviewer" }
---
```

The body states the purpose, says that the caller names the change to review and where its files are, says that a marker should be cited and not guessed at, and asks for findings with file and line. A comment line with a hash of the text lets `--write` tell a generated file from an edited one.

## Risks / Trade-offs

- [In an untrusted folder Claude Code skips the server and the hook but still runs the agent] → The command says so, and the agent's text tells it to stop and report when the tg tools are missing.
- [A Claude Code version before 2.1.271 loads `CLAUDE.md` anyway] → The command names the version. tg cannot check it reliably.
- [A `CLAUDE.md` in a subfolder still loads when the agent reads files there] → Documented.
- [A new field in a tool's output leaks a title] → One test plants a unique word in the title and text of a hidden section, calls all eight tools in many ways, and fails if the word appears anywhere.

- [A draft names hidden Decisions in its links] → Accepted: the draft is what is under review, as `add-agent-roles` decides.

## Migration Plan

Nothing to migrate. Deleting the agent file and the `--role` entry restores the earlier state.
