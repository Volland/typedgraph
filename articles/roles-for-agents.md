---
page: blog-agent-roles
pageTitle: "Roles for Agents"
description: "A role in .tg/config.json says which part of your docs one kind of agent works from. How to declare one, how to put a Claude Code agent behind it, and what 27 test reviews did and did not show."
date: "26 December 2026"
summary: "A role gives an agent the part of your docs its job needs. How to declare one, how to put a Claude Code agent behind it, and what 27 test reviews showed: as many flaws found from 5% of the text, and no clear gain from hiding decisions."
tags: [Agents, Teams, Guide]
order: 3
related: {page: blog-graph-view-roles.html, title: "One graph, several readers: roles in the Graph view"}
---
# Give your reviewer less to read

*A role in `.tg/config.json` says which part of your docs one kind of agent works from. A security reviewer gets the constraints and the requirements still pending, not the whole folder. How to declare one, how to put a Claude Code agent behind it, and what 27 test reviews did and did not show. The output below is from tg 0.43.0 on a small auth project, shortened where you see `…`.*

---

## Every agent reads everything

A project that writes down its intent ends up with a lot of it. The docs and specs that surround one change in the Typed Graph repository come to between 28,000 and 48,000 tokens. An agent that writes code can use much of that. A reviewer with one question, such as "does this design break a rule we cannot change?", needs a few pages.

You can tell the reviewer in its prompt which files to read. That works until someone adds a file, moves a section or forgets to update the prompt. The graph already knows which sections are constraints and which requirements are pending, so let it choose.

That is a role: a named reader with a purpose and a rule for what it sees.

## Declare a role

The example project has two constraints, three decisions and an OpenSpec change called `add-remember-me` that is waiting for review. Roles live in `.tg/config.json`, which is committed, so the whole team has the same ones. Since 0.45 `tg init` can put three general roles there (see "Roles to start with" below); this one is written by hand for one question:

```json
{
  "roles": {
    "security": {
      "purpose": "Check that a change respects every constraint",
      "select": [
        "MATCH (c:Constraint) RETURN c",
        "MATCH (r:Requirement) WHERE r.status = 'pending' RETURN r"
      ],
      "exclude": { "types": ["Decision"] },
      "budget": 4000
    }
  }
}
```

Queries select and rules cap. `select` is a list of Cypher queries, and the role sees everything they return together. `exclude` names folders and types the role never sees, whatever the queries say. Only `purpose` is required.

Why Cypher and not a list of folders? Because a query can follow an edge. "Every constraint, and whatever a constraint binds" is one more line, and no folder list can say it:

```cypher
MATCH (:Constraint)-[:constrains]->(x) RETURN x
```

A section you add next month is covered without touching the role, as long as it has a type.

## See what it sees

```text
$ tg role list
security  Check that a change respects every constraint
  sees 2 sections, 1 requirement, 1 scenario; about 280 tokens, budget 4000

$ tg role show security
Role security: Check that a change respects every constraint
Sees 2 sections, 1 requirement, 1 scenario; about 280 tokens, budget 4000

Constraint (2)
  lat.md/constraints#Constraints#Session limit
  lat.md/constraints#Constraints#No tokens in logs

Requirement (1)
  openspec:auth#Remember me

Scenario (1)
  openspec:auth#Remember me#Next morning

Hidden, shown as markers:
  Decision: 3
  Requirement: 1
  Scenario: 1
  Section: 12
…
```

Read this list before you give the role to an agent. A role that leaves out the one section that matters can produce a confident review with a hole in it, and the review may not tell you so.

Add `--content` to print the text itself. Here a visible constraint links to a hidden decision:

```text
$ tg role show security --content
…
- Constraint: lat.md/constraints#Constraints#Session limit — lat.md/constraints.md:9
## Session limit

A stolen credential must stop working within 15 minutes.

- constrains:: hidden:security/e8505d19 (Decision) {strength: must}
…
```

The link became a **marker**. The reader learns that a decision exists and that this constraint binds it, but not what it says. If a review cites the marker, you can look it up:

```text
$ tg role resolve hidden:security/e8505d19
lat.md/decisions#Decisions#Short-lived access tokens  (Decision)  lat.md/decisions.md:8
```

Set `outside` to change this. `marker` is the default, `title` shows the type and title of hidden sections, and `silent` says nothing about them.

## Put an agent behind it

### Claude Code: a subagent

```bash
tg role agent security --write
```

This writes `.claude/agents/tg-security.md`. In Claude Code, ask for a review by name: *"Have tg-security review the change add-remember-me."* The agent gets four things:

- **The role's own MCP server.** It has eight read tools, and all of them answer from what the role sees.
- **`Read`, `Grep` and `Glob` for source code and the draft.** A hook blocks them on docs, specs and the folders the role excludes. The draft itself, the files of the change under review, is always readable.
- **No `CLAUDE.md`.** Project instructions often name the very decisions a role leaves out.
- **An instruction to stop if its tools are missing**, rather than review from nothing.

When it reaches for a doc directly, the hook sends it back to the graph:

```text
Read is blocked on docs, specs, notes and the folders the role excludes; use tg_section, tg_search or tg_context instead. …
```

You need Claude Code 2.1.271 or later, `tg` on your `PATH`, and a folder you have trusted in Claude Code. In an untrusted folder the agent starts without its tools and without the hook.

### Any other MCP client

```bash
tg mcp --role security
```

Every tool of this server respects the role. A search returns what is visible and counts what is not:

```text
Section: [[lat.md/constraints#Constraints#No tokens in logs]] (lexical match)
…
2 Decisions matched and are hidden
1 Requirement matched and is hidden
```

`tg_context` still walks the whole graph. Ask what binds `refresh` in `src/session.ts` and you get both constraints, plus a marker for the decision that function implements. The agent knows it is missing something, and can say so.

The file guard exists only for Claude Code. In another client, limit the agent's file tools yourself, or it can read around the role.

### No MCP at all

```bash
tg role show security --content --subject add-remember-me
```

This prints one prompt: what the role sees, then the whole draft exactly as written. Pipe it to any model. The example draft has these two lines:

```text
1. With "Remember me", the access token lives for 24 hours.
2. The refresh endpoint logs the token it replaced, for support.
```

Both break a constraint printed a few lines above them, one the 15-minute limit and the other the ban on tokens in logs. The constraints take 166 tokens and the draft 213. That is the whole reading list.

## Does it work? What we measured

We had two ideas about why roles might help, and tested them apart before building the server.

- **Hiding:** a reviewer who does not see earlier decisions is less swayed by them, and finds more flaws.
- **Selecting:** a reviewer who sees only what matters finds as many flaws from far less text.

We took three archived changes, planted three flaws in each, and had each reviewed three times with all docs, three times with decisions hidden and three times with a selection. That makes 27 reviews. The pass rules were committed before the first run, and the scorer did not know which review was which.

| | All docs | Decisions hidden | Selected |
|---|---|---|---|
| Planted flaws found, of 27 | 18 | 19 | 19 |
| Tokens of docs, three drafts | 115,913 | 47,171 | 5,287 |

**Selecting passed.** Reviewers found as many flaws from about 5% of the text.

**Hiding did not.** One more flaw is noise, and our rule asked for four. So `tg mcp --role` refuses a role without a `select`:

```text
role "reader" has no "select": a role needs one to be served, since hiding alone did not make reviews better. tg role show works for it
```

Take this for what it is. It was 27 reviews by one model with one scorer, and every version found the same seven of the nine flaws in all of its runs or in none. It shows that leaving text out did not hurt here, not that it makes reviews better. And every reviewer saw the constraint that a flaw broke. A role that leaves out the wrong section is a risk we did not measure. The [protocol, the numbers and their limits](https://github.com/Volland/typedgraph/blob/main/docs/research/roles-experiment.md) are in the repository.

What you can count on is the saving: a review that reads 5% of the docs costs less, and you can run several with different purposes.

## A role is not access control

A role decides what a reader works from, not what it is allowed to know. Anyone who can open the files can read what a role hides, and so can an agent with a shell. Even behind the guard, a comment in the source code can name a hidden decision. If something must stay secret from an agent, keep it out of the repository the agent runs in.

## When a role is wrong

A filter that fails quietly is worse than none, so a role fails loudly.

- **A typo breaks the whole role.** Write `exlude` and the role cannot be used at all: `unknown key "exlude"`. Ignoring the key would show more than you meant.
- **A renamed type is caught.** `tg ontology check` reports `role "security" names the type 'Constrain' … did you mean 'Constraint'?`, and also a role that sees nothing. A role that waits for a type your project has nothing of yet is fine (since 0.45).
- **A role that is too big says so.** `tg role list` marks a role whose text is larger than its budget.

One trap is ordinary Cypher. `WHERE d.status <> 'superseded'` also drops every decision with no `status`, because comparing with a missing value is never true. Write `coalesce(d.status, '') <> 'superseded'` to keep them.

## Roles to start with

Since 0.45, `tg init` offers three roles for a project that has none: `reviewer`, `security` and `qa`. It writes a Claude Code agent for each, and `tg init --roles qa` adds a single one. They select and hide nothing on purpose, because hiding did not pay off in our test. Treat them as a start and narrow them to your project, as in these two.

**A security reviewer** that sees the constraints and everything they bind:

```json
"security": {
  "purpose": "Check changes against the rules nobody here can change",
  "select": [
    "MATCH (c:Constraint) RETURN c",
    "MATCH (:Constraint)-[:constrains]->(x) RETURN x"
  ],
  "budget": 12000
}
```

**A tester** that sees the requirements of the part it tests. Selecting a requirement brings its scenarios along:

```json
"qa": {
  "purpose": "Test sign-in against its requirements and their scenarios",
  "select": ["MATCH (r:Requirement) WHERE r.capability = 'auth' RETURN r"],
  "budget": 20000
}
```

Start with one role and one question. If you cannot write its purpose in a sentence, it is probably two roles.

## Try it

```bash
npm install -g @typedgraph/cli      # 0.42 or later
tg init --roles security            # 0.45 or later; or write "roles" in .tg/config.json yourself
tg role list
tg role show security
tg role agent security --write
```

People can use the same roles: Obsidian's Typed Graph view offers them as filters, which is the subject of [One graph, several readers](roles-in-the-graph-view.md). Every key and command is in the [roles reference](docs/roles.html#roles).
