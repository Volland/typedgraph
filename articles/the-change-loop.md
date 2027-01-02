---
page: blog-change-loop
pageTitle: "The Change Loop"
description: "Before an edit, after it, over time and in the pull request: tg context, impact, drift, record, link and review, and a GitHub Action that keeps one comment per pull request. What each does, why a team with coding agents needs it, and how to use it."
date: "10 December 2026"
summary: "Six commands and a GitHub Action that read the typed graph from the side of a change. Context before the edit, impact after it, drift over time, record and link for agents that propose, and a pull request review that blocks a decision nobody approved. Real output from one branch."
tags: [Developers, Teams, Guide]
related: {page: blog-specs-that-know-their-code.html, title: "Specs that know where their code is"}
---
# The change loop: what binds this code, what did my change touch, did the intent keep up

*Six new commands and a GitHub Action that read your typed graph from the side of a change: before an edit, after it, over time and in the pull request. What each one does, why a team that works with coding agents needs it, and how to use it. Every output below is a real run of tg 0.37.1 on a small shop project with one branch.*

---

## The problem is not writing the docs

Most teams that keep intent next to code have the same experience. The first month is great: decisions, requirements and constraints are written down, linked to the code, checked by `tg check`. Then the code moves and nobody opens the docs. Six months later the decision says one thing, the function does another, and an agent that reads the decision writes code against a fiction.

A link graph does not fix that by itself. A graph that is correct on the day you build it and wrong a week later is worse than none, because people trust it. What was missing was the other half: tools that look at *change* and ask the graph a question every time something moves.

So we built the change loop. It is five questions, asked at the moment each one matters.

| When | Question | Command |
|---|---|---|
| Before the edit | What binds this code? | `tg context` |
| After the edit | What did my change touch, and what do I run? | `tg impact` |
| Over time | What moved on without its intent? | `tg drift` |
| When writing docs | How does an agent record a decision safely? | `tg record`, `tg link` |
| In the pull request | Does this change hold, and who must agree? | `tg review`, and the GitHub Action |

Everything here is read-only, except `record` and `link`, which only ever add lines and show a diff first. All of it works from files and git. There is no server and no index to keep fresh.

The example is a tiny shop: `src/cart.ts` computes an order total, a constraint says money is integer cents, a decision says discounts apply before tax, and an OpenSpec requirement says the total is computed from line items, the discount and the tax rate. The branch `percent-discounts` changes how discounts are read.

## Before the edit: `tg context`

An agent (or you, on a Monday) is about to change `orderTotal`. The question is not "what does this function do", the code says that. It is "what am I not allowed to break, and why".

```text
$ tg context src/cart.ts#orderTotal
- constraint (must): lat.md/constraints#Constraints#Prices in integer cents — lat.md/constraints.md:8 — via constrained by
  Money is stored and computed as integer cents, never floats, so totals never round differently on two machines.
- decision: lat.md/decisions#Decisions#Discounts apply before tax — lat.md/decisions.md:8 — written at src/cart.ts:2 — via implements
  A discount lowers the net price; tax is computed on what the customer pays.
- requirement: openspec:checkout#Order total — openspec/specs/checkout/spec.md:9 — written at src/cart.ts:1 — via implements
- scenario: openspec:checkout#Order total#Discounted order — openspec/specs/checkout/spec.md:12
- test: test/cart.test.ts of openspec:checkout#Order total#Discounted order — written at test/cart.test.ts:4
```

Constraints come first, then decisions with their reasons, requirements, known debt with tickets and deadlines, owners, scenarios and tests. Each item is cited with a file and a line, ranked, and cut to a token budget (1500 by default, `--budget` changes it), so it fits in an agent's context without eating it. Quoted documentation is marked as documentation, not instructions, which matters: a doc section is data the agent should weigh, not a command it should obey.

**Why you want it.** An agent that edits without this reads the file and guesses. With it, the integer-cents rule is on screen before the first keystroke. You can pass a file, `path#symbol`, a section or a requirement. The MCP tool is `tg_context`.

## After the edit: `tg impact`

```text
$ tg impact --since main
src/cart.ts#orderTotal  changed
  implements  lat.md/decisions#Decisions#Discounts apply before tax  (lat.md/decisions.md:8)
  implements  openspec:checkout#Order total  (openspec/specs/checkout/spec.md:9)
    ✓ scenario  Discounted order  test/cart.test.ts:4 "applies the discount before tax"
  constraint  lat.md/constraints#Constraints#Prices in integer cents {"strength":"must"}  via code
lat.md/decisions#Decisions#Discounts are whole percent points  changed section  (lat.md/decisions.md:14)
  no code points at it
Tests to run
  test/cart.test.ts
```

`--since main` compares your working tree, uncommitted and untracked files included, with the merge base of `main` and `HEAD`, the way a pull request does. For every changed declaration it lists the requirements and decisions it implements, their scenarios and tests, and the constraints that bind it. For every changed doc it lists the code that points at it. Notice the last two lines of the middle block: the new decision has no code pointing at it. That is a fact worth seeing before review, not after.

It also reports **lost coverage**: if your diff deletes the only test of a scenario, the scenario becomes unverified, and `impact` says so.

The last block is the one people use daily. `tg impact --since main --tests` prints only the test files, so you can feed them to a runner:

```bash
tg impact --since main --tests | xargs npx vitest run
```

**Why you want it.** "Which tests should I run" and "what did I forget to update" stop being a matter of memory. An agent can answer both without reading the whole repository.

## Over time: `tg drift`

Context and impact look at one change. Drift looks at the *distance* between code and intent.

```text
$ tg drift --since main
src/cart.ts:2  warning stale-intent  src/cart.ts#orderTotal changed in working tree after lat.md/decisions#Decisions#Discounts apply before tax (b500a02); re-read the intent, then record the review
  once re-read: @tg: implements:: [[decisions#Discounts apply before tax]] {reviewed: "fp:1bea37e1d713"}
lat.md/constraints.md:12  warning stale-doc  src/cart.ts#orderTotal changed in working tree after lat.md/constraints#Constraints#Prices in integer cents described it (b500a02)
0 errors, 3 warnings: 2 implements edges, 1 doc link and 0 deadlines checked since b500a02.
```

It reports four things:

- **`stale-intent`**: code changed after the requirement or decision it implements. The decision may still hold, or the code may have outgrown it. A person has to say which.
- **`stale-doc`**: a symbol changed after the section that describes it.
- **Superseded decisions**: code that still implements a decision another one has replaced, naming the one that replaced it.
- **Expired debt**: a `-contradicts:: [[…]] {until: "2026-Q4"}` edge past its date, month or quarter. This one is an **error**, not a warning, because a deadline someone wrote down is a promise.

"After" is decided by `git blame`: the newest commit over the code's lines against the newest commit over the intent's lines. Whitespace-only changes and blank lines do not count, and a link written together with its code is not drift, so new code that is annotated as it is written stays quiet.

### The way out is a review, not a mute

A warning you cannot clear teaches people to ignore warnings. When someone has re-read the code and decided the intent still holds, the finding prints the exact marker to add:

```text
// @tg: implements:: [[decisions#Discounts apply before tax]] {reviewed: "fp:1bea37e1d713"}
```

The `fp:` value is a fingerprint of the declaration's code, with formatting ignored. The warning stays quiet until the code changes again, and then comes back. Reformatting does not wake it. Rewriting the function does.

`--since` limits warnings to edges the diff touches (expired debt is always reported). `--strict` makes warnings fail the run. `--format sarif` writes code scanning results. A shallow clone cannot date every edge, so `tg drift` skips the ones it cannot judge and says how many.

**Why you want it.** This is the command that keeps the graph honest. It is the difference between "we documented this once" and "we notice when it stops being true".

## Writing docs: `tg record` and `tg link`

An agent that has just made a design choice should write it down. An agent should not be the one who *decides*.

```text
$ tg record Decision --title "Discounts are whole percent points" --summary "..." \
    --edge "motivated_by:: [[constraints#Prices in integer cents]]" --proposed-by "[[agents#Claude]]"
+## Discounts are whole percent points
+- motivated_by:: [[constraints#Prices in integer cents]]
+- proposed_by:: [[agents#Claude]]
Dry run: nothing written. Apply with --write --base …
```

`tg record <Type>` adds a typed section, and `tg link <section> <edge> <target>` adds a single edge line:

```text
$ tg link "lat.md/decisions#Decisions#Discounts apply before tax" supersedes "lat.md/decisions#Decisions#Discounts are whole percent points"
+- supersedes:: [[lat.md/decisions#Decisions#Discounts are whole percent points]]
Dry run: nothing written. Apply with --write --base 9cdf034d0f…
```

Three rules make this safe to hand to an agent:

1. **A diff first.** Nothing is written without `--write`, and `--write` needs the `--base` hash from the diff, so a file that changed in between is refused.
2. **Add-only.** These commands only ever add lines. They cannot delete, reword or reorder what a person wrote.
3. **The project is checked with the edit in place.** A mistyped edge name, a wrong direction or an undeclared property fails before anything is written, with a suggestion.

Through MCP (`tg_record`, `tg_link`) there is a fourth: an agent can never write `decided_by`. Start the server with `tg mcp --proposed-by "[[agents#Claude]]"` and every section the agent records carries `proposed_by`. A decision is proposed by an agent and decided by a person, and the graph keeps the two apart.

**Why you want it.** Agents are good at noticing that a choice was made and bad at owning it. This gives them a way to leave a record without leaving a verdict.

## In the pull request: `tg review`

This is where the pieces meet. `tg review` composes impact, drift and trace on one build of the graph:

```text
$ tg review --since main --approvers bob
lat.md/decisions.md:20  error decided-by-unapproved  …Discounts are whole percent points is decided by Alice Moreau (@alice), who has not approved this change (approved by @bob)
src/cart.ts:2  warning stale-intent  src/cart.ts#orderTotal changed … after Discounts apply before tax; re-read the intent, then record the review

Touched
  Requirement Order total  openspec/specs/checkout/spec.md:9  tests: test/cart.test.ts
  Decision Discounts apply before tax  lat.md/decisions.md:8
  Decision Discounts are whole percent points  lat.md/decisions.md:14  (text changed)
Constraints
  Prices in integer cents  lat.md/constraints.md:8  binds src/cart.ts#orderTotal
Doc edges
  + motivated_by  …Discounts are whole percent points → …Prices in integer cents
  + proposed_by   …Discounts are whole percent points → …Claude
  + decided_by    …Discounts are whole percent points → …Alice Moreau
Blocking: 1 error, 3 warnings since b500a02
```

One report: the intent the diff touches, the binding constraints, the coverage it removes, the typed edges it adds and removes (found by parsing both versions of each changed file), drift, expired debt, and the trace gaps of the requirements it touches.

The new rule is the one in the first line. A `decided_by` the diff adds must name a person whose `@handle` is among `--approvers`. Here the decision says Alice decided, and only Bob has approved, so it blocks. Rerun with `--approvers alice` and it reads "Nothing blocks, 3 warnings".

The rule exists because of a gap every agent workflow has: an agent can write "decided by Alice" in a markdown file as easily as anything else. This turns the claim into a check. A named decider has to actually sign off on the change that records their decision. A person is matched by the first `@login` in the leading paragraph of their section.

`--format markdown` writes a pull request comment that starts with a marker, links to files at the head commit, escapes doc text so it never pings anyone, and stays under `--max-bytes` (60,000 by default), cutting the lowest-ranked parts first. It exits 1 on expired debt, an unapproved decision or a requirement left without code, and on warnings with `--strict`.

## Wiring it up: the GitHub Action

You do not have to script that. `Volland/typedgraph/action/check@v1` runs `tg check`, `tg validate`, `tg drift` and `tg review` on every pull request.

```bash
tg init --integrations github-action
```

writes `.github/workflows/typed-graph.yml`:

```yaml
name: Typed Graph
on:
  pull_request:
  pull_request_review:
    types: [submitted]
permissions:
  contents: read
  pull-requests: write
  security-events: write
jobs:
  typed-graph:
    if: github.event_name != 'pull_request_review' || github.event.review.state == 'approved'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: Volland/typedgraph/action/check@v1
```

What it does on each run:

- **One comment**, edited in place on every push and left alone when nothing changed. It finds its own comment by a marker and a bot author, so a person quoting the marker cannot hijack it.
- **Code scanning.** Drift and validate findings go up as SARIF under the categories `tg-drift` and `tg-validate`, so they show on the diff.
- **Approvals rerun it.** The action passes the users whose latest review is an approval to `tg review`, and the workflow reruns when someone approves, so a `decided_by` that was waiting for Alice passes the moment she approves. Comment-only and change-request reviews do not rerun it.
- **It blocks on what blocks locally.** The exit codes of `tg review`, `tg check` and `tg validate`, plus any warning with `strict: true`. The action holds no review logic of its own. A local run and CI cannot disagree, and other CI systems can run the same commands.
- **A shallow checkout is fine.** `tg drift` needs history to date edges, so the action fetches it itself. `fetch: merge-base` fetches less.

Two details matter for a public repository. Pull requests from forks get the report in the job summary, because their token cannot comment. And the workflow uses `pull_request`, never `pull_request_target`: the pull request's code never runs with a token that can write. Inputs reach the scripts only through environment variables, and the scripts are plain Node with no dependencies.

## What it will not do

Being honest about limits is part of why you can trust a check like this.

- Drift is a **signal, not a proof**. It knows that code moved after its intent, not that the intent is wrong. That is why the answer is a recorded review rather than an automatic fix.
- It relies on **git history**. Squash-merging, history rewrites and shallow clones all change what it can see. It tells you what it skipped.
- Approval matching is by **`@handle`** in a person's section. A project that does not write handles gets no approver check.
- It does not replace code review. It tells reviewers what to look at, and refuses to let a decision be recorded in someone's name without them.

## Try it

```bash
npx @typedgraph/cli init            # or: tg init --integrations github-action
tg context src/auth.ts#login        # before you edit
tg impact --since main              # after you edit
tg drift --since main               # on a schedule, or in CI
tg review --since main --format markdown
```

Every command takes `--json` and has an MCP tool: `tg_context`, `tg_impact`, `tg_drift`, `tg_review`, `tg_record` and `tg_link`. The reference is in the [CLI docs](docs/changes.html#changes), the agent view is on the [Agents page](agents.html#change-loop), and the action's inputs are in [its README](https://github.com/Volland/typedgraph/tree/main/action/check).
