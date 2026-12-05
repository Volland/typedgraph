---
tgs: "0.8"
schemas:
  Constraint:
    description: A rule nobody here chose.
  Record:
    description: A declared type; it wins over the alias Record of Decision, although Decision sorts first.
  Option:
    aliases: [Choice, Pick]
  Proposal:
    description: A decision not yet taken; `is` names Decision by its alias.
    is: ADR
edgeTypes:
  constrains: {from: Constraint, to: ADR}
---
