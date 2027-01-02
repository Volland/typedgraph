---
description: "Choose a color theme for the terminal, or write one of your own."
---
# Theming

*Change the colors tg uses in the terminal.*

```tg-help
tg help themes
```

```json title="my-theme.json"
{
  "name": "Mine",
  "styles": {
    "error": ["bold", "red"],
    "warning": "yellow",
    "wikiLink": ["underline", "cyan"],
    "header": "bold",
    "nodeTypeRef": "nodeType",
    "nodeType": "magenta"
  }
}
```

Use it with the path of the file:

```bash
tg check --theme ./my-theme.json
```

In a terminal, `tg help themes` prints this page.
