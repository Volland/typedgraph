---
edgeTypes:
  works_at:
    uri: schema:worksFor
    from: Person
    to: Company
    properties:
      role: {kind: text, required: true}
      since: number
    visualization: {color: "#0ea5e9"}
  mentors:
    from: Person
    to: Person
    properties: {since: number}
  about:
    from: Work
    to: Topic
---
Edge types shared by the whole vault: who works where, who mentors whom, and what a piece of [[Work]] is about.

`about` starts at `Work`, an abstract type, so it accepts papers and projects alike: both are kinds of Work.

This note declares no type of its own. A schema note can hold a single type under `schema:`, several types under `schemas:`, edge types under `edgeTypes:`, or any mix, so one note can describe a whole part of the model.
