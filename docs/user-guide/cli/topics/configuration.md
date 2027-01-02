---
description: "Set the folders, sync, sessions and roles of a project in .tg/config.json."
---
# Configuration

*Settings that hold for everyone who works on the project.*

```tg-help
tg help config-file
```

```json title=".tg/config.json"
{
  "schemaFolder": "Ontology",
  "notes": ["manuscript", "!manuscript/drafts"],
  "sync": { "inverseEdges": { "placement": "end" } },
  "roles": {
    "reviewer": { "purpose": "Review designs", "select": ["MATCH (d:Decision) RETURN d"] }
  }
}
```

[Roles](../../roles.md) explains the `roles` key. In a terminal, `tg help config-file` prints this page.
