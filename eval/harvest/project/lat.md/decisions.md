---
type: Decision
---
# Decisions

The fixture project's decisions, which harvest candidates are compared against.

## Cache tokens in memory

Access tokens are cached in an in-memory Map, not Redis, so a restart clears them.
