---
description: "Add sections and edges, draw dashboards and keep inverse edges in step."
---
# Edit

*Change notes from the command line, with a preview first.*

## tg record

```tg-help
tg record
```

[Agent writes](../writes.md) says where the section goes and what is checked before anything is written. Also the MCP tool `tg_record`.

## tg link

```tg-help
tg link
```

See [Agent writes](../writes.md). Also the MCP tool `tg_link`.

## tg unlink

```tg-help
tg unlink
```

See [Agent writes](../writes.md).

## tg dashboard

```tg-help
tg dashboard
```

See [Dashboards](../writes.md#dashboards) for an example and what a refresh keeps.

## tg sync

```tg-help
tg sync
```

With `worksAt: {inverseEdge: hasEmployee}` in a schema note and `- worksAt:: [[Acme]]` in `Ada.md`, `tg sync --write` adds `- hasEmployee:: [[Ada]]` under `## Relations` in `Acme.md`. [`tg validate`](check.md#tg-validate) reports the same gaps as `missing-inverse`.
