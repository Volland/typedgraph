---
page: guide-co-create
pageTitle: "Build the Graph with Your Agent"
description: "A practical guide to writing project memory together with a coding agent: the agent proposes with a diff first, three checks catch its mistakes, and a person decides in the pull request."
date: "26 December 2026"
guide: true
related: {page: guide-coding.html, title: "A coding loop with tg"}
---
# Build the graph with your agent

*A practical guide to writing your project's memory together with a coding agent: who writes what, how an agent adds a decision without owning it, and the three checks that catch its mistakes. The output is from tg 0.45.0 on a small shop project, shortened where you see `…`.*

---

## The split that works

Nobody enjoys writing documentation after the work is done, and an agent that has just done the work knows most of what should be written. So let it write. The trouble starts when the agent also decides: a Markdown file accepts "decided by Dana" from anyone.

The split that works is simple.

| | The agent | A person |
|---|---|---|
| Notices that a choice was made | yes | sometimes |
| Drafts the section and its links | yes | reviews it |
| Says where the reason came from | quotes the session | confirms it |
| Decides | never | always |
| Changes the vocabulary | proposes | approves the diff to `Types/` |

Typed Graph does not leave this split to good manners. The ontology says who may be at the end of a `decided_by` edge, the write commands refuse the rest, and the pull request waits for the person named.

## Step 1: the agent learns your words

An agent should not invent a relation when the project already has a name for it. `tg ontology` prints every type and edge with a description, and the instructions that `tg init` installs tell the agent to read it once per session:

```text
$ tg ontology
Ontology from Types/: 4 schema files, 10 types, 21 edge types
…
  Decision  (Types/code-types.md)
    A choice that was made, with its reason and the alternatives rejected. An ADR is one.
    elements:
      <option> — An alternative that was considered, and why it won or lost. …
…
  decided_by: Decision → Member  (Types/team-types.md)
    Who made this decision, and in what role. An agent can propose; only people decide.
  proposed_by: Decision|Requirement|Change → Member|TeamAgent  (Types/team-types.md)
    Who first wrote this down, a person or an agent.
```

That one line, `decided_by: Decision → Member`, is the rule of this guide. An agent is a `TeamAgent`, so it cannot be the target.

## Step 2: the agent proposes, with a diff first

Bob asks Claude to lower the free shipping threshold to 40 euros for a test. The code change is one line. The reason is in the chat and nowhere else, so the agent records it:

```text
$ tg record Decision --file lat.md/product.md \
    --title "Free shipping from 40 euros" \
    --summary "Orders with a net total of 40 euros or more ship free, for a test of eight weeks; the flat rate below stays 4.90 euros." \
    --body "Bob asked for the lower threshold in the session that changed shippingCost. Basket data for the test is not in the repository." \
    --edge 'supersedes:: [[product#Free shipping from 50 euros]] {reason: "test of a lower threshold"}' \
    --proposed-by "[[agents#Claude]]"
base lat.md/product.md 72b0d3499a27…
+## Free shipping from 40 euros
+
+Orders with a net total of 40 euros or more ship free, for a test of eight weeks; the flat rate below stays 4.90 euros.
+
+- supersedes:: [[product#Free shipping from 50 euros]] {reason: "test of a lower threshold"}
+- proposed_by:: [[agents#Claude]]
+
+Bob asked for the lower threshold in the session that changed shippingCost. Basket data for the test is not in the repository.
+
Dry run: nothing written. Apply with --write --base 72b0d3499a27…
```

Three things make this safe to hand to an agent:

- **Nothing is written without `--write`**, and `--write` needs the `--base` hash of the dry run. If the file changed in between, the write is refused.
- **It only adds lines.** `tg record` adds a section and `tg link` adds one edge. Neither can delete or reword what a person wrote.
- **The whole project is checked with the new text in place** before anything is written.

Notice what a good proposal says: where the request came from, and what the agent does not know ("basket data is not in the repository"). A proposal that admits a gap is more useful to Dana than one that sounds sure.

## Step 3: the checks catch the mistakes

Agents make three kinds of mistake when they write to a graph. Each has a check.

**A relation that does not exist.** The agent writes `motivates` where the project says `motivated_by`:

```text
- lat.md/product.md:45: unknown-edge edge type 'motivates' is not in the ontology; did you mean 'motivated_by'?
1 finding; nothing written.
```

**A decision in its own name.** The agent writes itself as the decider:

```text
- lat.md/product.md:45: wrong-target 'decided_by' ends at Member, not TeamAgent
1 finding; nothing written.
```

**A decision in someone else's name.** This one passes the ontology, because Dana is a `Member`. So the MCP server starts every write with `--no-decided-by`, and an agent that tries gets:

```text
only people decide: an agent may not write decided_by; record who proposed it with proposed_by
```

An agent with a shell can still edit the file by hand. That is what the last check is for.

## Step 4: a person decides, and the pull request holds them to it

After the agent's write, one query shows what is waiting:

```text
$ tg cypher 'MATCH (d:Decision)-[:proposed_by]->(a:TeamAgent)
             OPTIONAL MATCH (d)-[r:decided_by]->(p:Member)
             WITH d, a, count(r) AS deciders WHERE deciders = 0
             RETURN d.title AS waiting_for_a_person, a.title AS proposed_by'
waiting_for_a_person        | proposed_by
----------------------------+------------
Free shipping from 40 euros | Claude
```

Dana reads the proposal, agrees, and adds her line. She can type it or use `tg link`:

```text
$ tg link "lat.md/product#Product decisions#Free shipping from 40 euros" decided_by \
    "lat.md/people#People#Dana Okafor" --props '{role: driver, date: 2026-12-26, assisted_by: "Claude Code"}'
+- decided_by:: [[lat.md/people#People#Dana Okafor]] {role: driver, date: "2026-12-26", assisted_by: "Claude Code"}
Dry run: nothing written. Apply with --write --base 89e3f8cd1cbd…
```

`assisted_by` is disclosure as plain data: the decision is Dana's, and an agent helped draft it.

Now suppose the line was not typed by Dana. Someone, or something, wrote it for her, and Bob approved the pull request:

```text
$ tg review --since main --approvers bob
lat.md/product.md:47  error decided-by-unapproved  …Free shipping from 40 euros is decided by Dana Okafor (@dana), who has not approved this change (approved by @bob)
…
Doc edges
  + supersedes  …Free shipping from 40 euros → …Free shipping from 50 euros  lat.md/product.md:45
  + proposed_by  …Free shipping from 40 euros → lat.md/agents#Agents#Claude  lat.md/product.md:46
  + decided_by  …Free shipping from 40 euros → lat.md/people#People#Dana Okafor  lat.md/product.md:47

Blocking: 1 error, 4 warnings since aed99de; 2 requirements with gaps in the project.
```

A `decided_by` that a diff adds must name someone who approved that diff. The GitHub Action passes the approvers in, and reruns when Dana approves:

```text
$ tg review --since main --approvers dana
…
Nothing blocks, 4 warnings since aed99de; 2 requirements with gaps in the project.
```

## Make the agent's part routine

You do not have to ask for any of this each time.

- **Instructions.** `tg init` writes a block into `CLAUDE.md`, `AGENTS.md` or your agent's rules file: search first, use the ontology's names, update the docs with the code, run the checks before finishing.
- **Skills.** Eight skills cover the common jobs, among them `tg-docs` for writing typed sections, `tg-team` for routing a "why" question to the person who knows, and `tg-harvest` for turning past sessions into proposals.
- **MCP.** `tg mcp --proposed-by "[[agents#Claude]]"` serves the write tools with the agent's name already on every proposal.
- **Hooks.** For Claude Code, a hook runs the checks before the agent stops, so a broken link does not reach you.

## Where the agent should not write

- **`Types/`.** A new edge type changes what every section may say. Let the agent propose it, and review it like a schema migration.
- **`people.md`.** Who owns and who knows what is for the people in it to say.
- **A decision's outcome.** `status: accepted` and `decided_by` are a person's lines.

## What co-creation gives you

After a month the graph holds things nobody would have typed: the reason a threshold moved, the option that was tried and dropped, the name of the person who agreed. The agent wrote most of the words. People made every decision, and the pull request history proves it.

## Try it

```bash
tg init                                   # instructions, skills, hooks, MCP
tg gen team-types.md > Types/team-types.md
tg record Decision --title "…" --summary "…" --proposed-by "[[agents#Claude]]"
tg review --since main --approvers your-login
```

The shop project is built by [`scripts/guide-project/make.sh`](https://github.com/Volland/typedgraph/blob/main/scripts/guide-project/make.sh). For the read side, see [One memory for your agents and your team](guide-shared-memory.md), and for the team ontology, [A team map in tg](team-map-people-and-agents.md).
