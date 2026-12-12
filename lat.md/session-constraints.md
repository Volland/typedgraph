---
type: Constraint
source: "Claude Code and Codex transcript formats and retention, as observed in December 2026; lat.md CLI link validation"
openspec: [tg-sessions]
---
# Session Constraints

Rules from outside this project that shape how agent transcripts are read, kept and cited. Nobody here chose them. See [[cli#Sessions]].

Each rule constrains the decision it shaped; the `note` names the requirement it binds in the `tg-sessions` spec, since lat.md's validator rejects `openspec:` links in docs.

## Vendor transcript formats

Claude Code and Codex write undocumented JSONL that changes between releases without notice, with record types added and renamed.

- constrains:: [[cli#Sessions]] {strength: must, note: "requirement Tolerant readers in the tg-sessions spec"}

## Claude Code deletes transcripts after 30 days

Claude Code removes transcripts older than `cleanupPeriodDays`, 30 by default, so a session must be cached before then or its evidence can never be checked again.

- constrains:: [[cli#Sessions#Capture at SessionEnd]] {strength: must, note: "requirement Session capture hook in the tg-sessions spec"}

## lat check rejects scheme links in prose

lat.md's validator reports any `[[session:...]]` link in prose as broken, and projects run it next to `tg check`.

- constrains:: [[cli#Sessions#Evidence in an HTML-comment block]] {strength: must, note: "requirement Evidence block in the tg-sessions spec"}

## Transcripts hold secrets and personal data

Transcripts hold tokens, keys, file contents and personal details that people typed or that tools printed.

- constrains:: [[cli#Sessions#Opt-in per project, local per machine]] {strength: must, note: "requirements Redaction before caching and Never leaves the machine in the tg-sessions spec"}
