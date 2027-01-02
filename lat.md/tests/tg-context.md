---
type: Scenario
openspec: [tg-context]
lat:
  require-code-mention: true
---
# TG Context Tests

Test specifications for `tg context`, the `tg_context` MCP tool, the Claude Code edit hook and the context evaluation, in `packages/cli/test/context.test.ts` and `context-eval.test.ts`. See [[cli#Change context]].

## Context command

A method implementing only a requirement starts with it, a section is found with or without `.md` in its path, an unknown target exits 2, and a file nothing binds prints that no intent binds it.

## Target paths

A bound file or folder gives the same items as `./` path, with `..`, with a trailing slash, as an absolute path, as `.` and from a subfolder; a file outside the project is an unknown target.

A path both folders have means the root's unless it starts with `./`, and a section id keeps its meaning in a subfolder holding a folder of that name.

## Intent walk

A decision is followed to the constraint that motivated it, the decider is named when the team ontology is declared, and nothing about owners appears without it.

## Superseded decisions

Code still on a superseded decision gets it marked with its successor, which ranks before it.

## Ranking and budget

A small budget keeps the head of the full ranking and counts the rest with a `tg section` hint; a `must` constraint comes before a `should` one.

## Provenance

A `-contradicts` annotation is cited with its ticket, deadline, target file and the annotation's own file and line.

## Trust labels

With the team ontology an agent's proposal is `proposed` and a member's decision `decided`; without it there are no labels.

## Quoted as data

A paragraph holding four backticks and an instruction is fenced with five, a control character is dropped, and the output opens with the not-instructions line.

## Deterministic output

Two runs over a folder target give the same bytes.

## Context MCP tool

`tg_context` is listed read-only with an output schema, and its structured content ranks the `must` constraint first.

## Edit hook

The first edit of a bound file gets its context; a second edit in the same session does not until the docs change.

Unbound files, other tools, broken input and files outside the project get nothing, no permission decision is ever returned, `tg init` installs the hook, and a 300-file project answers within 500 ms.

## Cache kept out of git

After the edit hook and `tg context` with sessions wrote their caches, `git status` shows nothing of `.tg/cache/`, whatever the project's ignore files list.

## Context evaluation

Recall of the labelled targets in `eval/context/targets.json` within the default budget stays at the recorded baseline, and a labelled item outside the budget lowers it.

## Episodes in context

With sessions enabled, cached episodes that edited the target come last, newest first, with their quoted prompts; `--episodes 0` and disabled sessions leave the output as before.
