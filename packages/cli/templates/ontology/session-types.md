---
tgs: "0.6"
schemas:
  Session:
    description: "One agent session (Claude Code or Codex), made by tg from the local cache in .tg/sessions/; never write a note of this type. Its anchor is session:<agent>/<id>."
    visualization: {color: "#64748b", shape: barrel}
  Episode:
    description: "The work from one prompt to the next inside a session, made by tg from the local cache; never write a note of this type. Its anchor is session:<agent>/<id>#e<n>."
    visualization: {color: "#94a3b8", shape: round-tag}
edgeTypes:
  evidenced_by:
    description: "The conversation this intent came from, quoted. Written only inside a <!-- tg:evidence --> block; the transcript is evidence, the section stays the source of truth."
    from: [Decision, Constraint, Requirement, Concept, Change]
    to: [Session, Episode]
    properties:
      quote: {kind: text, required: true, description: "The words of the cited turn, at most 200 characters, as they read after redaction."}
      at: {kind: date, description: When the turn was said.}
      turn: {kind: number, description: "The turn inside the episode, when the anchor names one."}
      agent: {kind: text, description: "The agent of the session: claude or codex."}
  touched:
    description: An episode edited this file.
    from: Episode
    to: CodeFile
  episode_of:
    description: An episode belongs to its session. Named apart from the spec ontology's part_of, which groups requirements.
    from: Episode
    to: Session
---
# Session types

Agent sessions as evidence: the types tg builds from the local session cache, and the `evidenced_by` edge that cites them from decisions, constraints and requirements. Save this note with `tg sessions enable --ontology`.

Sessions and episodes exist only on the machine that recorded them. A teammate without the transcript still reads each edge's `quote` and `at`, and `tg check` reports the anchor as info, never as an error.
