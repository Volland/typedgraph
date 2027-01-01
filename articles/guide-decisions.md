---
page: guide-decisions
pageTitle: "Decisions That Stay Decided"
description: "A practical guide to decisions in Typed Graph: write one in five minutes, keep the options that lost, supersede without losing history, name accepted conflicts with a deadline, and let only people decide."
date: "26 December 2026"
guide: true
related: {page: guide-product.html, title: "Product decisions next to the code"}
---
# Decisions that stay decided

*A practical guide to keeping decisions in Typed Graph: how to write one in five minutes, how to record the options that lost, how to replace one without losing history, and how to name a conflict you accept for now. The output is from tg 0.45.0 on a small shop project.*

---

## Why decisions get made twice

A team decides something in a meeting or a chat. Three months later someone new, or an agent, meets the same question with none of the context, and decides again. Sometimes the answer is the same and an hour is lost. Sometimes it is different, and now the code holds both.

Decision records were meant to stop this, and they often fail for two reasons. They are filed where nobody looks while coding, and nothing notices when the code stops following them. In Typed Graph a decision is a section with named links to its reasons, its people and its code, so it turns up when someone touches that code, and a check complains when the two part ways.

## Write one in five minutes

A decision needs four things: what was decided, why, what lost, and who decided.

```markdown
## Payments through a hosted page

The customer types card details on the provider's page, so no card number reaches our servers.

<option id="hosted-page" outcome="chosen">

Redirect to the provider's hosted checkout. We give up control of that page's design.

</option>

<option id="own-form" outcome="rejected">

Our own card form with the provider's API. Full control, and a full PCI audit every year.

</option>

- motivated_by:: [[constraints#No card numbers stored]] {weight: primary}
- decided_by:: [[people#Alice Moreau]] {role: driver, date: 2026-09-10}
- decided_by:: [[people#Dana Okafor]] {role: consulted, date: 2026-09-09}
```

- **The first paragraph is the decision**, in a sentence a stranger understands. Search results and `tg context` show this paragraph, so it has to stand alone.
- **`<option>` blocks hold the alternatives.** The ontology that `tg init` installs declares them for the `Decision` type, with an `outcome` of chosen, rejected or deferred.
- **`motivated_by` names the reason** as a link, not as prose. Here the reason is a constraint from outside.
- **`decided_by` names people**, each with a role and a date. It comes from the team ontology: `tg gen team-types.md > Types/team-types.md`.

If you start from an empty page, `tg record Decision --title … --summary …` prints the template for you.

## The options that lost are the valuable part

The chosen option is visible in the code. The rejected ones are visible nowhere, and they are what the next person will propose. Because an option is an element with an `outcome`, you can ask for all of them:

```text
$ tg cypher 'MATCH (d:Decision)-[:contains]->(o:Element {outcome: "rejected"})
             RETURN d.title AS decision, o.id AS rejected, o.text AS why'
decision                       | rejected    | why
-------------------------------+-------------+------------------------------------------------------
Discounts apply before tax     | after-tax   | Subtract the discount from the gross price. Simpler
                               |             | to show, but the tax line no longer matches the tax owed.
Payments through a hosted page | own-form    | Our own card form with the provider's API. Full
                               |             | control, and a full PCI audit every year.
Free shipping from 50 euros    | always-free | Free shipping on every order. It costs more than the
                               |             | margin on baskets under 20 euros.
```

(The `why` column is wrapped here to fit the page.)

An agent asked to "just build our own card form" finds this row through `tg search` or `tg context` before it writes any code. An option with an `id` is also a link target: `[[decisions#^own-form]]` works from another section or from a code comment.

## Ask why, and ask who

```text
$ tg cypher 'MATCH (d:Decision)-[r]->(x) WHERE d.title = "Free shipping from 50 euros"
             RETURN type(r) AS relation, x.title AS target, r.role AS role'
relation     | target       | role
-------------+--------------+-------
contains     | threshold-50 | null
contains     | always-free  | null
contains     | threshold-30 | null
motivated_by | Net total    | null
decided_by   | Dana Okafor  | driver
```

```text
$ tg cypher 'MATCH (p:Member)-[:owns]->(d:Decision) RETURN p.title AS owner, collect(d.title) AS decisions'
owner        | decisions
-------------+-----------------------------------------------------------------
Alice Moreau | ["Discounts apply before tax","Payments through a hosted page"]
Dana Okafor  | ["Free shipping from 50 euros","Guest checkout before accounts"]
```

The second query is the one new teammates need: before changing something, who do I ask?

## Change your mind without losing history

A decision that was right in October can be wrong in December. Do not edit the old one. Write a new one that supersedes it:

```markdown
## Free shipping from 40 euros

Orders with a net total of 40 euros or more ship free, for a test of eight weeks; the flat rate below stays 4.90 euros.

- supersedes:: [[product#Free shipping from 50 euros]] {reason: "test of a lower threshold"}
```

The old decision stays as history, and the graph knows which one is current:

```text
$ tg cypher 'MATCH (new:Decision)-[r:supersedes]->(old:Decision)
             RETURN old.title AS was, new.title AS now, r.reason AS reason'
was                         | now                         | reason
----------------------------+-----------------------------+--------------------------
Free shipping from 50 euros | Free shipping from 40 euros | test of a lower threshold
```

Code that still follows the old one is reported by `tg drift`:

```text
src/shipping.ts:2  warning implements-superseded  src/shipping.ts#shippingCost implements …Free shipping from 50 euros, which Free shipping from 40 euros supersedes
```

## Name the conflict you accept

Real projects hold decisions that pull against each other. Guest checkout says no account is needed. The hosted payment page, for now, asks a guest to open a provider account. Pretending the conflict is not there helps nobody. Write it down as debt, with a ticket and a date:

```text
$ tg link "lat.md/product#Product decisions#Guest checkout before accounts" contradicts \
    "lat.md/decisions#Decisions#Payments through a hosted page" --negative \
    --props '{reason: "the hosted page asks a guest to open a provider account", ticket: "SHOP-212", until: "2027-Q1"}'
+- -contradicts:: [[lat.md/decisions#Decisions#Payments through a hosted page]] {reason: "the hosted page asks a guest to open a provider account", ticket: "SHOP-212", until: "2027-Q1"}
Dry run: nothing written. Apply with --write --base 809769ed92bd…
```

The leading minus means "knowingly in conflict". Now the debt is a row in a table, not a memory:

```text
$ tg cypher 'MATCH (a)-[r:contradicts]->(b)
             RETURN a.title AS decision, b.title AS conflicts_with, r.ticket AS ticket, r.until AS until'
decision                       | conflicts_with                 | ticket   | until
-------------------------------+--------------------------------+----------+--------
Guest checkout before accounts | Payments through a hosted page | SHOP-212 | 2027-Q1
```

And a deadline someone wrote down is a promise. When the quarter ends, drift stops warning and fails:

```text
$ tg drift --as-of 2027-04-02
lat.md/product.md:40  error contradiction-expired  the contradiction with …Payments through a hosted page (SHOP-212) was due to be gone by 2027-Q1, which ended 2027-03-31
…
1 error, 2 warnings: 4 implements edges, 3 doc links and 1 deadline checked.
```

Then you either fix the conflict or move the date in a pull request, where the team sees you doing it.

## Who may decide

An agent can draft every line above. It cannot be the decider: the ontology ends `decided_by` at a `Member`, and `tg review` blocks a pull request that records a decision in the name of someone who has not approved it.

```text
$ tg review --since main --approvers bob
lat.md/product.md:47  error decided-by-unapproved  …Free shipping from 40 euros is decided by Dana Okafor (@dana), who has not approved this change (approved by @bob)
```

A decision an agent proposed and nobody took is not lost. It is listed as *proposed, not decided* in the review, and one query finds all of them. [Build the graph with your agent](guide-co-create.md) walks through it.

## Habits that make it work

- **One decision per section.** If the title needs "and", it is two.
- **Decide in the pull request that changes the code.** The diff then holds the reason and the change together, and the review comment shows both.
- **Record the small ones.** "We use whole percent points for discounts" takes two minutes and saves an argument.
- **Harvest the ones made in chat.** `tg harvest` lists decisions made in agent sessions that no section records yet, each with its quote. See [Sessions are evidence](sessions-are-evidence.md).
- **Read the list of debt once a month.** It is one query.

## If you already have ADRs

Keep them. `tg init --spec adr` reads MADR, Nygard and log4brains records in `docs/adr/`, and code points at one with `// @tg: implements:: [[adr:0003]]`. Typed sections in `lat.md/` and ADR files work in the same graph, so you can start with the decisions that hurt and leave the rest where they are.

## Try it

```bash
tg init                                    # installs the Decision type and its template
tg gen team-types.md > Types/team-types.md # people, decided_by, proposed_by
tg record Decision --title "…" --summary "…"
tg drift                                   # superseded decisions and expired debt
```

The shop project is built by [`scripts/guide-project/make.sh`](https://github.com/Volland/typedgraph/blob/main/scripts/guide-project/make.sh). For decisions about the product rather than the code, read [Product decisions next to the code](guide-product-decisions.md).
