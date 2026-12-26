---
tgs: "0.7"
schemas:
  BookManuscript:
    is: Manuscript
    description: The master note of a technical book, written in Markdown. The `order` on its `includes` lines is the reading order; `stage` is where the whole book stands.
    template: "[[Templates/Book Manuscript]]"
    properties:
      stage: {values: [concept, early-access, complete, production, published], default: concept}
      gate: {values: [pending, passed, failed, overridden], default: pending}
      gate_checked: date
      overrides: list
      language: text
    edges:
      written_for: Audience
    visualization: {color: "#0f766e", shape: star, icon: book}
  BookChapter:
    is: Chapter
    description: A chapter of a technical book in Markdown. `stage` is its place in the writing workflow, `gate` the result of the last check for the next stage, and `overrides` the reasons given for passing a gate that failed.
    template: "[[Templates/Book Chapter]]"
    properties:
      stage: {values: [idea, outline, draft, alpha, beta, editorial, final], default: idea}
      gate: {values: [pending, passed, failed, overridden], default: pending}
      gate_checked: date
      overrides: list
    edges:
      written_for: Audience
    visualization: {color: "#2dd4bf", shape: round-rectangle, icon: file-text}
  BookSeed:
    description: A second label for a thinking note (permanent, literature or structure note) that the book uses, so the way from a thought to a chapter stays in the graph.
    edges:
      grows_into: [Idea, Claim, BookChapter]
    visualization: {color: "#f59e0b", shape: round-rectangle, icon: sprout}
  Audience:
    description: A kind of reader the book is written for, with what they know before page one and what they want from the book.
    template: "[[Templates/Audience]]"
    properties:
      level: {values: [beginner, intermediate, advanced, mixed], default: intermediate}
      priority: {values: [primary, secondary], default: primary}
      goal: text
    edges:
      already_knows: Idea
    visualization: {color: "#0ea5e9", shape: ellipse, icon: users}
  Claim:
    description: A statement the book asserts that a reader could challenge. Tracking it keeps every assertion tied to evidence.
    template: "[[Templates/Claim]]"
    properties:
      status: {values: [unsupported, supported, disputed, retracted], default: unsupported}
    edges:
      appears_in: {target: Chapter, required: true}
      supported_by: [Source, ResearchNote]
    visualization: {color: "#ef4444", shape: round-rectangle, icon: quote}
  Example:
    description: A case the book works through to make an idea concrete. A running example appears in several chapters.
    template: "[[Templates/Example]]"
    properties:
      kind: {values: [running, worked, case-study, counter-example], default: worked}
    edges:
      appears_in: {target: Chapter, required: true}
      illustrates: [Idea, Claim]
    visualization: {color: "#84cc16", shape: round-rectangle, icon: flask-conical}
  Listing:
    description: Code printed in the book. `source` is the real file it comes from and `run` the command that proves it still works.
    template: "[[Templates/Listing]]"
    properties:
      language: text
      source: text
      region: text
      run: text
      status: {values: [unchecked, passing, failing], default: unchecked}
      checked: date
    edges:
      appears_in: {target: Chapter, required: true}
      illustrates: [Idea, Claim, Example]
    visualization: {color: "#475569", shape: rectangle, icon: code}
  Figure:
    description: A diagram or image in the book. `source` is the file you edit and `output` the file the book embeds.
    template: "[[Templates/Figure]]"
    properties:
      kind: {values: [excalidraw, mermaid, svg, image], default: excalidraw}
      source: text
      output: text
      alt: text
    edges:
      appears_in: {target: Chapter, required: true}
      illustrates: [Idea, Claim, Example]
    visualization: {color: "#8b5cf6", shape: round-rectangle, icon: image}
  Exercise:
    description: A question or task for the reader.
    template: "[[Templates/Exercise]]"
    properties:
      difficulty: {values: [easy, medium, hard], default: medium}
    edges:
      appears_in: {target: Chapter, required: true}
      exercises: Idea
    visualization: {color: "#22c55e", shape: round-rectangle, icon: pencil}
  AgentReviewer:
    is: Reviewer
    description: A reviewer that is an AI agent. A plain `Reviewer` is a person, so queries can tell human feedback from generated feedback.
    template: "[[Templates/Agent Reviewer]]"
    properties:
      role: {values: [technical-reviewer, beta-reader, developmental-editor, clarity-editor, copy-editor, wording-editor, continuity-editor], many: true}
      agent: text
      model: text
    edges:
      reads_as: Audience
    visualization: {color: "#c084fc", shape: ellipse, icon: bot}
  Lesson:
    description: What a review taught that holds beyond the comment it came from, kept so the same problem is not found again in the next chapter.
    template: "[[Templates/Lesson]]"
    properties:
      kind: {values: [structure, clarity, accuracy, style, wording, example, audience], required: true}
      status: {values: [proposed, adopted, retired], default: proposed}
      rule: text
    edges:
      learned_from: {target: Review, required: true}
      applies_to: [Manuscript, Chapter, Audience]
    visualization: {color: "#fb923c", shape: diamond, icon: graduation-cap}
edgeTypes:
  written_for: {from: [BookManuscript, BookChapter], to: Audience}
  grows_into: {from: BookSeed, to: [Idea, Claim, BookChapter]}
  already_knows: {from: Audience, to: Idea}
  appears_in: {from: [Claim, Example, Listing, Figure, Exercise], to: Chapter}
  supported_by: {from: Claim, to: [Source, ResearchNote], properties: {page: text}}
  illustrates: {from: [Example, Listing, Figure], to: [Idea, Claim, Example]}
  exercises: {from: Exercise, to: Idea}
  reads_as: {from: AgentReviewer, to: Audience}
  learned_from: {from: Lesson, to: Review}
  applies_to: {from: Lesson, to: [Manuscript, Chapter, Audience]}
---
The technical book ontology: a book written in Markdown, joined to the thinking behind it and to what its reviews taught.

It builds on two ontologies. The manuscript ontology gives chapters, ideas, sources and reviews; the zettelkasten gives the notes you think in. A `BookManuscript` is a `Manuscript` and a `BookChapter` is a `Chapter`, so every query and edge written for those reaches them.

A thinking note the book uses gets a second label, `type: [PermanentNote, BookSeed]`, and says where it went with `grows_into`. Its first label and its links stay as they were, so the slip box still works without the book.

A single review finding is not a note: it is a `comments_on` edge on its `Review`, with a status, a severity and a response. A `Lesson` is the note you write when several findings say the same thing.
