---
description: "Get short answers about your notes, privacy and other plugins."
icon: circle-question-mark
---
# FAQ {#faq}

*Short answers to common questions.*

## Does it change my notes? {#faq-changes}

No. The sidecar only reads notes. The plugin writes only on request: *New typed note* and its child, sibling and top-level variants, *Create schema note*, *Import SHACL shapes*, *Import OWL ontology* and the two *Write missing inverse edges* commands. The imports change only the schema keys of notes in the schema folder. If you turn on the setting that writes inverse edges on save, the plugin also adds the missing end of an edge when you save a note.

## Do I need Graph Link Types or Dataview? {#faq-plugins}

No. Typed Graph reads the same `type:: [[Target]]` lines on its own.

## Does my vault leave my machine? {#faq-privacy}

Not by default. Embeddings use local Ollama; a hosted endpoint is only used if you configure one.
