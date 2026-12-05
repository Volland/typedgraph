---
tgs: "0.8"
schema:
  description: A choice that was made, with its reason.
  aliases: [ADR, Choice, Record, Decision]
  properties:
    status: {values: [proposed, accepted], required: true}
  edges: {supersedes: ADR}
---
## Context
