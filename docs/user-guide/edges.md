---
description: "Edge lines, signs, properties, note types and embeds."
---
# Edges and nodes

*Write a typed link as one line in a note, give notes a type, and show an edge's properties where you need them.*

## Edges {#edges}

An edge is one line in a note; the note is the source.

```markdown title="People/Alice.md"
knows:: [[Bob]]
knows:: [[Carol]] {since: 2018, label: "met at conf"}
-distrusts:: [[Eve]]
+trusts:: [[Bob]]
- works_at:: [[Acme]], [[Initech]] {role: engineer}
```

| Part | Meaning |
| --- | --- |
| `type::` | Edge type. Graph Link Types lines work unchanged. |
| `-` / `+` prefix | Sign: −1 or +1 (default +1). `weight` is an ordinary property. |
| `{…}` | Properties: numbers, booleans, quoted or bare strings, lists. |
| `{id: "…"}` | Pins the edge id; otherwise it is `source#type#target#n`. |
| heading | The nearest heading above is recorded with the edge. |

Lines in code blocks and frontmatter are ignored. Malformed property blocks keep the edge and appear in *Show diagnostics*. Links to missing notes become faded *stub* nodes.

## Typed nodes {#nodes}

Every note is a node. Frontmatter `type` becomes its labels; a list gives several:

```markdown title="People/Alice.md"
---
type: [Person, Employee]
age: 40
---
```

Frontmatter fields, `title` and `path` are node properties.

## Edge property embeds {#embeds}

```markdown title="People/Bob.md"
We met in {{edge: Alice -knows-> Bob . since}}.
{{edge: met-2020 . since}}
{{edge: met-2020}}
```

Find an edge by endpoints and type or by pinned id; `. property` shows one value, otherwise a small table. Put a sign before the type to require it: `--distrusts->` (negative), `-+knows->` (positive). Embeds referencing unpinned edges get a diagnostic suggesting an id.
