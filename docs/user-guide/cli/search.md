---
description: "Find sections and requirements, and read them with their links."
---
# Search and read

*Find a section or a requirement, read it, and see what refers to it.*

## tg search

```tg-help
tg search
```

It searches the sections of the docs folder and the notes that `.tg/config.json` lists. Requirements and scenarios of spec files are found by [tg locate](search.md#tg-locate).

With `TG_EMBED_PROVIDER=ollama|openai` or a key (`TG_EMBED_KEY`, or `LAT_LLM_KEY`) it fuses lexical and vector ranks. `TG_EMBED_URL` and `TG_EMBED_MODEL` pick the endpoint and model. Sections are embedded in pieces of up to 1,500 characters, and a section less similar to the query than a floor is no vector hit: 0.55 with Ollama, 0.2 otherwise, or what `TG_SEARCH_MIN_SIMILARITY` says. Vectors are cached in `.tg/`. The text of your sections and each query are sent to the provider; `TG_EMBED_PROVIDER=none` or `--lexical` prevents that. When the provider fails, the search says so and ranks by words. `tg help embeddings` lists all these variables.

## tg locate

```tg-help
tg locate
```

Sections come first, then requirements and scenarios. When no name matches, part of a requirement's or scenario's name is enough (three characters or more); a section needs its whole name, give or take a few typos.

## tg section

```tg-help
tg section
```

A requirement is printed whole, with the steps of its scenarios.

## tg refs

```tg-help
tg refs
```

With the spec id of a requirement it lists the references to the requirement itself; give the id of a scenario for the tests that verify it.

## tg expand

```tg-help
tg expand
```

## tg reindex

```tg-help
tg reindex
```

It needs the embedding settings described under [tg search](search.md#tg-search); without them it does nothing. `tg search` embeds new and changed sections itself, so run `tg reindex` only to do that ahead of time, for example after changing the model. To embed everything again, delete `.tg/vectors.json` and `.tg/vectors.f32` first.
