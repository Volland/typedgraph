# Query cheat sheet

[`cheatsheet.md`](cheatsheet.md) is the source of the query cheat sheet. **Read it at [typedgraph.org/query-cheatsheet.html](https://typedgraph.org/query-cheatsheet.html)**, where its sections are boxes on one page.

The website is built from the [`site/`](../../site/) folder. To see your changes while you edit, run `npm install` once and then `npm run site` in the root of the repository.

## How the page is laid out

Every `##` section becomes a box. A class on its heading sets the width, next to the anchor that links use:

```markdown
## Parameters {#params .half-width}
```

- `.full-width`: the box takes the whole row.
- `.half-width`: the box shares the row with the next half-width box. On phones every box takes the whole row.

A section without one of the two stops the build. Within a box:

- `###` sections stand side by side, such as the recipes.
- Code in the text and the tables is colored like a query. Paths and plain names stay as they are.
- A quote (`>`) is a note in smaller, gray text.

The links at the top of the page are made from the headings of the boxes. Everything after the last `---` stands below the boxes.
