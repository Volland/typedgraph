---
type: Scenario
lat:
  require-code-mention: true
---
# Example Vault Tests

Test specifications that keep the demo vault in `example/` honest: every query, embed and deliberate mistake behaves as its manual says. See [[publishing#Example vault]].

## Every guide query runs

Each `graph-query` block outside the diagnostics playground parses without header errors, uses the built-in engine, returns at least one row and gets a render plan.

## Playground queries fail clearly

The two broken queries in the diagnostics playground both raise errors, and the write query is rejected as read-only.

## Embeds resolve

Every `{{edge: ...}}` embed outside code resolves to a value or table, except the one embed the playground deliberately points at a missing edge.

## Ladybug examples run

Every example in the vault whose header is `backend: ladybug` runs on a real sidecar mirror of the vault without error and returns rows, so pass-through examples keep matching the mirror layout.

## Deliberate diagnostics only

Schema validation flags only Dave (missing role) and Mallory (disallowed edge), syntax diagnostics come only from the playground, and the stubs are exactly Eve, Globex and Property Graphs 101.

## Abstract base type reaches its subtypes

A query on the abstract `Work` finds both papers and all three projects, and no picker offers it. A query on the concrete `Person` finds a note written only as `Engineer`.

Papers and projects inherit `status` and `about` from `Work`. The `Engineer is Person` example checks that the note gets Person's required `role` and no diagnostic.
