---
tgs: "0.7"
schema:
  abstract: true
  properties:
    status: {kind: text, default: active}
  edges: [about]
---
Something the lab produces: a [[Project]] or a [[Paper]]. Both say `is: Work`, so they inherit the `status` property and the `about` edge from here, and the `about` edge type in [[Relations]] runs from any Work to a Topic.

Work is **abstract**: no note has `type: Work`, and *New typed note* does not offer it. It exists so that one query, edge type or rule can name papers and projects together, as `MATCH (w:Work)` does.
