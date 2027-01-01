---
description: "Validate links, schema notes and Open Knowledge Format folders."
---
# Check

*Find broken links and notes that do not fit their schema.*

## tg check {#tg-check}

```tg-help
tg check
```

**Details**

Code references are `@lat:` and `@tg:` comments, and the source files and symbols that links name. Coverage is what `require-code-mention` asks for. A leading paragraph may have up to 250 characters.

## tg validate {#tg-validate}

```tg-help
tg validate
```

**Details**

This works without Obsidian and reports the same findings as the plugin's diagnostics list, each with a stable code: the [TGS diagnostic names](../../spec/tgs/v0.2/#9-validation), `edge-syntax`, `style` and `embed`. Problems in declarations are errors and everything else is a warning. `--format sarif` writes SARIF 2.1.0 for GitHub code scanning. See [CI](../ci.html#ci).

## tg okf {#tg-okf}

```tg-help
tg okf
```

### tg okf check {#tg-okf-check}

```tg-help
tg okf check
```

**Details**

This checks conformance with the [Open Knowledge Format](../../blog-okf-ready.html). Concepts need parseable frontmatter with a string `type`, index files no frontmatter (except `okf_version` at the root), and log date headings read `YYYY-MM-DD`. Broken links, wikilinks and missing descriptions are warnings.
