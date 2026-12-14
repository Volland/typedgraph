---
tgs: "0.8"
schemas:
  Legal Entity:
    properties:
      date of birth: {kind: date, required: true}
      "a`b": {values: [x, y]}
    edges:
      works-at: Org.Unit
      works for: Org.Unit
  Org.Unit:
    properties:
      name: text
  " Person": {}
edgeTypes:
  works-at:
    from: Legal Entity
    to: Org.Unit
  works for:
    from: Legal Entity
    to: Org.Unit
---
