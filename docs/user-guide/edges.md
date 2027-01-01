---
description: "Edge lines, signs, properties, note types and embeds."
icon: spline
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
| `type::` | Edge type. Graph Link Types lines work unchanged. <p>**Examples:**</p><ul><li>`knows:: [[Bob]]`</li><li>`- works_at:: [[Acme]], [[Initech]]`</li></ul> |
| `-` / `+` prefix | Sign: −1 or +1 (default +1). Each edge has it as the built-in property `sign`, so `WHERE r.sign = -1` finds negative edges; the type stays `distrusts`. `weight` is an ordinary property. <p>**Examples:**</p><ul><li>`-distrusts:: [[Eve]]`</li><li>`+trusts:: [[Bob]]`</li></ul><p>**Important:**</p><p>A `-` right before the type is the sign. A `-` followed by a space only starts a list item:</p><ul><li>`-distrusts:: [[Eve]]` is a negative `distrusts` edge</li><li>`- works_at:: [[Acme]]` is a positive `works_at` edge in a list</li><li>`- -distrusts:: [[Eve]]` is a negative edge in a list</li></ul> |
| `{…}` | Properties: numbers, booleans, quoted or bare strings, lists. <p>**Examples:**</p><ul><li>`knows:: [[Carol]] {since: 2018, close: true}`</li><li>`works_at:: [[Acme]] {role: engineer, skills: [python, sql]}`</li><li>`knows:: [[Dan]] {label: "met at conf"}`</li></ul> |
| `{id: "…"}` | Pins the edge id; otherwise it is `source#type#target#n`. <p>**Examples:**</p><ul><li>`knows:: [[Bob]] {id: "met-2020", since: 2020}`</li></ul> |
| heading | The nearest heading above is recorded with the edge. <p>**Examples:**</p><ul><li>`knows:: [[Bob]]` below `## Friends` is recorded with *Friends*</li></ul> |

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
