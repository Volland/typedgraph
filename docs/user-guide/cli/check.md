---
description: "Validate links, schema notes and Open Knowledge Format folders."
---
# Check

*Find broken links and notes that do not fit their schema.*

## tg check {#tg-check}

```text
tg check [md|code-refs|index|sections]
```

Validate links (including source files and symbols), `@lat:` and `@tg:` references, `require-code-mention` coverage, directory index files and the 250-character leading-paragraph rule.

## tg validate {#tg-validate}

```text
tg validate [--vault dir] [--schema-folder Types] [--only codes]
    [--ignore codes] [--schema-only] [--frontmatter-edges] [--strict]
    [--format text|json|sarif]
```

Validate a vault against its schema notes without Obsidian, with the same findings as the plugin's diagnostics list: edge syntax, schema declarations, required properties and edges, edge endpoints, style values and edge embeds. Every finding has a stable code (the [TGS diagnostic names](../../spec/tgs/v0.2/#9-validation), `edge-syntax`, `style`, `embed`). Declaration problems are errors and everything else warnings; exit 1 on errors, or on any finding with `--strict`. `--schema-only` checks just the schema notes, `--frontmatter-edges` reads links in frontmatter properties as edges, and `--format sarif` writes SARIF 2.1.0 for GitHub code scanning. See [CI](../ci.html#ci).

## tg okf check {#tg-okf-check}

```text
tg okf check [<dir>]
```

Check any folder against [Open Knowledge Format](../../blog-okf-ready.html) v0.2 conformance: concepts need parseable frontmatter with a string `type`, index files no frontmatter (except `okf_version` at the root), log date headings `YYYY-MM-DD`. Broken links, wikilinks and missing descriptions are warnings. Exit 1 only on errors.
