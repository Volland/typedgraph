---
page: guide-coding
pageTitle: "A Coding Loop with tg"
description: "A practical guide for developers who code with an agent: context before the edit, impact and tests after it, drift, a recorded decision, a reviewer with a role and a pull request that knows who must agree."
date: "26 December 2026"
guide: true
related: {page: guide-decisions.html, title: "Decisions that stay decided"}
---
# A coding loop with tg

*A practical guide for developers who code with an agent: six steps around one change, from "what binds this function" to a pull request that knows which tests to run and who must agree. The output is from tg 0.45.0 on a small shop project, shortened where you see `…` and without the code fences `tg context` puts around quoted text.*

---

## The loop

An agent that codes well still starts every session knowing nothing about your project's rules. You can paste them into the prompt, or you can let the agent ask. The loop below is the asking, made routine.

| Step | Question | Command |
|---|---|---|
| 1. Before | What binds this code? | `tg context` |
| 2. Edit | | your agent, your editor |
| 3. After | What did I touch, and what do I run? | `tg impact` |
| 4. Honest | Did the intent keep up? | `tg drift` |
| 5. Record | What did we learn? | `tg record`, `tg link` |
| 6. Review | Does it hold, and who must agree? | a role, `tg review` |

Each command is also an MCP tool, so the agent can run the loop itself. With Claude Code, the hooks from `tg init` run the first step and the checks without being asked.

The task in this guide: Bob wants free shipping from 40 euros instead of 50, as a test.

## 1. Before: what binds this code

```text
$ tg context src/shipping.ts#shippingCost
- constraint (must): …Prices in integer cents — lat.md/constraints.md:8 — via constrained by
  Money is stored and computed as integer cents, never floats, …
- decision (decided): …Free shipping from 50 euros — lat.md/product.md:9 — via implements
  Orders with a net total of 50 euros or more ship free; smaller orders pay a flat 4.90 euros.
- requirement: openspec:checkout#Free shipping — openspec/specs/checkout/spec.md:18 — via implements
- owner: lat.md/people#People#Dana Okafor of …Free shipping from 50 euros
  @dana, product manager; decides what the shop offers and what it charges.
- scenario: openspec:checkout#Free shipping#Order at the threshold
- scenario: openspec:checkout#Free shipping#Order below the threshold
```

Before a line is changed, three things are known. The number 50 is a product decision, so changing it is not a refactoring. Dana owns it. And the two scenarios have no test in the list, which the next steps confirm.

The list is ranked and cut to a token budget, 1500 by default. It is cheap enough to run on every file the agent opens.

## 2. Edit

The change is one line in `shippingCost`: `freeFromCents` goes from 5000 to 4000. The agent keeps it in integer cents, because the constraint was on its screen.

## 3. After: what did I touch

```text
$ tg impact --since main
src/shipping.ts#shippingCost  changed
  implements  lat.md/product#Product decisions#Free shipping from 50 euros  (lat.md/product.md:9)
    doc  lat.md/people#People#Dana Okafor
  implements  openspec:checkout#Free shipping  (openspec/specs/checkout/spec.md:18)
    ✗ scenario  Order at the threshold  unverified
    ✗ scenario  Order below the threshold  unverified
    doc  lat.md/product#Product decisions
  constraint  lat.md/constraints#Constraints#Prices in integer cents {"strength":"must"}  via code
```

`--since main` compares the working tree with the merge base, as a pull request does. The two crosses say it plainly: this function changed and no test proves either scenario. The agent writes them, each pointing at the scenario it proves:

```ts
// @tg: verifies:: [[openspec:checkout#Free shipping#Order at the threshold]]
it('ships free at the threshold', () => {
  expect(shippingCost(4000)).toBe(0);
});
```

Now the same command ends with the tests to run, and `--tests` prints only those:

```text
$ tg impact --since main --tests
test/shipping.test.ts

$ tg impact --since main --tests | xargs npx vitest run
```

On a large repository that is a short list instead of the whole suite.

## 4. Honest: did the intent keep up

```text
$ tg drift --since main
lat.md/constraints.md:13  warning stale-doc  src/shipping.ts#shippingCost changed in working tree after …Prices in integer cents described it (aed99de)
src/shipping.ts:1  warning stale-intent  src/shipping.ts#shippingCost changed in working tree after openspec:checkout#Free shipping (aed99de); re-read the intent, then record the review
  once re-read: @tg: implements:: [[openspec:checkout#Free shipping]] {reviewed: "fp:e1a6b0c2cfea"}
src/shipping.ts:2  warning stale-intent  src/shipping.ts#shippingCost changed in working tree after …Free shipping from 50 euros (aed99de); re-read the intent, then record the review
…
0 errors, 4 warnings: 4 implements edges, 3 doc links and 0 deadlines checked since aed99de.
```

Each warning asks one question: the code moved, is the intent still true? There are two honest answers.

**Yes, it still holds.** The requirement speaks of "the free shipping threshold" and names no number, so it is still met. Record that you checked, with the marker the finding printed:

```ts
// @tg: implements:: [[openspec:checkout#Free shipping]] {reviewed: "fp:e1a6b0c2cfea"}
```

The `fp:` value is a fingerprint of the function's code. The warning stays quiet until the function changes again. Reformatting does not wake it.

**No, the intent is out of date.** The decision says 50 and the code says 40. Do not mark that as reviewed. Write the new decision.

## 5. Record: what did we learn

```text
$ tg record Decision --file lat.md/product.md --title "Free shipping from 40 euros" \
    --summary "Orders with a net total of 40 euros or more ship free, for a test of eight weeks; …" \
    --edge 'supersedes:: [[product#Free shipping from 50 euros]] {reason: "test of a lower threshold"}' \
    --proposed-by "[[agents#Claude]]"
+## Free shipping from 40 euros
+…
+- supersedes:: [[product#Free shipping from 50 euros]] {reason: "test of a lower threshold"}
+- proposed_by:: [[agents#Claude]]
Dry run: nothing written. Apply with --write --base 72b0d3499a27…
```

If the code still points at the old decision, drift now names the new one:

```text
src/shipping.ts:2  warning implements-superseded  src/shipping.ts#shippingCost implements …Free shipping from 50 euros, which Free shipping from 40 euros supersedes
```

Point the comment at the decision the code now follows, and the loop is closed:

```text
$ tg drift --since main
lat.md/constraints.md:13  warning stale-doc  … after …Prices in integer cents described it (aed99de)
lat.md/people.md:26  warning stale-doc  … after lat.md/people#People#Bob Lindqvist described it (aed99de)
0 errors, 2 warnings: 4 implements edges, 3 doc links and 0 deadlines checked since aed99de.
```

The two that remain are reminders that two sections describe a function that changed. A reviewer reads them and moves on, or runs `tg drift --strict` in CI to make every one count.

## 6. Review: a reader with one job, then the pull request

Before a person looks, let an agent look, and give it less to read. `tg init` sets up three roles and a Claude Code agent for each:

```text
$ tg role list
reviewer  Review a change against the constraints and the requirements it is meant to meet
  sees 3 sections, 0 requirements, 0 scenarios; about 419 tokens, budget 12000
security  Check a change against the rules nobody here can change, what they bind, and what the system must not do
  sees 3 sections, 0 requirements, 0 scenarios; about 425 tokens, budget 12000
qa  Test the behavior of the system against its requirements and their scenarios
  sees 0 sections, 3 requirements, 4 scenarios; about 484 tokens, budget 20000
```

In Claude Code you ask by name: *"Have tg-reviewer look at this branch."* The reviewer reads the source and the diff, and gets the docs only through its role: the constraints and what they bind. In our test of 27 reviews, a selected reader found as many planted flaws from about 5% of the text. [Roles for agents](roles-for-agents.md) has the numbers and their limits.

Then the pull request. One command, or the GitHub Action, puts everything above into one report:

```text
$ tg review --since main --approvers dana,alice
…
Touched
  Requirement Free shipping  openspec/specs/checkout/spec.md:18  tests: test/shipping.test.ts
  Decision Free shipping from 40 euros  lat.md/product.md:42
  …
  Scenario Order at the threshold  openspec/specs/checkout/spec.md:22  tests: test/shipping.test.ts
  Scenario Order below the threshold  openspec/specs/checkout/spec.md:27  tests: test/shipping.test.ts
Constraints
  Prices in integer cents  lat.md/constraints.md:8  binds src/shipping.ts#shippingCost
Lost coverage
  implements …Free shipping from 50 euros  src/shipping.ts:2  nothing else covers it
Tests to run
  test/shipping.test.ts
Doc edges
  …
  + supersedes  …Free shipping from 40 euros → …Free shipping from 50 euros
  + proposed_by  …Free shipping from 40 euros → lat.md/agents#Agents#Claude
  + decided_by  …Free shipping from 40 euros → lat.md/people#People#Dana Okafor
Nothing blocks, 3 warnings since aed99de; 1 requirement with gaps in the project.
```

"Lost coverage" is expected here: the old decision is superseded, so nothing should implement it. Without Dana among the approvers, the same command exits 1, because the diff records a decision in her name.

## A session, start to finish

What you type is short. This is a whole session with Claude Code in a project that ran `tg init`:

1. *"Lower the free shipping threshold to 40 euros for an eight-week test."*
2. The agent searches the docs (hook), runs `tg_context` on `shippingCost`, and tells you the number is Dana's decision.
3. It edits, runs `tg_impact`, writes the two missing tests and runs them.
4. It proposes the new decision with `tg_record` and shows you the diff.
5. Its checks pass (hook), and you open the pull request.
6. The action comments. Dana approves. It merges.

## What the loop costs

The loop is worth it only if intent exists to be found. On a new project that means an afternoon: write the five rules nobody may break, the ten decisions people keep asking about, and link the functions that carry them. After that the loop adds a line or two per change, and most of them are written by the agent.

## Try it

```bash
npm install -g @typedgraph/cli
tg init --integrations github-action
tg context src/your-file.ts
tg impact --since main --tests
tg drift --since main
tg review --since main
```

The reference for each command is [the change loop](the-change-loop.md). The shop project is built by [`scripts/guide-project/make.sh`](https://github.com/Volland/typedgraph/blob/main/scripts/guide-project/make.sh).
