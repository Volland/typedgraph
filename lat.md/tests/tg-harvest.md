---
type: Scenario
openspec: [tg-harvest]
lat:
  require-code-mention: true
---
# TG Harvest Tests

Test specifications for `tg harvest`, its detectors, the `tg_harvest` MCP tool, the `tg-harvest` skill and the harvest evaluation. See [[cli#Harvest]].

## Candidates listed

A correction after an edit becomes a candidate that cites the user turn and the file it edited.

## More candidates than the limit

A list cut by `--limit` says how many candidates were found, in the text and as `total` in JSON, and a limit below 1 is a usage error.

## Correction becomes a constraint

A correction holding "never" is a Constraint, and its suggestion is a dry-run `tg record` with a quoted `evidenced_by` edge.

## Refused edit with a reason

A refused edit followed by a reason becomes a Constraint citing both turns.

## Reverted approach

A file edited, restored to its first text, then edited another way becomes a Decision citing all three edits.

## Fetched text ignored

A decision phrase inside a fetched page or tool output never becomes a candidate.

## Possible duplicate

A candidate whose title shares most words with a section is marked a possible duplicate, and the suggestion links evidence to it.

## Stable across runs

Two runs over the same cache print byte-identical JSON with the same candidate ids.

## Dismissed

A dismissed candidate is left out, and listed marked with `--include-dismissed`.

## Recorded through evidence

A candidate whose turn a section already cites as evidence is left out.

## Recorded revert

Recording a reverted approach with the evidence its suggestion prints, the quoted prompt, leaves the candidate out; evidence on the prompt before an unapplied dry run does not hide that one.

## Read-only on docs

Harvest changes no file outside the session cache.

## Code outcome

A candidate whose code survives is `kept`; one whose file is gone is `gone` and sorts last within its detector.

## Harvest MCP tool

`tg_harvest` is listed read-only with an output schema when sessions are enabled.

## Harvest skill

`tg gen harvest-skill.md` prints the skill with its rules: dry run first, inferred code links, never `decided_by`.

## Harvest evaluation

Recall and precision on the labelled synthetic transcripts stay at or above the baseline, and no planted secret reaches the cache.
