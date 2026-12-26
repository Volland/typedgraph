# Technical book

For writing a technical book in Markdown, with the thinking behind it and the feedback on it in the same graph. It builds on [`manuscript`](../manuscript/README.md) (chapters, ideas, sources, reviews) and [`zettelkasten`](../zettelkasten/README.md) (the notes you think in); the download includes both.

| Layer | Types |
|---|---|
| The book | `BookManuscript`, `BookChapter`, `Audience`, `Claim`, `Example`, `Listing`, `Figure`, `Exercise`, and `borrows_from` for material with a permission |
| The thinking | `BookSeed`, a second label on a permanent, literature or structure note |
| The feedback | `BookReview`, `AgentReviewer`, `Lesson`, next to the manuscript ontology's `Reviewer` |

## How it fits together

- **Chapters are still chapters.** `BookChapter` is a `Chapter` and `BookManuscript` is a `Manuscript`, so queries written for the manuscript ontology find them. They add a `stage`, the result of the last `gate` and the `overrides`: the reasons someone gave for passing a gate that failed. Progress is written in `stage` only; leave the inherited `status` empty.
- **Say the promise.** `promise` is one sentence on what the reader can do afterwards. The body of the chapter stays free for its real opening. To plan a chapter before writing it, use the manuscript ontology's `Outline` with `plans:: [[ch03]]` and its `status`.
- **Say who wrote it.** `origin` on a chapter or figure is `author`, `ai-assisted` or `ai-generated`. Text that AI wrote stays `ai-generated` after editing, which is how Amazon KDP counts it.
- **One paper, two labels.** A paper you took reading notes from and cite in the book is one note: `type: [Source, PaperSource]`.
- **Evidence can be code.** A claim is `supported_by` a source, a research note, or the listing or example that shows it.
- **Code ages, exercises need answers.** A listing says what it was `tested_with`, and an exercise names the file with its `solution`.
- **One thing, one name.** `avoid` on an idea lists the words the book does not use for it, which gives a copy editor a term list.
- **Borrowed material has a permission.** `borrows_from:: [[helland2012]] {what: figure, permission: requested, credit: "After Helland, 2012"}`. The permission is on the edge, because one source can be quoted freely in one place and need permission in another.
- **Reading order is written down.** Each line of the book note says its place: `includes:: [[ch01-why-wait]] {order: 1}`.
- **From a thought to a page.** Label a slip-box note `type: [PermanentNote, BookSeed]` and write `grows_into:: [[Idempotent consumer]]`. It can grow into an idea, a claim or a chapter.
- **People and agents.** A `Reviewer` is a person, an `AgentReviewer` is an AI agent. A review `reads_as` one audience, whoever wrote it.
- **A review without findings counts.** `reviews:: [[ch01-why-wait]] {fingerprint: "4be1c2"}` names each chapter that was read and the version of its text.
- **Findings are edges, lessons are notes.** One finding is a `comments_on` edge on its review. A finding is settled when it is `done` or `rejected`; an accepted one still has to be fixed. When several have the same `rule`, write a `Lesson` with the rule to follow from now on.

## Questions it answers

```cypher
// What did the book make of my notes?
MATCH (n:BookSeed)-[:grows_into]->(x) RETURN n.title, x.title

// Which chapters passed a gate only by override, and why?
MATCH (c:BookChapter {gate: "overridden"}) RETURN c.title, c.stage, c.overrides

// Which claims have no source?
MATCH (c:Claim) OPTIONAL MATCH (c)-[:supported_by]->(s) WITH c, count(s) AS n WHERE n = 0 RETURN c.title

// What still has to be settled? A finding without a status is open.
MATCH (r:Review)-[f:comments_on]->(c:BookChapter)
WHERE NOT coalesce(f.status, 'open') IN ['done', 'rejected'] AND f.severity IN ['blocker', 'major']
RETURN c.title, f.kind, f.note

// Which chapters has nobody read as the primary audience?
MATCH (c:BookChapter) OPTIONAL MATCH (r:BookReview)-[:reviews]->(c), (r)-[:reads_as]->(a:Audience {priority: "primary"})
WITH c, count(a) AS n WHERE n = 0 RETURN c.title

// What may we not print yet?
MATCH (x)-[b:borrows_from]->(s:Source) WHERE NOT coalesce(b.permission, 'unchecked') IN ['granted', 'not-needed']
RETURN x.title, s.title, b.permission

// Which exercises have no solution?
MATCH (e:Exercise)-[:appears_in]->(c:Chapter) WHERE e.solution IS NULL RETURN c.title, e.title

// Which words does the book avoid, and what does it say instead?
MATCH (i:Idea) WHERE i.avoid IS NOT NULL RETURN i.title, i.avoid

// What have the reviews taught us so far?
MATCH (l:Lesson {status: "adopted"})-[:learned_from]->(r:Review) RETURN l.rule, r.title
```

In a `tg` project, put the chapters' folders under `notes` in `.tg/config.json` so `tg` reads the Markdown book (tg 0.41 or later).
