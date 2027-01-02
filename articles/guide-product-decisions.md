---
page: guide-product
pageTitle: "Product Decisions Next to the Code"
description: "A practical guide for product managers: where a product decision lives so code and agents follow it, how to see what is built and tested, a role for product, and how to stay the one who decides."
date: "26 December 2026"
guide: true
related: {page: guide-shared-memory.html, title: "One memory for your agents and your team"}
---
# Product decisions next to the code

*A practical guide for product managers and the engineers who work with them: where a product decision lives so that code and agents follow it, how to see what is built and tested without asking, and how to stay the one who decides when an agent changes a number. The output is from tg 0.45.0 on a small shop project.*

---

## The decision that lived in a slide

Dana decided in October that orders from 50 euros ship free. The reason was good: the median basket is 38 euros, so the threshold asks for one more item. The decision went into a slide and a ticket. The number 5000 went into the code.

In December Bob asks his coding agent to "make shipping cheaper for a test". The agent finds 5000, has no idea what it means, and changes it. Nothing connects the number to Dana, to her reason, or to the option she already rejected.

Product decisions are the ones most often separated from the code, because the people who make them do not live in the repository. This guide puts them there without asking a product manager to become a developer.

## What a product decision looks like

It is a short section in a Markdown file, `lat.md/product.md`:

```markdown
## Free shipping from 50 euros

Orders with a net total of 50 euros or more ship free; smaller orders pay a flat 4.90 euros.

<option id="threshold-50" outcome="chosen">

A threshold of 50 euros. The median basket is 38 euros, so the threshold asks for one more item.

</option>

<option id="always-free" outcome="rejected">

Free shipping on every order. It costs more than the margin on baskets under 20 euros.

</option>

<option id="threshold-30" outcome="deferred">

A threshold of 30 euros. Worth a test once we know what the 50 euro threshold does to basket size.

</option>

- motivated_by:: [[glossary#Net total]]
- decided_by:: [[people#Dana Okafor]] {role: driver, date: 2026-10-01}
```

You can write this in Obsidian, in any editor, or dictate it to an agent and correct the draft. Three habits matter more than the format:

- **Say the decision in the first sentence**, with the numbers in it.
- **Keep the options that lost**, each with its reason. `deferred` is for "not now", which is different from "no".
- **Link the words you use.** "Net total" is a term in the glossary. Is it before or after tax? The link answers that once, for people and for agents.

The developer then adds one comment above the function that carries the decision:

```ts
// @tg: implements:: [[product#Free shipping from 50 euros]]
export function shippingCost(netCents: number): number {
```

From now on, anyone who touches that function, person or agent, is shown the decision, its reason and Dana's name first.

## See what is built, without asking

Requirements live in a spec. This project uses OpenSpec; `tg` reads seven such frameworks. One command answers "where are we":

```text
$ tg trace --gaps
checkout  3 req · 2 implemented · 1 verified · 2 documented
  ✗ Free shipping  — unverified
      implements  src/shipping.ts#shippingCost:1
      ✗ scenario  Order at the threshold
      ✗ scenario  Order below the threshold
      doc         lat.md/product.md
  ✗ Guest checkout  — unimplemented, unverified
      ✗ scenario  Order without an account
      doc         lat.md/product.md

3 requirements: 2 implemented, 1 verified, 2 documented
```

Read it as a product manager would. Free shipping is built, but no test proves either scenario, so "done" means "written". Guest checkout has a decision and a requirement and no code at all. Neither fact needed a status meeting.

`tg trace --html report/` writes the same thing as a small website you can open in a browser or publish from CI, with a page per capability and links to the code.

The reverse question is as useful. Which decisions has nobody built on?

```text
$ tg cypher 'MATCH (d:Decision) OPTIONAL MATCH (c)-[i:implements]->(d)
             WITH d, count(i) AS code WHERE code = 0
             RETURN d.title AS decision_without_code'
decision_without_code
------------------------------
Payments through a hosted page
Free shipping from 50 euros
Guest checkout before accounts
```

This was run on the branch that moved shipping to 40 euros, so the 50 euro decision is correctly without code: it has been superseded. The other two deserve a question each. Is the hosted page built but not linked, or not built?

## Give product its own view

A repository's docs are mostly about engineering. A role names the part that product reads. Add it to `.tg/config.json`:

```json
"product": {
  "purpose": "Answer what the shop offers, why, and what is not built yet",
  "select": [
    "MATCH (r:Requirement) RETURN r",
    "MATCH (d:Decision)<-[:owns]-(:Member {title: \"Dana Okafor\"}) RETURN d",
    "MATCH (c:Concept) RETURN c"
  ],
  "budget": 6000
}
```

```text
$ tg role show product
Role product: Answer what the shop offers, why, and what is not built yet
Sees 3 sections, 3 requirements, 4 scenarios; about 879 tokens, budget 6000

Concept (1)
  lat.md/glossary#Glossary#Net total

Decision (2)
  lat.md/product#Product decisions#Free shipping from 50 euros
  lat.md/product#Product decisions#Guest checkout before accounts

Requirement (3)
  openspec:checkout#Order total
  openspec:checkout#Free shipping
  openspec:checkout#Guest checkout
…
```

The role is useful in two places:

- **In Obsidian.** Open the repository folder as a vault with the Typed Graph plugin, and pick *product* as a filter in the Graph view. You see the requirements, your decisions and the terms, and none of the engineering detail. [Roles in the Graph view](roles-in-the-graph-view.md) shows how.
- **For an agent.** `tg mcp --role product` serves an assistant that answers product questions from that part alone, about 900 tokens here instead of the whole folder.

Read the list before you rely on it. This one has a gap: the new 40 euro decision is missing, because the role follows `owns` and nobody has said yet that Dana owns it. A role is a query, and a query shows what you asked for.

## Stay the one who decides

Back to Bob and his agent. With the decision in the graph, the same request goes differently. The agent sees that 50 is Dana's decision, changes the code, and writes a proposal instead of silently moving a number:

```markdown
## Free shipping from 40 euros

Orders with a net total of 40 euros or more ship free, for a test of eight weeks; the flat rate below stays 4.90 euros.

- supersedes:: [[product#Free shipping from 50 euros]] {reason: "test of a lower threshold"}
- proposed_by:: [[agents#Claude]]

Bob asked for the lower threshold in the session that changed shippingCost. Basket data for the test is not in the repository.
```

The pull request then carries a comment from the Typed Graph action. This is its text when Dana has approved:

```markdown
### Typed Graph review: ✅ nothing blocks

4 warnings · base `aed99de` · deadlines as of 2026-12-26 · approved by @dana

- **Requirement** Free shipping `openspec/specs/checkout/spec.md:18` · no tests
- **Decision** Free shipping from 40 euros `lat.md/product.md:41` · no tests

- added `supersedes` …Free shipping from 40 euros → …Free shipping from 50 euros
- added `proposed_by` …Free shipping from 40 euros → lat.md/agents#Agents#Claude
- added `decided_by` …Free shipping from 40 euros → lat.md/people#People#Dana Okafor
```

(Shortened: the real comment folds each list and adds the constraints, the lost coverage and the warnings.) If the pull request says "decided by Dana" and Dana has not approved it, the check fails:

```text
error decided-by-unapproved  …Free shipping from 40 euros is decided by Dana Okafor (@dana), who has not approved this change (approved by @bob)
```

For a product manager this is the whole point. You do not have to watch the repository. A change to something you decided comes to you as a pull request with your name on it, and it cannot merge as your decision without your approval.

## Questions you can now ask

Each of these is one query, and an agent with the MCP tools will write it for you from the plain question.

| Question | What answers it |
|---|---|
| What did we decide about shipping, and why? | `tg search "shipping"`, then the section |
| What did we reject, so we do not propose it again? | options with `outcome: "rejected"` |
| What are we waiting to test? | options with `outcome: "deferred"` |
| What is specified and not built? | `tg trace --gaps` |
| What changed in what we offer this quarter? | `supersedes` edges and their dates |
| Which agent proposals wait for me? | `proposed_by` without `decided_by` |
| Where do two decisions pull against each other? | `-contradicts` edges, with ticket and deadline |

## Start small

1. Ask a developer to run `tg init` and `tg gen team-types.md > Types/team-types.md`.
2. Write the five product decisions people ask you about most. Ten minutes each.
3. Ask the developer to link the functions that carry them.
4. Turn on the GitHub Action, and make yourself the `decided_by` of your decisions.

Then wait for the first pull request that touches one. That is when it pays back.

## Try it

```bash
tg trace --gaps                 # what is specified, built and tested
tg trace --html report/         # the same, as a website
tg role show product            # after adding the role
tg search "what did we decide about shipping"
```

The shop project is built by [`scripts/guide-project/make.sh`](https://github.com/Volland/typedgraph/blob/main/scripts/guide-project/make.sh). The general method for decisions is in [Decisions that stay decided](guide-decisions.md).
