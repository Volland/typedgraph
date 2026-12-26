---
tgs: "0.7"
schemas:
  BookManuscript:
    is: Manuscript
    description: The master note of a technical book, written in Markdown. The `order` on its `includes` lines is the reading order; `stage` is where the whole book stands. Leave the inherited `status` empty.
    template: "[[Templates/Book Manuscript]]"
    properties:
      stage: {values: [concept, early-access, complete, production, published], default: concept}
      gate: {values: [pending, passed, failed, overridden], default: pending}
      gate_checked: date
      overrides: list
      language: text
      promise: {kind: text, description: "What the reader can do after the book, in one sentence."}
    edges:
      written_for: Audience
      borrows_from: Source
    visualization: {color: "#0f766e", shape: star, icon: book}
  BookChapter:
    is: Chapter
    description: A chapter of a technical book in Markdown. `stage` is its place in the writing workflow, `gate` the result of the last check for the next stage, and `overrides` the reasons given for passing a gate that failed. Leave the inherited `status` empty, so progress is written once.
    template: "[[Templates/Book Chapter]]"
    properties:
      stage: {values: [idea, outline, draft, alpha, beta, editorial, final], default: idea}
      gate: {values: [pending, passed, failed, overridden], default: pending}
      gate_checked: date
      overrides: list
      promise: {kind: text, description: "What the reader can do after the chapter, in one sentence. Reviewers and the book page are checked against it."}
      origin: {values: [author, ai-assisted, ai-generated], description: "Who wrote the text. ai-assisted: the author wrote it and AI improved it. ai-generated: AI wrote it, also when the author edited it later. Empty means not recorded."}
    edges:
      written_for: Audience
      borrows_from: Source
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
      priority: {values: [primary, secondary], description: "A book has one primary audience."}
      goal: text
    edges:
      already_knows: Idea
    visualization: {color: "#0ea5e9", shape: ellipse, icon: users}
  Claim:
    description: "A statement the book asserts that a reader could challenge. Tracking it keeps every assertion tied to evidence: a source, or the book's own code or example that shows it."
    template: "[[Templates/Claim]]"
    properties:
      status: {values: [unsupported, supported, disputed, retracted], default: unsupported}
    edges:
      appears_in: {target: Chapter, required: true}
      supported_by: [Source, ResearchNote, Listing, Example]
    visualization: {color: "#ef4444", shape: round-rectangle, icon: quote}
  Example:
    description: A case the book works through to make an idea concrete. A running example appears in several chapters.
    template: "[[Templates/Example]]"
    properties:
      kind: {values: [running, worked, case-study, counter-example], default: worked}
    edges:
      appears_in: {target: Chapter, required: true}
      illustrates: [Idea, Claim]
      borrows_from: Source
    visualization: {color: "#84cc16", shape: round-rectangle, icon: flask-conical}
  Listing:
    description: Code printed in the book. `source` is the real file it comes from, `run` the command that proves it still works and `expected` the file with the output it should print.
    template: "[[Templates/Listing]]"
    properties:
      language: text
      source: text
      region: text
      run: text
      expected: text
      tested_with: {kind: list, description: "The versions the code last ran with, such as Python 3.13, because printed code ages."}
      status: {values: [unchecked, passing, failing], default: unchecked}
      checked: date
    edges:
      appears_in: {target: Chapter, required: true}
      illustrates: [Idea, Claim, Example]
      borrows_from: Source
    visualization: {color: "#475569", shape: rectangle, icon: code}
  Figure:
    description: A diagram or image in the book. `source` is the file you edit and `output` the file the book embeds.
    template: "[[Templates/Figure]]"
    properties:
      kind: {values: [excalidraw, mermaid, svg, image], default: excalidraw}
      source: text
      output: text
      alt: {kind: text, description: "What a reader who cannot see the figure needs to know."}
      origin: {values: [author, ai-assisted, ai-generated], description: "Who drew it, with the same meaning as on a chapter."}
    edges:
      appears_in: {target: Chapter, required: true}
      illustrates: [Idea, Claim, Example]
      borrows_from: Source
    visualization: {color: "#8b5cf6", shape: round-rectangle, icon: image}
  Exercise:
    description: A question or task for the reader.
    template: "[[Templates/Exercise]]"
    properties:
      difficulty: {values: [easy, medium, hard], default: medium}
      solution: {kind: text, description: "The file with the solution, with #region for a part of it. Empty means the book gives none."}
    edges:
      appears_in: {target: Chapter, required: true}
      exercises: Idea
    visualization: {color: "#22c55e", shape: round-rectangle, icon: pencil}
  BookReview:
    is: Review
    description: A review of a technical book. It says which audience the reviewer read as and, for an agent, which model wrote it.
    template: "[[Templates/Book Review]]"
    properties:
      model: {kind: text, description: "The model that wrote this review. It is kept here because an agent's model changes between reviews."}
      run: {kind: text, description: "The id of the tool's record of the run."}
    edges:
      reads_as: Audience
    visualization: {color: "#e11d48", shape: triangle, icon: message-square-warning}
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
      kind: {values: [structure, clarity, accuracy, code, missing, style, wording, consistency, citation, example, audience], required: true}
      status: {values: [proposed, adopted, retired], default: proposed}
      rule: {kind: text, description: "What to do from now on. A finding about it repeats these words in its own `rule`."}
    edges:
      learned_from: {target: Review, required: true}
      applies_to: [Manuscript, Chapter, Audience]
    visualization: {color: "#fb923c", shape: diamond, icon: graduation-cap}
edgeTypes:
  written_for: {from: [BookManuscript, BookChapter], to: Audience}
  grows_into: {from: BookSeed, to: [Idea, Claim, BookChapter]}
  already_knows: {from: Audience, to: Idea}
  appears_in: {from: [Claim, Example, Listing, Figure, Exercise], to: Chapter}
  supported_by: {from: Claim, to: [Source, ResearchNote, Listing, Example], properties: {page: text}}
  illustrates: {from: [Example, Listing, Figure], to: [Idea, Claim, Example]}
  exercises: {from: Exercise, to: Idea}
  reads_as:
    description: The reader someone plays. On a review it is the audience of that reading, by a person or an agent; on an agent it is the audience it can play.
    from: [BookReview, AgentReviewer]
    to: Audience
  borrows_from:
    description: Text, code or a picture taken from a source beyond a plain citation, with the permission to print it. Cite the source as well.
    from: [BookManuscript, BookChapter, Example, Listing, Figure]
    to: Source
    properties:
      what: {values: [text, code, figure, table, data]}
      permission: {values: [not-needed, requested, granted, refused], description: "Whether it may be printed. Empty means nobody has checked."}
      credit: {kind: text, description: "The credit line to print."}
      page: text
  learned_from: {from: Lesson, to: Review}
  applies_to: {from: Lesson, to: [Manuscript, Chapter, Audience]}
---
The technical book ontology: a book written in Markdown, joined to the thinking behind it and to what its reviews taught.

It builds on two ontologies. The manuscript ontology gives chapters, ideas, sources and reviews; the zettelkasten gives the notes you think in. A `BookManuscript` is a `Manuscript` and a `BookChapter` is a `Chapter`, so every query and edge written for those reaches them.

A thinking note the book uses gets a second label, `type: [PermanentNote, BookSeed]`, and says where it went with `grows_into`. Its first label and its links stay as they were, so the slip box still works without the book.

A `BookReview` is a `Review` that knows its reader. It names each chapter it read with `reviews`, so a review without findings counts as well.

A single review finding is not a note: it is a `comments_on` edge on its review, with a status, a severity and a response. A `Lesson` is the note you write when several findings say the same thing.
