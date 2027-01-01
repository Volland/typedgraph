---
description: "Find sections and requirements, and read them with their links."
---
# Search and read

*Find a section or a requirement, read it, and see what refers to it.*

## tg search {#tg-search}

```text
tg search [--limit n] [--lexical] <query>
```

Lexical ranking by default. With `TG_EMBED_PROVIDER=ollama|openai` or a key (`TG_EMBED_KEY`, or `LAT_LLM_KEY`) it fuses lexical and vector ranks. `TG_EMBED_URL` and `TG_EMBED_MODEL` pick the endpoint and model. Sections are embedded in pieces of up to 1,500 characters, and a section less similar to the query than a floor is no vector hit: 0.55 with Ollama, 0.2 otherwise, or what `TG_SEARCH_MIN_SIMILARITY` says. Vectors are cached in `.tg/`; `tg reindex` rebuilds them.

## tg locate {#tg-locate}

```text
tg locate <query>
```

Find sections by id, short id or fuzzy name, then requirements and scenarios by id or name.

## tg section {#tg-section}

```text
tg section <query>
```

Show a section with its links, what references it and the code that does. With a spec id such as `openspec:auth#Login` it prints the whole requirement with the steps of its scenarios.

## tg refs {#tg-refs}

```text
tg refs [--scope md|code|md+code] <query>
```

Sections and code that reference a section, or a requirement by its spec id.

## tg expand {#tg-expand}

```text
tg expand <text>
```

Replace `[[refs]]` in text, spec ids included, with full ids and locations.
