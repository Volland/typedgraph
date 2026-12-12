# Home page research and repositioning (December 2026)

Written for: the Typed Graph team. Follows [relaunch-plan.md](relaunch-plan.md), which set up the audience pages; this note is about what the **home page** says first.

## 0. The feedback

> Typed Graph's own page doesn't mention a GitHub Action or the change loop (context, impact, drift, record/link, review). That loop is your best differentiator, so it should be on the front page.

And from the team: highlight the new workflows and features, and make a point about **session memory** and **team memory**.

Both are right. The home page on Dec 12, 2026 opened with the shared-space claim, then spent most of its length on the Obsidian feature list (screenshots, "everything a graph needs", the sidecar install). The change loop shipped in 0.35 to 0.37 and appeared only on `agents.html` and in the docs. A visitor from Claude Code or a pull request link never saw it.

## 1. The market in December 2026

Agent memory is now a crowded category. What a visitor already has in their head when they land:

| Kind | Examples | What it does well | Where it stops |
|---|---|---|---|
| Built-in agent memory | Claude Code `CLAUDE.md` plus auto memory; Cursor rules; VS Code agent memory | Zero setup, ships with the agent | Claude Code's auto memory is per machine; a shared pool needs a third-party tool. Cursor relies on rules files. |
| Repository memory with citations | GitHub Copilot Memory | Each memory cites code, is re-checked against the branch before use, expires after 28 days | Locked to Copilot; facts, not decisions; no review step, no ontology |
| Session capture | claude-mem (tens of thousands of GitHub stars), Memorix, agentmemory, Memmo, Decispher | Turns sessions into searchable memory automatically | Compressed observations in a store nobody reviews; one guide calls shared memory "an unguarded write surface" where anyone can plant instructions |
| Graph memory services | Zep / Graphiti, Cognee, MemoryGraph | Temporal facts, traversal, MCP | Needs a database; the graph is machine-written and lives outside the repo |
| Docs-as-code checks | lat.md, ADR linters, CI scripts that regenerate an ADR index | Fails the build when docs break | No agent memory, no session input, no review of who decided |

Signals worth quoting carefully (preprints and practitioner posts, not standards):

- **Drift is the problem people now name.** A preprint on documentation drift in AI-generated pull requests studies 29,669 PRs in 2,585 repositories. A case study of rules for AI coding agents found documentation drift to be the largest failure class (40.7%), and a single LLM audit pass missed about half. Practitioner posts say it plainly: "stale docs are prompt injection you wrote yourself", and agents read ADRs as instructions.
- **The accepted fix is "AI checks, humans attest".** Teams make CI fail on drift and keep merged decisions immutable, superseded by new ones. That is exactly `tg drift`, `supersedes` and `decided_by` with approvals.
- **Session memory is hot, and it has a trust problem.** Session-capture tools are the fastest-growing part of the category. None of them asks a person before a remembered "fact" starts steering the agent, and none ties it to the code it is about.
- **Citations beat summaries.** Copilot Memory's design, cite code and re-check before use, is the clearest sign that the big vendors agree memory must be verifiable.

## 2. Where Typed Graph wins

Nobody else has all four in one loop:

1. **Intent is reviewed, not just stored.** A decision goes through a pull request. `tg review` blocks a `decided_by` until that person approves. Agents can only `proposed_by`.
2. **It notices when memory goes stale.** `tg drift` compares the git history of code and intent. Copilot re-checks citations at read time, and session-memory tools don't check at all.
3. **Sessions become evidence, not memory.** `tg harvest` reads the transcripts the agent already wrote and proposes decisions, each with a quote the CLI checks against the turn. A person decides what becomes team memory. The transcripts never leave the machine and are redacted before caching.
4. **It is plain Markdown in git, typed by an ontology.** No server, no store, no vendor lock-in. Obsidian, VS Code and any MCP agent read the same files.

**Positioning line:** *Memory your agents propose, your team approves, and your CI keeps true.*

**The category we claim:** team memory for agent-assisted engineering. Session memory is the input, the typed graph is the record, the pull request is where it is decided, and the change loop keeps it current.

**Against the alternatives, one line each (home-page safe):**

- Session memory tools remember everything an agent saw. Typed Graph keeps what the team agreed, with the quote that shows why.
- Copilot Memory cites code for facts. Typed Graph links decisions to code both ways and checks them in CI, with any agent.
- Graph memory services need a database. Typed Graph is Markdown in your repository.
- lat.md checks docs against code. Typed Graph reads the same folders and adds the loop, the ontology and the agent side.

Never claim a competitor is bad. Name what we do differently and link `compare.html`.

## 3. Home page structure (new)

The principle: **lead with the workflow, then the memory story, then the substrate.** Features are proof, not the pitch.

1. **Hero.** "Team memory for agents and humans." Sub-line: agents propose, people decide, CI keeps it true. Three proof chips: change loop, GitHub Action, session harvest.
2. **Install strip** (kept, `#get-started`).
3. **The change loop** (`#change-loop`), new: the five questions as a timeline (before, after, over time, writing, pull request), with real tg output, then the GitHub Action with its workflow YAML.
4. **Three kinds of memory** (`#memory`), new: session memory (`tg sessions`, `tg harvest`), team memory (reviewed decisions, `decided_by`, the team map), project memory (typed docs and code). Each card shows one command.
5. **Session harvest** (`#sessions`), new: real `tg harvest` output and the evidence block, with the privacy rules stated plainly (opt-in, local, redacted, never committed). Marked as in the next release until it ships.
6. **Why a shared space** (kept, shortened).
7. **Ontology** (kept, shortened to one listing and three cards).
8. **Spec frameworks** (kept).
9. **For developers / Obsidian** (merged into one "works where you work" block with the demo videos).
10. **Learn more**: new and change-loop articles first.

Cut from home (still on audience pages): the screenshot grid, the nine-card "everything a graph needs" list, the sidecar MCP install, the four-box architecture. They stay on `obsidian.html`, `docs.html` and `example.html`.

## 4. Content

| Article | Status | Job |
|---|---|---|
| *The change loop* (`blog-change-loop.html`) | exists | Linked from the new home section |
| *Who knows, who decides* (`blog-team-map.html`) | exists | The team-memory deep dive |
| *Your agent's sessions are evidence* (`blog-session-harvest.html`) | **new** | Sessions, harvest, the evidence block, privacy. Real output from the built CLI on the harvest eval transcripts. |

Next, after release: a short "team memory in one pull request" video (harvest, record, review comment, approval), and a Show HN with the session article, since session memory is what people search for now.

**SEO targets to validate:** "claude code session memory", "claude code transcripts", "agent memory pull request review", "architecture decision drift ci", "copilot memory alternative".

## 5. Sources (checked Dec 12, 2026)

- [Building an agentic memory system for GitHub Copilot](https://github.blog/ai-and-ml/github-copilot/building-an-agentic-memory-system-for-github-copilot/) and [Copilot Memory docs](https://docs.github.com/en/copilot/concepts/agents/copilot-memory)
- [Shared team memory for Claude Code](https://dev.to/linkgents/shared-team-memory-for-claude-code-53ef)
- [Memory tooling for AI coding agents (Cognee guide)](https://www.cognee.ai/blog/guides/memory-tooling-ai-coding-agents)
- [claude-mem README](https://raw.githubusercontent.com/thedotmack/claude-mem/325afb60108d4ab04e24d715f244bd591ca33fbe/README.md) and [claude-mem review](https://www.augmentcode.com/learn/claude-mem-65k-stars)
- [Documentation Drift in AI-Generated Pull Requests](https://arxiv.org/pdf/2610.27381)
- [Lessons Outlive Their Failures: rules for AI coding agents](https://arxiv.org/pdf/2610.32578)
- [Architectural claims in agent context files](https://arxiv.org/pdf/2611.29916)
- [Stale docs are prompt injection you wrote yourself](https://blog.codeminer42.com/stale-docs-are-prompt-injection-you-wrote-yourself/)
- [Zep: a temporal knowledge graph for agent memory](https://arxiv.org/html/2501.13956v1) and [Graphiti review](https://vectorize.io/articles/graphiti-review)

Most market sources are vendor blogs or preprints. Quote them as signals, not as facts, and recheck the numbers before they go on the site.
