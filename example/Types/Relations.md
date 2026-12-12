---
edgeTypes:
  works_at:
    uri: schema:worksFor
    from: Person
    to: Company
    inverseEdge: {name: has_employee, uri: "schema:employee"}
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
  extends:
    from: Paper
    to: Paper
    properties:
      adds: {kind: link, many: true}
      section: number
---
Edge types shared by the whole vault: who works where, who mentors whom, what a piece of [[Work]] is about, and which paper builds on which.

`about` starts at `Work`, an abstract type, so it accepts papers and projects alike: both are kinds of Work.

`works_at` names its reverse direction with `inverseEdge: has_employee`, so [[Acme]] can write `has_employee:: [[Alice]]` for the same edge that [[Alice]] writes as `works_at:: [[Acme]]`. Both notes show the relation from their own side, and the graph holds one edge. The inverse has its own `uri`, so *Export schemas as SHACL* names it `schema:employee`, the schema.org property for the same relation read from the company's side.

This note declares no type of its own. A schema note can hold a single type under `schema:`, several types under `schemas:`, edge types under `edgeTypes:`, or any mix, so one note can describe a whole part of the model.
