---
description: "Find sections and requirements, and read them with their links."
---
# Search and read

*Find a section or a requirement, read it, and see what refers to it.*

## tg search {#tg-search}

```tg-help
tg search
```

**Details**

With `TG_EMBED_PROVIDER=ollama|openai` or a key (`TG_EMBED_KEY`, or `LAT_LLM_KEY`) it fuses lexical and vector ranks. `TG_EMBED_URL` and `TG_EMBED_MODEL` pick the endpoint and model. Sections are embedded in pieces of up to 1,500 characters, and a section less similar to the query than a floor is no vector hit: 0.55 with Ollama, 0.2 otherwise, or what `TG_SEARCH_MIN_SIMILARITY` says. Vectors are cached in `.tg/`; `tg reindex` rebuilds them.

## tg locate {#tg-locate}

```tg-help
tg locate
```

**Details**

After the sections it finds requirements and scenarios by id or name.

## tg section {#tg-section}

```tg-help
tg section
```

**Details**

With a spec id such as `openspec:auth#Login` it prints the whole requirement with the steps of its scenarios.

## tg refs {#tg-refs}

```tg-help
tg refs
```

**Details**

It also takes the spec id of a requirement.

## tg expand {#tg-expand}

```tg-help
tg expand
```

**Details**

Spec ids in `[[refs]]` are expanded too.

## tg reindex {#tg-reindex}

```tg-help
tg reindex
```

**Details**

It needs the embedding settings described under [tg search](search.html#tg-search).
