# Lenses: different agents see different parts of the graph

Idea note, Dec 23, 2026. Should Typed Graph show each agent only part of the graph, either so it works better or so it can't learn a secret? Status, later the same day: the Focus lens is planned as **Roles** in three OpenSpec changes (`add-agent-roles`, `add-role-mcp`, `add-role-graph-view`); the Disclosure lens stays an idea. Where this note and the changes differ, the changes win; see [What the review changed](#what-the-review-changed). The terms in bold are defined in `CONTEXT.md`.

## TL;DR

- **It is two features that share one definition.** A **Lens** is a named selection over the graph. A **Focus lens** hides content so an agent works better. A **Disclosure lens** hides content the agent must not learn. They need opposite defaults, so each Lens says which it is.
- **MCP can enforce the second only when the agent has no other way in.** An agent with file tools can open `lat.md/` directly. A Disclosure lens is therefore served by the sidecar, or as an exported folder, and never by a local `tg mcp`.
- **The benefit is unproven.** Nobody has shown that a Focus lens improves reviews. The experiment below runs after the first change and before any agent works behind a role.

## Where the idea comes from

The [Elephant-Goldfish Model](https://github.com/google/elephant-goldfish-model) drafts a design with an agent that holds the whole project context (the elephant) and reviews it with fresh agents that see only the draft and its sources (the goldfish). The goldfish finds what the elephant assumes without saying. The isolation is about bias, not secrecy.

Typed Graph works against this today. `tg mcp` serves the whole project to every agent, and the instructions `tg init` writes to `CLAUDE.md` tell each agent to search the docs first, so a goldfish that loads them quickly becomes an elephant.

## The two kinds

| | Focus lens | Disclosure lens |
| --- | --- | --- |
| Purpose | Better work: less bias, less overload | Keep a secret |
| Starts with | Everything visible | Nothing visible |
| Unit | Section | Whole note |
| Hidden content | Shown as a **Hidden marker** | No trace: no title, count or error message |
| Delivered by | `tg mcp --lens <name>` | Sidecar token first, exported folder second |
| If filtering fails | A worse review | An incident |

## Decisions reached

1. **Rules are `include` and `exclude` lists over folders, types and properties, not Cypher.** A Cypher selection is hard to review, and one changed edge elsewhere could expose a note. In a Disclosure lens a note is visible only if an `include` matches, `exclude` always wins, and an edge never grants access.
2. **Rules and Grants live apart.** Rules go in `.tg/config.json`, where they are versioned and reviewed. A **Grant**, which gives a token its Lens, goes in the sidecar's own config outside the vault. It stores a fingerprint of the rules it approved, and changed rules wait for a new approval.
3. **A goldfish gets a marker and cannot open it.** It sees the lens, the type and an opaque id, such as "hidden by lens `reviewer`: 1 Decision". It cites the id in a finding, and the elephant resolves it: either "already decided, so the draft must say so" or "a real gap". Silence would cause false findings, and reveal on request would turn the goldfish back into an elephant.
4. **A Focus lens is fixed when the server starts.** A `lens` argument on each tool call was rejected, because an agent could change its own lens. Pasting a filtered context pack into the prompt was left out for now, so agents without per-subagent MCP servers get no Focus lens.

## How it could work

### Focus lens in Claude Code

`tg` would generate one agent file per role in `.claude/agents/`:

```yaml
name: tg-reviewer
tools: Read, Grep, Glob, mcp__tg-reviewer
disallowedTools: mcp__tg
omitClaudeMd: true
mcpServers:
  - tg-reviewer: { command: tg, args: [mcp, --lens, reviewer] }
```

- `disallowedTools` matters because [subagents](https://code.claude.com/docs/en/sub-agents) inherit the project's servers, including the unfiltered `tg`. `omitClaudeMd` keeps out the instruction to search everything.
- A `PreToolUse` hook would block `Read`, `Grep` and `Glob` on the docs, `openspec/` and `.tg/`. The Claude Code docs show such a hook for `Bash`; that it works for the other tools is untested.
- The file cannot ship in a plugin, because plugin subagents ignore `hooks` and `mcpServers`.
- In the CLI most commands read docs through `Project` (`packages/cli/src/project.mts`), so one filter there covers most tools. Sessions, the embedding cache and git diffs are read elsewhere and need their own handling.

### Disclosure lens in the sidecar

Each Lens gets its own graph and search index, built only from allowed notes. Filtering results afterwards is not enough:

- `RETURN count(n)` counts hidden notes without returning them.
- A path query can connect two visible notes through a hidden one.
- Vector search takes the top `k` first, so removing hidden hits leaves gaps.

`Ops` (`packages/sidecar/src/ops.mts`) already takes its graph and index as inputs, so one instance per Lens fits. Links from visible notes to hidden ones must be redacted during the build, since `[[Acme pricing 2027]]` gives the title away. `tg export` needs the same for the folder variant: today it turns such links into plain text, which keeps the title.

A preview command, such as `tg lens show <name> --diff`, would list what is visible and what a change would add.

## How much the graph gives away

We counted this repo's graph with `tg cypher` on Dec 23, 2026, as if a Lens hid all 196 nodes labeled `Decision`. Nodes with other labels still have 499 edges to them:

| Edge | Count |
| --- | --- |
| `references` | 216 |
| `contains` | 143 |
| `implements` | 131 |
| `constrains` | 9 |

For a Focus lens these are where markers appear. For a Disclosure lens each one is a leak unless the link is redacted.

## Risks and open questions

- **A false sense of security.** A Focus lens is not a boundary, and source code still names hidden Decisions in `@tg:` comments. A local `tg mcp` should refuse to start with a Disclosure lens.
- **Property edits.** The fingerprint covers rules, not notes. Whoever can edit `audience` on a note can expose it, so sensitive content should sit in a folder an `exclude` names.
- **Mixed notes.** Whole-note disclosure assumes a note with one secret paragraph can be split. We have not tested that on a real vault.
- **Other surfaces.** `GET /status`, error messages and the ontology's own type names could all reveal hidden content. Each needs a check.
- **Memory.** One graph and index per Lens costs memory. Vectors can be reused where the embedded text is identical.

## What the review changed

A review on Dec 23, 2026 against the code, the Claude Code docs and other products changed the plan for the Focus lens:

| This note said | The changes say | Why |
| --- | --- | --- |
| Rules, not Cypher | Queries select, rules cap | Only a query can say "Constraints and what they constrain". A wrong query costs a worse review here, not a leak |
| Filter by property | No property rule | 193 of 196 Decisions have no `status`, so such a rule misses them silently |
| One filter in `Project` covers most tools | Each of eight tools applies the role | `tg review` and the write commands open their own `Project`, and `tg check` and `tg trace` would report hidden content as errors |
| Limits what an agent reads, not what it writes | A role server has no write tools | `tg mcp` always serves `tg_record` and `tg_link` |
| `disallowedTools: mcp__tg` | An allowlist in `tools` | The allowlist already leaves out everything else |

It also found two traps: a search over part of the docs would shrink the shared embedding cache, and `tg context` names the items it leaves out.

The evidence for the benefit is mixed. In [one study](https://arxiv.org/abs/2603.12123) of 30 artifacts, a review in a fresh session beat a second review in the same session, but it was not significantly better than a fresh reviewer that was given context (p=0.057).

A second review the same day, against the code and this repository's graph, changed the plan again:

| The changes said | They now say | Why |
| --- | --- | --- |
| The guard blocks every spec folder | Files of an active change are readable, and `tg role show --subject` prints them | A design reviewer could not open the design |
| Tools serve sections | `tg section`, `tg locate` and the role's search cover requirements and scenarios | No tool gave a scenario's steps |
| Nine reviews in three arms | 36 reviews in four arms, on docs from before each change | One run could decide, and selecting roles were never tested |
| The Graph view shows what an agent sees | It filters notes by a role, once someone asks | The vault's graph has notes, not sections |

Others solve parts of this. [Neo4j](https://neo4j.com/docs/operations-manual/current/authentication-authorization/privileges-reads/) separates finding a node from reading it, which is where `outside: title` comes from. [Palantir's agents](https://www.palantir.com/docs/foundry/agent-studio/retrieval-context) start from a filtered object set, the [GitHub MCP server](https://github.com/github/github-mcp-server/blob/main/docs/server-configuration.md) limits tools per connection, and an [Obsidian MCP server](https://github.com/cyanheads/obsidian-mcp-server) limits folders. We found none that selects by typed relations for a coding agent.

## Fit with the roadmap

- **Operating rules.** No outside request yet, and no phase gate moves. Roles are planned as a stated exception; the Disclosure lens stays an idea.
- **Disclosure lens.** It fits the hosted MCP endpoint in the roadmap's Later section, where several agents with different rights would share one vault.
- **Agents propose, people decide.** Unchanged. A Lens limits what an agent reads, not what it writes.

## What would start it

**Focus lens:** started. This experiment decides whether agents get roles that hide content. Take three archived OpenSpec changes and plant known flaws in copies: a missing reason, a contradiction with a Constraint, an unstated assumption. Fresh agents review each copy three times with everything visible, with a selection, with content hidden silently, and with markers: 36 reviews. Compare planted flaws found, false findings and tokens. Hiding has to find more than full visibility; selecting has to find about as much from half the text. The rules are in the tasks of `add-agent-roles`. Three drafts give a signal, not proof.

**Disclosure lens:** one real user with a named secret and an agent that must not see it. No experiment is needed.
