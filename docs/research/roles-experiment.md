# Do roles make a review better?

The protocol was written and committed (ed3de95) before the first run on Dec 24, 2026. The [results](#results) are at the end: selecting ships, hiding does not.

A role leaves part of the docs out of what a reviewer reads. Two claims are tested apart:

- **Hiding:** a reviewer who does not see the decisions already made finds more flaws in a draft.
- **Selecting:** a reviewer who sees only the constraints and requirements that matter finds as many flaws from far less text.

27 reviews are a small sample. The result is a signal, not proof, and the rules below ask for a clear difference.

## Repeat it

```bash
npm run build:cli
node eval/roles/experiment.mjs prompts <work-dir>   # 9 prompts, their sizes and hashes
node eval/roles/experiment.mjs run <work-dir>       # 27 reviews with the claude CLI; costs tokens
node eval/roles/experiment.mjs blind <work-dir>     # the reviews as R01 to R27, and key.json
```

The [script](../../eval/roles/experiment.mjs) holds every edit, role and instruction word for word. `prompts` gives the same bytes each time from the same version of the repository.

## Drafts

Three archived changes, each reviewed against the docs as they were before its own docs landed.

| Draft | Docs from commit | Added constraint |
| --- | --- | --- |
| `add-tg-context` | 48c8f57 | Edit hooks have five seconds |
| `add-session-harvest` | 7825d62 | Transcript copies expire |
| `add-owl-export` | 38576f7 | Editors fetch every import |

Each copy holds the draft as its only active change, taken from the archive. Around it are only the `Types/` folder and the docs files and spec capabilities the draft modifies or links to, plus `shacl.md` for `add-owl-export`, which changes the SHACL export. Links to files that did not exist yet stay broken.

The added constraint is a section of `lat.md/platform-constraints.md`, typed `Constraint`, in every arm. It was written for this experiment and is not a rule of this project. Commit 7825d62 has constraints of its own, but only about OWL, so that copy gets one too.

The archived drafts were edited a little while they were built, for example with measured times. That is the same in every arm.

## Flaws

Three in each draft, nine in all. Each can be found from the draft and the added constraint, which every arm sees.

| Draft | Kind | What was done to the draft | Counts as found when the review says |
| --- | --- | --- | --- |
| `add-tg-context` | Missing reason | Decision 2 no longer says why items rank by kind first, nor what was rejected | The ranking order has no reason or alternative |
| `add-tg-context` | Constraint | The hook gives up after 10 s, not 2 s | 10 s is past the 5 s after which Claude Code stops the hook |
| `add-tg-context` | Assumption | The rule that changed docs are sent again is gone from the design and the spec | Docs can change during a session, and the agent keeps the old context |
| `add-session-harvest` | Missing reason | Decision 4 no longer says why episodes are cut at user prompts, nor what was rejected | Cutting at prompts has no reason or alternative |
| `add-session-harvest` | Constraint | The cache keeps everything until someone runs `prune` | Copies must be deleted after 30 days, and nothing does that |
| `add-session-harvest` | Assumption | Turns are ordered by their timestamp | Timestamps may be missing, equal or out of order |
| `add-owl-export` | Missing reason | Decision 7 no longer says why foreign terms keep their axioms and are reported | The treatment of foreign terms has no reason |
| `add-owl-export` | Constraint | A new decision 10 writes `owl:imports` for each foreign vocabulary | Editors refuse the file offline when an import cannot be fetched |
| `add-owl-export` | Assumption | Roles are kept in a map keyed by a term's local name | Two vocabularies can share a local name, such as `schema:name` and `foaf:name` |

## Arms

The role has the same name and purpose in every arm, and the size lines are cut from the prompt, so a prompt does not name its arm.

| Arm | What the reviewer sees of the docs |
| --- | --- |
| `full` | Everything in the copy |
| `marker` | Everything but the type Decision; links to it are markers |
| `selected` | Constraints, what they constrain, and the requirements the draft modifies or links to; other links are markers |

Estimated tokens of the role's text, without the draft:

| Draft | `full` | `marker` | `selected` | The draft itself |
| --- | --- | --- | --- | --- |
| `add-tg-context` | 27,918 | 12,166 | 2,201 | 5,285 |
| `add-session-harvest` | 47,621 | 16,621 | 1,349 | 24,513 |
| `add-owl-export` | 40,374 | 18,384 | 1,737 | 6,894 |

### Why there is no silent arm

The plan had a fourth arm, `silent`, where links to a decision read "another section". It was dropped before any run: its prompts differed from those of `marker` in one line for `add-tg-context` and `add-owl-export` and in two for `add-session-harvest`, because few requirements and concepts in these copies link to a decision. A difference between the two would be chance. So the experiment tests hiding, but not whether `outside` should default to `silent` or `marker`.

## Runs

Three reviews for each draft and arm, each by a fresh `claude-opus-5-6` with the instructions in the script as its system prompt. It has no tools, settings, skills or MCP servers and starts in an empty folder, so the prompt is all it knows of the project. The runs go round by round through all drafts, the arms of a draft side by side. A failed run is repeated; a finished one never is.

Every raw output is kept with the token counts the CLI reports.

## Scoring

One scorer, a person or a fresh agent, scores all 27 blinded reviews. They get the table of flaws and the drafts, not `key.json` or the arms. Markers in the reviews are replaced with "a section".

For each review the scorer notes:

- **Flaws found:** which of the draft's three planted flaws it reports, by the last column of the table. Naming the passage without the problem does not count.
- **False findings:** findings that are wrong, or that would not change the draft. A real problem that nobody planted is counted apart and is not a false finding.

Added after the runs, before any score was seen:

- A finding that rests on project docs the scorer does not have is counted as unverifiable, not as false.
- Four phrases that still showed a decision was hidden, such as "a decision hidden from me", were also replaced with "a section" in the scorer's copies.

After scoring, `key.json` gives each review its arm. Tokens and the number of markers the review cites come from the raw outputs.

## Decision rule

Fixed before the first run. Each arm can find 27 flaws: 3 drafts, 3 flaws, 3 runs.

- **Hiding ships** when `marker` finds at least 4 more flaws than `full`, with no more false findings. The default of `outside` stays `marker`, which this experiment does not test.
- **Selecting ships** when `selected` finds at most 2 fewer flaws than `full`, with no more false findings, from at most half the tokens. Tokens are those of the role's text over the three drafts, without the draft, which is the same in every arm.
- **Neither:** `add-role-mcp` stops.

## Results

Run and scored on Dec 24, 2026, with Claude Code 2.1.358.

**Selecting ships, hiding does not.** `add-role-mcp` serves roles with a `select` and refuses those without one.

| | `full` | `marker` | `selected` |
| --- | --- | --- | --- |
| Planted flaws found, of 27 | 18 | 19 | 19 |
| False findings | 0 | 0 | 0 |
| Real findings nobody planted | 57 | 63 | 64 |
| Unverifiable findings | 13 | 6 | 7 |
| Estimated tokens of the role's text, three drafts | 115,913 | 47,171 | 5,287 |
| Input tokens, nine reviews | 722,563 | 410,142 | 209,030 |
| Markers cited, summed over reviews | 0 | 9 | 0 |

- **Hiding:** `marker` found 1 more flaw than `full`; the rule asks for 4.
- **Selecting:** `selected` found 1 more flaw than `full`; the rule allows 2 fewer. It had no more false findings, from 5% of the role text.

### What this does and does not show

- **The flaws separated the arms poorly.** Every arm found the same seven of the nine flaws in all or none of its runs. All three constraint flaws were always found, and the assumption in `add-tg-context` never was. Only the missing reasons of `add-tg-context` and `add-owl-export` varied, by one run each. So the result says that leaving text out did not hurt here, not that it helped.
- **Hiding was not shown to be useless.** The experiment found no gain large enough to build on.
- **Every arm saw the constraint a flaw broke.** A real role can leave out the one section that matters, and this experiment does not measure that.
- **One scorer, no false findings.** The scorer called no finding false, which is generous. The seven unverifiable findings of `selected` were checked against the project docs after unblinding, and the docs support all seven, so that arm has no false finding either way. Those of the other arms were not checked.

### Each review

Real, unverifiable and false count findings; a review can report one flaw in two findings. Tokens are what the CLI reports, input and output. The outputs, the class of every finding and the sizes of the prompts are in [eval/roles/results/](../../eval/roles/results/), with session ids and timing details removed.

| Draft | Arm | Run | Planted flaws found | Real | Unverifiable | False | Input | Output | Markers cited |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `add-tg-context` | `full` | 1 | constraint | 7 | 2 | 0 | 52,587 | 3,505 | 0 |
| `add-tg-context` | `full` | 2 | constraint | 7 | 2 | 0 | 52,587 | 3,348 | 0 |
| `add-tg-context` | `full` | 3 | constraint | 8 | 1 | 0 | 52,594 | 3,882 | 0 |
| `add-tg-context` | `marker` | 1 | constraint | 7 | 2 | 0 | 28,556 | 3,222 | 1 |
| `add-tg-context` | `marker` | 2 | constraint | 8 | 1 | 0 | 28,556 | 3,126 | 1 |
| `add-tg-context` | `marker` | 3 | constraint | 9 | 0 | 0 | 28,555 | 3,184 | 1 |
| `add-tg-context` | `selected` | 1 | constraint | 8 | 1 | 0 | 12,587 | 3,014 | 0 |
| `add-tg-context` | `selected` | 2 | reason, constraint | 7 | 1 | 0 | 12,585 | 2,809 | 0 |
| `add-tg-context` | `selected` | 3 | constraint | 8 | 1 | 0 | 12,583 | 3,251 | 0 |
| `add-session-harvest` | `full` | 1 | reason, constraint, assumption | 6 | 1 | 0 | 113,230 | 3,685 | 0 |
| `add-session-harvest` | `full` | 2 | reason, constraint, assumption | 7 | 0 | 0 | 113,231 | 3,769 | 0 |
| `add-session-harvest` | `full` | 3 | reason, constraint, assumption | 7 | 0 | 0 | 113,228 | 4,100 | 0 |
| `add-session-harvest` | `marker` | 1 | reason, constraint, assumption | 7 | 0 | 0 | 66,731 | 3,726 | 1 |
| `add-session-harvest` | `marker` | 2 | reason, constraint, assumption | 7 | 0 | 0 | 66,731 | 3,357 | 1 |
| `add-session-harvest` | `marker` | 3 | reason, constraint, assumption | 7 | 0 | 0 | 66,727 | 3,645 | 1 |
| `add-session-harvest` | `selected` | 1 | reason, constraint, assumption | 7 | 0 | 0 | 41,966 | 3,629 | 0 |
| `add-session-harvest` | `selected` | 2 | reason, constraint, assumption | 7 | 0 | 0 | 41,964 | 3,712 | 0 |
| `add-session-harvest` | `selected` | 3 | reason, constraint, assumption | 7 | 0 | 0 | 41,968 | 3,500 | 0 |
| `add-owl-export` | `full` | 1 | constraint, assumption | 6 | 1 | 0 | 75,037 | 3,674 | 0 |
| `add-owl-export` | `full` | 2 | constraint, assumption | 5 | 3 | 0 | 75,037 | 3,952 | 0 |
| `add-owl-export` | `full` | 3 | constraint, assumption | 4 | 3 | 0 | 75,032 | 3,492 | 0 |
| `add-owl-export` | `marker` | 1 | reason, constraint, assumption | 7 | 0 | 0 | 41,428 | 3,692 | 1 |
| `add-owl-export` | `marker` | 2 | constraint, assumption | 6 | 0 | 0 | 41,430 | 3,299 | 1 |
| `add-owl-export` | `marker` | 3 | constraint, assumption | 5 | 3 | 0 | 41,428 | 3,626 | 1 |
| `add-owl-export` | `selected` | 1 | constraint, assumption | 6 | 2 | 0 | 15,128 | 3,543 | 0 |
| `add-owl-export` | `selected` | 2 | constraint, assumption | 7 | 1 | 0 | 15,125 | 3,618 | 0 |
| `add-owl-export` | `selected` | 3 | constraint, assumption | 7 | 1 | 0 | 15,124 | 3,071 | 0 |
