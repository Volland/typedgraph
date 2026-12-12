---
tgs: "0.7"
schema:
  is: Work
  properties:
    year: {kind: number, required: true}
    venue: text
    short: text
  edges: [cites, extends]
  visualization:
    color: "#3e63dd"
    shape: rectangle
    icon: file-text
    label: short
    edges:
      cites: {line: dashed}
---
## Abstract

One paragraph summary.
