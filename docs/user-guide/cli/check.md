---
description: "Validate links, schema notes and Open Knowledge Format folders."
---
# Check

*Find broken links and notes that do not fit their schema.*

## tg check

```tg-help
tg check
```

`code-refs` checks the `@lat:` and `@tg:` comments in code; links from the docs to source files and symbols belong to `md`. With `require-code-mention: true` under `lat:` in a file's frontmatter, `code-refs` also reports each of its lowest-level sections that no comment names. A leading paragraph may have up to 250 characters, not counting `[[wiki links]]`.

## tg validate

```tg-help
tg validate
```

This works without Obsidian and reports the same findings as the plugin's diagnostics list, each with a stable code: the [TGS diagnostic names](https://typedgraph.org/spec/tgs/v0.2/#9-validation), `edge-syntax`, `style` and `embed`; [`tg help diagnostics`](topics/finding-codes.md) lists them. Errors are what makes the schema unusable, such as `missing-ontology`, `invalid-declaration` or `inheritance-cycle`, and a note typed with an abstract type (`abstract-type`). Most other findings, such as a missing required property, are warnings. `--format sarif` writes SARIF 2.1.0 for GitHub code scanning. See [CI](../ci.md#ci).

## tg okf

```tg-help
tg okf
```

### tg okf check

```tg-help
tg okf check
```

This checks conformance with the [Open Knowledge Format](../../../articles/okf-ready-vault.md). Concepts, which are all notes except `index.md` and `log.md`, need parseable frontmatter with a single string as `type`, not a list. Index files have no frontmatter (except `okf_version` at the root), and log date headings read `YYYY-MM-DD`. Broken links, wikilinks, missing descriptions and the v0.1 `timestamp` key are warnings, which do not fail the check. `tg export --format okf` writes a folder that follows these rules.
