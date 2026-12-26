---
type: Listing
language: python
source: code/ch02/consumer.py
region: seen-table
run: python -m pytest code/ch02
status: passing
checked: 2026-12-07
---
The consumer stores each message id in the same transaction as its work.

## Links

- appears_in:: [[ch02-delivered-twice]]
- illustrates:: [[Idempotent consumer]]
- illustrates:: [[Ticket shop]]
