# Do roles make a review better?

Protocol, written before the first run. No review has been run yet. The results go into a section at the end.

A role leaves part of the docs out of what a reviewer reads. Two claims are tested apart:

- **Hiding:** a reviewer who does not see the decisions already made finds more flaws in a draft.
- **Selecting:** a reviewer who sees only the constraints and requirements that matter finds as many flaws from far less text.

36 reviews are a small sample. The result is a signal, not proof, and the rules below ask for a clear difference.

## Repeat it

```bash
npm run build:cli
node eval/roles/experiment.mjs prompts <work-dir>   # 12 prompts, their sizes and hashes
node eval/roles/experiment.mjs run <work-dir>       # 36 reviews with the claude CLI; costs tokens
node eval/roles/experiment.mjs blind <work-dir>     # the reviews as R01 to R36, and key.json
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
| `silent` | Everything but the type Decision; links to it read "another section" |
| `marker` | Everything but the type Decision; links to it are markers |
| `selected` | Constraints, what they constrain, and the requirements the draft modifies or links to; other links are markers |

Estimated tokens of the role's text, without the draft:

| Draft | `full` | `silent` | `marker` | `selected` | The draft itself |
| --- | --- | --- | --- | --- | --- |
| `add-tg-context` | 27,918 | 12,149 | 12,166 | 2,201 | 5,285 |
| `add-session-harvest` | 47,621 | 16,599 | 16,621 | 1,349 | 24,513 |
| `add-owl-export` | 40,374 | 18,367 | 18,384 | 1,737 | 6,894 |

### Known limit: silent and marker are almost the same text

Seen while building the prompts, before any run. The two arms differ in one line for `add-tg-context` and `add-owl-export` and in two for `add-session-harvest`, because few requirements and concepts in these copies link to a decision. A difference between them would be chance. Taken together they are a sound test of hiding, but they cannot show which one `outside` should default to.

## Runs

Three reviews for each draft and arm, each by a fresh `claude-opus-5-6` with the instructions in the script as its system prompt. It has no tools, settings, skills or MCP servers and starts in an empty folder, so the prompt is all it knows of the project. The runs go round by round through all drafts and arms. A failed run is repeated; a finished one never is.

Every raw output is kept with the token counts the CLI reports.

## Scoring

One scorer, a person or a fresh agent, scores all 36 blinded reviews. They get the table of flaws and the drafts, not `key.json` or the arms. Markers in the reviews are replaced with "a section".

For each review the scorer notes:

- **Flaws found:** which of the draft's three planted flaws it reports, by the last column of the table. Naming the passage without the problem does not count.
- **False findings:** findings that are wrong, or that would not change the draft. A real problem that nobody planted is counted apart and is not a false finding.

After scoring, `key.json` gives each review its arm. Tokens and the number of markers the review cites come from the raw outputs.

## Decision rule

Fixed before the first run. Each arm can find 27 flaws: 3 drafts, 3 flaws, 3 runs.

- **Hiding ships** when `silent` or `marker` finds at least 4 more flaws than `full`, with no more false findings. The better one becomes the default of `outside`: more flaws found, then fewer false findings, then `marker`, the default today.
- **Selecting ships** when `selected` finds at most 2 fewer flaws than `full`, with no more false findings, from at most half the tokens. Tokens are those of the role's text over the three drafts, without the draft, which is the same in every arm.
- **Neither:** `add-role-mcp` stops.

## Results

None yet.
