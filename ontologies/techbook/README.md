# Technical book

For writing a technical book in Markdown, with the thinking behind it and the feedback on it in the same graph. It builds on [`manuscript`](../manuscript/README.md) (chapters, ideas, sources, reviews) and [`zettelkasten`](../zettelkasten/README.md) (the notes you think in); the download includes both.

| Layer | Types |
|---|---|
| The book | `BookManuscript`, `BookChapter`, `Audience`, `Claim`, `Example`, `Listing`, `Figure`, `Exercise` |
| The thinking | `BookSeed`, a second label on a permanent, literature or structure note |
| The feedback | `AgentReviewer`, `Lesson`, next to the manuscript ontology's `Review` and `Reviewer` |

## How it fits together

- **Chapters are still chapters.** `BookChapter` is a `Chapter` and `BookManuscript` is a `Manuscript`, so queries written for the manuscript ontology find them. They add a `stage`, the result of the last `gate` and the `overrides`: the reasons someone gave for passing a gate that failed.
- **Reading order is written down.** Each line of the book note says its place: `includes:: [[ch01-why-wait]] {order: 1}`.
- **From a thought to a page.** Label a slip-box note `type: [PermanentNote, BookSeed]` and write `grows_into:: [[Idempotent consumer]]`. It can grow into an idea, a claim or a chapter.
- **People and agents.** A `Reviewer` is a person, an `AgentReviewer` is an AI agent. An agent can `reads_as` an audience.
- **Findings are edges, lessons are notes.** One finding is a `comments_on` edge on its review. When several say the same thing, write a `Lesson` with the rule to follow from now on.

## Questions it answers

```cypher
// What did the book make of my notes?
MATCH (n:BookSeed)-[:grows_into]->(x) RETURN n.title, x.title

// Which chapters passed a gate only by override, and why?
MATCH (c:BookChapter {gate: "overridden"}) RETURN c.title, c.stage, c.overrides

// Which claims have no source?
MATCH (c:Claim) OPTIONAL MATCH (c)-[:supported_by]->(s) WITH c, count(s) AS n WHERE n = 0 RETURN c.title

// What have the reviews taught us so far?
MATCH (l:Lesson {status: "adopted"})-[:learned_from]->(r:Review) RETURN l.rule, r.title
```

In a `tg` project, put the chapters' folders under `notes` in `.tg/config.json` so `tg` reads the Markdown book (tg 0.41 or later).
