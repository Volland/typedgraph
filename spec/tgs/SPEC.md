# Typed Graph Schema (TGS) 0.8 (draft)

| | |
|---|---|
| **Version** | 0.8 (draft; not yet published, and may still change) |
| **Previous** | [0.7](../v0.7/) |
| **This version** | `https://typedgraph.org/spec/tgs/v0.8/` |
| **JSON Schema** | `https://typedgraph.org/spec/tgs/v0.8/tgs.schema.json` |
| **Namespace** | `https://typedgraph.org/ns/tgs#` (prefix `tgs:`) |
| **Latest version** | `https://typedgraph.org/spec/tgs/` (the latest published version, [0.7](../v0.7/)) |
| **Editor** | Volodymyr Pavlyshyn |
| **Source** | `spec/tgs/` in [github.com/Volland/typedgraph](https://github.com/Volland/typedgraph) |
| **License** | Text: CC BY 4.0. JSON Schema and examples: MIT. |

TGS describes the types of a knowledge graph kept as markdown or AsciiDoc notes: what properties a note of a type has, which types it is a kind of, which typed links it may have to which other types, what properties those links carry, which links are the same relation read from its other end, and what the parts inside a note mean: its headings and the XML elements it contains. Every declaration can explain itself in a `description`, written for people and for AI agents alike. A schema is ordinary YAML frontmatter in ordinary notes, so people can write and review it by hand, and it maps to and from W3C SHACL so the same ontology can be exchanged with RDF tools. It also exports to OWL 2, so that reasoners and ontology editors can load what the types mean.

TGS is independent of any one application. Typed Graph (an Obsidian plugin and CLI) is the reference implementation.

## 1. Conventions

The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are to be read as described in RFC 2119 when they appear in capitals.

- A **vault** is a folder of notes. Paths are vault-relative and use `/`.
- A **note** is a Markdown (`.md`) or an AsciiDoc (`.adoc`) file. Its **title** is its file name without the extension; the document title of an AsciiDoc note takes its place when it has one (section 2.1).
- **Frontmatter** is a YAML 1.2 mapping between a first line `---` and the next line `---` or `...`. A block that is not valid YAML, or not a mapping, gives the note no properties and is reported once as `frontmatter-yaml` (section 9; 0.8). An AsciiDoc note has no frontmatter; section 2.1 says where its properties come from.
- A **data note** is any note that is described by a schema. A **schema note** is a note that declares schemas.
- A **reader** is a program that reads schema notes. Section 15 defines conformance levels.

## 2. Data model

TGS types a labelled property graph built from notes:

- Each note is a **node**. Its **written labels** are the type names in its frontmatter `type` (a string or a list of strings), followed by those in `types`, each with leading and trailing whitespace removed and empty names dropped, each alias replaced by its type's name (section 4.11), without duplicates. Its **labels** are its written labels followed by every supertype of each (section 4.10), without duplicates. Its **properties** are its frontmatter keys.
- An **edge** has a source note, a target note, an **edge type** (a name) and properties (a mapping of scalars or lists). How edges are written in markdown is up to the host. In the reference implementation an edge is one line, `worksAt:: [[Acme]] {since: 2020}`.
- A link to a note that does not exist creates a **stub** node with no labels.

### 2.1 AsciiDoc notes

A reader MAY read `.adoc` files as notes. An AsciiDoc note is ordinary AsciiDoc: every form below hides in a comment or a header attribute, so a standard AsciiDoc processor renders the file exactly as it would without the graph metadata.

- **Properties.** If the first block of the file, before the document title, is a `////` comment block, its content is read as YAML with the same meaning as frontmatter, including `type` and `types`. The content MAY be wrapped in `---` lines. Content that is not a YAML mapping yields no properties and one error, as for broken frontmatter. A later `////` block never holds properties. Header attributes named `:tg-<key>: <value>` set property `<key>`, the value read as one-line YAML; attributes without the `tg-` prefix are not properties. When both set a key, the comment block wins and a validator SHOULD report the conflict.
- **Title.** The title of the note is its document title (`= Title`), else its file name without `.adoc`.
- **Edges.** Edges are read only from line comments `// @tg: <edge line>` and from `////` blocks whose first content line is `@tg` and whose other non-blank lines are edge lines, in the syntax of section 2. Edge syntax outside a comment is not an edge, and a comment inside a verbatim block (listing, literal, passthrough, table) is not read.
- **Anchoring.** An edge written in a comment records the canonical id of its section as property `section`. A comment followed, before the next heading, only by blank lines, block attribute lines, anchors or other comments belongs to that heading's section; any other comment belongs to the section containing it; a comment before the first section heading belongs to the note and has no `section`.
- **Sections.** Headings `==` to `======` form sections with heading-path ids, `<path>#<Heading>#<Sub>`. Explicit ids and the ids a processor generates (honouring `:idprefix:` and `:idseparator:`) resolve to the same section. `[discrete]` headings and heading-like lines inside delimited blocks are not sections.
- **Links.** `xref:` and `<<...>>` references MAY be read as plain link edges, resolved relative to the file, with a `#id` fragment naming a section. `include::` directives are edges of type `includes` with an `order` property and the `leveloffset`, `tags` and `lines` attributes when present; included text is not merged into the including note.
- **Resolution across formats.** A link without an extension matches notes of both formats. When it matches both `X.md` and `X.adoc` it is ambiguous: a reader MUST report it and MUST NOT resolve it. A link with an extension matches that file only.
- **Limits.** Schema notes are Markdown. A template that is an `.adoc` file creates `.adoc` notes, with the leading block and the `:tg-*:` attributes filled in.

A chapter with properties and comment edges:

```asciidoc
////
type: Chapter
status: draft
////
= Metagraphs
:tg-pages: 12

// @tg: cites:: [[Pavlyshyn 2024]] {page: 12}
[#definition]
== Definition

A metagraph generalizes a hypergraph.

// @tg: defines:: [[Metagraph]]
```

reads as a node `book/ch03.adoc` with label `Chapter`, title `Metagraphs` and properties `status: draft` and `pages: 12`, and two edges:

| Type | Target | Properties |
|---|---|---|
| `cites` | `Pavlyshyn 2024` | `page: 12`, `section: book/ch03.adoc#Definition` |
| `defines` | `Metagraph` | `section: book/ch03.adoc#Definition` |

The id `definition` resolves to the section `book/ch03.adoc#Definition`.

### 2.2 Names

Type names, edge type names and property names are strings. There are three kinds of names, which differ in where they can be written bare (0.8).

- A **plain name** is a letter or `_`, then letters, digits or `_`, where Unicode letters and digits count: `Person`, `worksAt`, `date_of_birth`, `größe`. An openCypher query can write it bare: `MATCH (p:Person)-[:worksAt]->(c) RETURN p.date_of_birth`.
- An **edge line name** is a letter, digit or `_`, then letters, digits, `_`, `-`, `/`, whitespace or emoji, not ending in whitespace: every plain name, and names such as `works-at`, `works for`, `a/b`, `2nd` or `due 📅`. These are the keys that Dataview accepts for a full-line inline field. An edge line can carry it as its edge type (section 6); markup around the key on the line, as in `**knows**:: [[Bob]]`, is not part of the name.
- Any other name, such as `Legal Entity`, `Org.Unit`, `schema:worksFor`, `date of birth` or `` a`b ``, is a **quoted name**, and so is an edge line name with a `-`, `/`, whitespace or emoji. An openCypher query writes a quoted name between backticks, with each backtick in the name doubled: `` MATCH (p:`Legal Entity`)-[:`works for`]->(o:`Org.Unit`) RETURN p.`date of birth`, p.`a``b` ``. Edge notes and frontmatter edges carry any edge type name; edge lines carry only edge line names.

A type name SHOULD be a plain name, so that queries can write it bare. A reader MUST report a type name that is not, whether a key under `schemas` or the title of a note that declares `schema` (section 3), as `invalid-name`, and MUST still read the declaration (0.8). A type name that is empty or starts or ends with whitespace is worse: a note's written labels are trimmed and empty ones dropped (section 2), so no note can have that type, and the JSON Schema rejects it under `schemas` (section 16). The JSON Schema accepts other quoted type names, which 0.7 allowed without a report. Edge type and inverse names SHOULD be edge line names (sections 6 and 6.1). Property names are frontmatter keys and are not restricted.

A **reserved name** is `tgs:` followed by a plain name, such as `tgs:SchemaType` or `tgs:has_property`. Reserved names are the vocabulary of TGS itself, for example for a schema set read as a graph, so that no ordinary name is taken from an ontology. An ontology SHOULD NOT declare a reserved name for a type or edge type of its own. A reader MUST NOT report one as `invalid-name`, as a type name, an edge type name or an inverse name (0.8). In every other way it is a quoted name: a query writes it in backticks, as in `` MATCH (t:`tgs:SchemaType`)-[:`tgs:has_property`]->(p) ``, and no edge line can carry it. No other prefix is reserved, and `prefixes` (section 7) has no effect on names.

```yaml
schemas:
  LegalEntity:
    properties:
      date of birth: {kind: date, required: true}
    edges:
      works-at: OrgUnit
  OrgUnit: {}
edgeTypes:
  works-at: {from: LegalEntity, to: OrgUnit}
```

A query writes the quoted names of this example in backticks: `` MATCH (p:LegalEntity)-[:`works-at`]->(o:OrgUnit) RETURN p.`date of birth` ``. Named `Legal Entity` instead, the type would be reported as `invalid-name` and still be read.

## 3. Schema notes

A schema note is a markdown note located directly in the **schema folder**. The schema folder is a reader setting whose default is `Types/`. Notes in subfolders of the schema folder, and notes elsewhere in the vault, MUST NOT be read as schema notes.

A schema note's frontmatter MAY contain these keys, in any combination:

| Key | Value | Declares |
|---|---|---|
| `schema` | type declaration (section 4) | the type named by the note's title |
| `schemas` | mapping: type name → type declaration | any number of types |
| `edgeTypes` | mapping: edge type name → edge type declaration (section 6) | edge types |
| `prefixes` | mapping: prefix → IRI | CURIE prefixes for the whole vault (section 7) |
| `tgs` | version string, e.g. `"0.1"` | the TGS version the note is written for (section 12) |

A schema note with none of `schema`, `schemas`, `edgeTypes` and `prefixes` declares an empty type named by its title. All other frontmatter keys belong to the note itself and readers MUST ignore them. The body of a schema note is free text, except that the body of a note with `schema` is the template of that type (section 8).

One note can therefore describe a single type:

```yaml
# Types/Person.md
---
schema:
  properties:
    name: text
    email: {kind: text, required: true}
  edges: {worksAt: Company, knows: Person}
---
## Notes
```

or a whole subsystem:

```yaml
# Types/People and Orgs.md
---
schemas:
  Person:
    properties: {name: text, email: {kind: text, required: true}}
    edges: {worksAt: Company, knows: Person}
  Company:
    uri: schema:Organization
    properties: {name: text, founded: date}
edgeTypes:
  worksAt:
    from: Person
    to: Company
    properties: {since: date, role: {kind: text, values: [engineer, manager]}}
---
How people and organisations relate.
```

### 3.1 Duplicates

When the same type name, edge type name or prefix is declared more than once, readers MUST use the declaration from the schema note whose path sorts first (by code point) and MUST report a `duplicate-declaration` naming both notes. A prefix declared twice with the same IRI is not a duplicate.

Type names and aliases (section 4.11) share one namespace (0.8), in which declared type names win. Readers MUST resolve duplicate type names first, as above. An alias equal to the name of a declared type MUST then be dropped from its type, wherever either is declared. When two types declare the same alias, readers MUST use the one that comes first, ordering notes by path and declarations within a note by their order in it (`schema` before `schemas`). Readers MUST report each dropped alias as a `duplicate-declaration` naming both notes; the type that declared it keeps its other aliases.

## 4. Type declarations

A type declaration is a mapping with these optional keys:

| Key | Value | Meaning |
|---|---|---|
| `uri` | IRI or CURIE | identifier of the type; default: base IRI + type name |
| `properties` | section 5 | frontmatter properties of notes of this type |
| `edges` | section 5.3 | allowed outgoing edges; absent means any edge is allowed |
| `template` | link | template note for new notes of this type (section 8) |
| `id` | section 8.1 | identifiers generated for new notes of this type (0.2) |
| `visualization` | mapping | display hints (section 11); `style` is an alias |
| `description` | string | what the type means (section 4.1) (0.4) |
| `elements` | sections 4.2 to 4.4 | XML elements a note of this type may contain (0.4) |
| `sections` | section 4.5 | headings a note of this type has (0.4) |
| `is` | type name or list | supertypes this type inherits from (section 4.10) (0.7) |
| `abstract` | boolean | `true`: no note may have the type; it is only inherited from and named (section 4.10) (0.7) |
| `aliases` | name or list of names | other names notes may use for this type (section 4.11) (0.8) |

An empty mapping (`{}`) or a null value declares a type with no constraints.

### 4.1 Descriptions

A `description` is a string that says what a declaration means: a type, a property (section 5.1), an edge of a type in map form (section 5.3), an edge type (section 6), an element, an attribute (section 4.3) or a section (section 4.5). It does not affect validation. Readers SHOULD show it wherever they list the declaration, so that a person or an agent writing a note knows what each type, property, edge, element and heading is for. A declaration without a description is read exactly as in 0.3.

### 4.2 Elements

A note of a type has parts: headings (section 4.5) and **elements**, block-level XML tags such as `<option>` or `<example>` that mark a span of the note. Two notations meet here, and each has one job. A schema note *declares* an element in YAML; a document *contains* it as XML. A declaration never uses XML, and a document never uses YAML for an element.

```yaml
# Types/Decision.md
---
tgs: "0.8"
schema:
  description: A choice that was made, with its reason and the alternatives rejected.
  sections:
    Context: {required: true, description: The forces that made a decision necessary.}
  elements:
    option:
      description: An alternative that was considered, and why it won or lost.
      attributes:
        id: {description: Give one when code or a later decision points at the option.}
        outcome: {values: [chosen, rejected, deferred], required: true, description: What happened to it.}
    consequence: What becomes easier or harder because of the decision.
---
```

A document of that type then contains:

```markdown
<option id="redis" outcome="rejected">

Keep sessions in Redis: one more stateful service to run.

</option>
```

`elements` is a mapping from tag name to an **element declaration**. A tag name matches `[A-Za-z][A-Za-z0-9_.-]*` and is compared without regard to case; a tag declared twice in one mapping is reported as `invalid-declaration` and the first declaration wins. An element declaration is a mapping with these keys, all optional:

| Key | Value | Default | Meaning |
|---|---|---|---|
| `description` | string | none | what the element means and when to write one |
| `attributes` | section 4.3 | none | the attributes of the tag |
| `elements` | as `elements` | none | elements that have a meaning inside this one (section 4.4) |
| `required` | boolean | `false` | each container (section 4.4) holds at least one |
| `many` | boolean | `true` | a container may hold more than one |
| `type` | type name or list | none | types an element node gets (section 4.7) |
| `node` | boolean | see section 4.7 | whether an element without an `id` becomes a node |

`required` and `many` together give how often an element occurs in its container:

| `required` | `many` | Occurrences |
|---|---|---|
| `false` | `true` | any number (the default) |
| `true` | `true` | one or more |
| `false` | `false` | none or one |
| `true` | `false` | exactly one |

On an element, `many` counts occurrences. On a property (section 5.1) it makes the value a list. That is why the defaults differ.

`elements` MAY also be written as a list of tag names, and a declaration MAY be written as null (no rules) or as a string (a description and nothing else). Section 4.9 defines what each shorthand means.

Elements are open: a document MAY contain tags that no declaration names, such as HTML's `<details>`. They are text: they are not validated, they are not nodes unless they have an `id`, and they do not change the scope of the elements inside them (section 4.4).

### 4.3 Attributes

`attributes` declares the attributes of a tag. It is written like `properties` (section 5.1): a mapping from attribute name to declaration, or a list whose items are names or mappings with a `name` key, where a declaration is null, a kind, or a mapping. An attribute value is always one string in the document, so only these keys have a meaning:

| Key | Value | Default | Meaning |
|---|---|---|---|
| `kind` | a kind from section 5.2 except `list` | `text` | how the value is read |
| `required` | boolean | `false` | the attribute is present and not empty |
| `values` | list of scalars | none | the allowed values |
| `description` | string | none | what the attribute means |

`many`, `default` and `uri` have no meaning on an attribute. Readers MUST accept them, so that every 0.4 note stays valid, and MUST ignore them. Writers SHOULD NOT write them. As for properties, readers MAY check that a value matches its `kind`.

Attributes are open: an element MAY carry attributes its declaration does not list. They are not reported, and an element node keeps them as properties.

**The `id` attribute.** Every element, declared or not, MAY have an `id`, and its meaning is fixed by this specification: a stable address, unique within the note when compared without regard to case, that makes the element a node addressed as `<note>#^<id>` (section 4.7). An id SHOULD start with a letter or a digit and contain only letters, digits, `-`, `_` and `.`. A declaration need not list `id`. It MAY list it to describe when to give one, or with `required: true` to demand one, and SHOULD NOT give it `values` or a `kind`.

### 4.4 Nesting and scope

Elements nest. A declaration says where a tag *means* something, not where it may stand: TGS has no content model, no order and no exclusions.

**Scope.** The declarations in scope at a point of a document form a chain: the `elements` of each declared element around the point, innermost first, then the `elements` of the document's type. An element is resolved to the first declaration of its tag along the chain. An element that resolves to none is undeclared. It follows that:

- a type's own elements are in scope everywhere in its documents, at any depth, including inside other elements;
- a nested declaration is in scope only inside its parent element and the elements within it, and there it hides an outer declaration of the same tag;
- an undeclared element adds nothing to the chain, so a wrapper such as `<details>` is transparent.

**Containers.** Each declaration counts in a **container**: the declarations in a type's `elements` count per document (section 4.6), and those in an element's `elements` count per occurrence of that element. `required` and `many` are checked per container, over all the elements inside it, at any depth, that resolve to that declaration.

```yaml
# Types/Runbook.md
---
tgs: "0.8"
schema:
  description: How to operate one part of the system when something goes wrong.
  elements:
    step:
      description: One action, in order, that an engineer or an agent can run.
      attributes:
        risk: {values: [safe, disruptive], required: true}
      elements:
        check: {required: true, description: How to tell that the step worked.}
    rollback: {required: true, many: false, description: How to undo the steps.}
---
```

In a runbook, every `<step>` needs a `<check>` inside it, and a `<check>` outside any step is undeclared text. The runbook needs exactly one `<rollback>`, wherever it stands: at the top, inside a step or inside `<details>`.

Declarations do not refer to one another. A tag that has a meaning at two levels is declared at both, or once in the type's `elements`.

### 4.5 Sections

`sections` is a mapping from heading text to a **section declaration**, or a list of headings. A section declaration is null, a string (its description), or a mapping with `description` and `required` (default `false`). A heading inside the document, at any level, matches a declaration when the two texts are equal without regard to case and surrounding whitespace. A `required` section is one the document has at least once.

Sections declare headings and nothing more: TGS does not say in which order headings come, at which level, or which elements stand under which heading.

### 4.6 Reading elements

An element starts with an opening tag at the beginning of a line, after at most three spaces (any indentation inside another element), and ends with the matching closing tag at the end of a line, possibly the same one. Tags inside fenced code and frontmatter are not elements, and neither is text between `<` and `>` that is not attribute syntax (`<insert a summary here>`). Attribute values are quoted with `"` or `'`, or written bare without spaces. An opening tag that is never closed is an empty element, and what follows it belongs to its parent. Writers SHOULD leave blank lines inside an element so that Markdown readers parse its content as Markdown.

**A document of a type** is the part of the vault a type applies to: a note of the type, or, in hosts that type sections of a file (such as the reference implementation's lat.md files), each outermost typed section with its subsections. Its title is the note's title or the section's heading.

### 4.7 Element nodes

A host MAY make elements graph nodes. It SHOULD make a node of an element that has an `id`, and of one whose declaration gives it a `type` (unless `node: false`) or `node: true`, and leave every other element as text. Undeclared elements become nodes only by an `id`.

An element node has the label `Element` followed by the declared types, the element's attributes as properties, and an edge from the innermost note, section or element node that contains it. An element with an `id` is addressed as `<note>#^<id>`. A host gives a node without an `id` an address of its own that never equals an explicit id, but that address is not stable and SHOULD NOT be linked.

### 4.8 Document validation

A validator that reads note bodies MUST, for each document of a type with `elements` or `sections` in its effective schema (section 9), resolve each element by the scope rule of section 4.4 and report:

| Diagnostic | Reported when |
|---|---|
| `missing-element` | a container holds no element resolved to a `required` declaration |
| `too-many-elements` | a container holds more than one element resolved to a declaration that is not `many` |
| `missing-attribute` | a `required` attribute of a declared element is absent or empty |
| `attribute-value-not-allowed` | an attribute value of a declared element is not in its `values` |
| `unclosed-element` | a declared element is never closed |
| `missing-section` | a `required` heading does not occur in the document |

Undeclared elements and undeclared attributes are never reported.

### 4.9 Normal form

Every declaration has one **normal form**, and two declarations with the same normal form mean the same thing. A reader MUST read each shorthand as the normal form beside it:

| Written | Normal form |
|---|---|
| `elements: [option, consequence]` | `elements: {option: {}, consequence: {}}` |
| `option:` (null) | `option: {}` |
| `consequence: What becomes harder.` | `consequence: {description: What becomes harder.}` |
| `type: Requirement` | `type: [Requirement]` |
| `attributes: [id, kind]` | `attributes: {id: {}, kind: {}}` |
| `risk:` (null) or `risk: number` | `risk: {kind: text}` or `risk: {kind: number}` |
| `attributes: [{name: risk, required: true}]` | `attributes: {risk: {required: true}}` |
| `sections: [Context]` | `sections: {Context: {}}` |
| `Context: The forces at play.` | `Context: {description: The forces at play.}` |
| a key left out | its default from sections 4.2, 4.3 and 4.5 |

A list of `elements` or `sections` holds names only; a list of attributes follows `properties` (section 5.1).

**Writing declarations (informative).** Use the mapping form for an element with anything besides a description, a string for an element that has only a description, and a list only for a first draft. Describe every element and every attribute that has `values`, because the description is how the next writer, person or agent, learns what the tag is for. Exporters SHOULD write this compact form, and the reference implementation does.

**Showing declarations (informative).** A tool that shows declarations to people or agents SHOULD keep the structure of the YAML: each element, then its attributes, then its nested elements, indented under it. It SHOULD show an attribute the way it shows a property instead of inventing another notation. `tg ontology` shows the runbook type above as:

```
    elements:
      <step> — One action, in order, that an engineer or an agent can run.
        attributes:
          risk (text, safe|disruptive, required)
        elements:
          <check>  (required) — How to tell that the step worked.
      <rollback>  (exactly one) — How to undo the steps.
```

### 4.10 Inheritance

A type MAY say that it is a kind of other types with `is`, a type name or a list of type names, its **direct supertypes**. Any declared type can be a supertype.

A type declared with `abstract: true` is **abstract**: it is a family of types that exists to be inherited from and to be named in queries, edge rules and edge types, and no note may have it as a written label. A type without `abstract`, or with `abstract: false`, is **concrete**: notes may be written with it whether or not other types inherit from it. Choose an abstract supertype when the family has no members of its own; choose a concrete one when some notes are just that type, as a `Person` is while an `Employee` is a `Person` with more to say:

```yaml
# Types/Legal entities.md
---
tgs: "0.8"
schemas:
  LegalEntity:
    abstract: true
    description: Anyone who can own things and sign contracts.
    properties:
      name: text
  Person:
    is: [LegalEntity]
    properties:
      email: {kind: text, required: true}
    edges: {worksAt: Company, knows: Person}
  Company:
    is: LegalEntity
    uri: schema:Organization
    properties:
      founded: date
  Employee:
    is: Person
    properties:
      employer: text
  GeneralLegalEntity:
    is: LegalEntity
  Patent:
    properties:
      id: text
edgeTypes:
  owns:
    from: LegalEntity
    to: Patent
    properties:
      since: date
---
```

The **supertypes** of a type are its direct supertypes, each followed by its own supertypes, in `is` order and without duplicates; `Person` above has the supertype `LegalEntity`, and `Employee` has the supertypes `Person` and `LegalEntity`. Abstract and concrete types alike MAY themselves declare `is`. `GeneralLegalEntity` shows how to have notes that are only legal entities while keeping `LegalEntity` abstract.

A reader MUST give each type an **effective declaration** that adds what it inherits from its direct supertypes, each taken with what it inherits in turn, in `is` order:

- `properties`: the type's own, then each supertype's that the type does not declare. A property inherited from two supertypes is taken from the first. A property of the same name with another `kind` is a `property-conflict`, whether the type redeclares it or two supertypes declare it; the type's own or the first one wins. A type MAY redeclare an inherited property with the same kind, for example to make it required.
- `edges`, `elements` and `sections`: merged as the effective schema of a node with the type and its direct supertypes as labels, in that order (section 9).
- `visualization`: attribute by attribute, the type's own first.
- `template` and `id`: the type's own, else those of the first supertype that has them. A type declared with `schema:` has its own template, its note body. An inherited `template` link is resolved from the note that declares it, and an inherited template body is that note's body.
- `uri` and `description` are never inherited.

A reader MUST report these as declaration diagnostics and MUST ignore the supertype they name:

| Diagnostic | Reported when |
|---|---|
| `unknown-base-type` | `is` names a type that is not declared |
| `inheritance-cycle` | `is` names the type itself, or a type that inherits from it |

Because a node's labels include the supertypes of its written labels (section 2), everything that matches labels matches a family: a query for `LegalEntity` finds the notes of `Person`, `Employee`, `Company` and `GeneralLegalEntity`; the edge type `owns` accepts any of them as its source; and an edge rule whose target is `LegalEntity` accepts any of them as its target. The same holds for a concrete supertype: a query for `Person` finds the notes written as `Person` and those written as `Employee`. A host that exposes labels (for example to a query language) SHOULD expose these labels, and MAY also offer the written labels, so that the notes written as a concrete supertype itself can be told apart.

Hosts SHOULD NOT offer an abstract type when they let people create a note of a type.

### 4.11 Aliases

`aliases` gives a type other names: one name, or a list of names (0.8). A note MAY name its type by any of them in `type` or `types`, and readers MUST then treat the note exactly as a note that names the type itself: the alias is replaced by the type's name in the node's written labels (section 2), before supertypes are added, and a host that shows or queries the node's `type` and `types` properties SHOULD show the type's name, keeping a string a string and a list a list. A type can thus keep a short or historic name (`ADR` for `Decision`) without a second declaration.

```yaml
# Types/Decision.md
---
schema:
  aliases: [ADR, Choice]
  properties:
    status: {values: [proposed, accepted], required: true}
---
```

A note with `type: ADR` or `type: [ADR, Decision]` has the single written label `Decision` and is validated against the schema of `Decision`.

An alias equal to its own type's name is reported as `invalid-declaration` and ignored; a repeated alias counts once. An alias that names a declared type, or an alias another type declared first, is a duplicate and is dropped (section 3.1): a type's name always wins over an alias. Aliases are not inherited: a subtype does not take the aliases of its supertypes.

Aliases are meant for notes. Where a declaration names a type (`is`, the targets of an edge, `from` and `to` of an edge type, `type` of an element), it SHOULD use the type's name. A reader MUST resolve an alias written there to the type's name before it resolves inheritance, and MUST report a `type-alias` at each such place. An `is` that names the type itself through one of its aliases is reported as `inheritance-cycle` and ignored.

## 5. Properties and edges

### 5.1 Property declarations

`properties` is either a mapping from property name to a property declaration, or a list whose items are a property name (a text property) or a mapping with a `name` key. A property declaration is either a **kind shorthand** (`born: date`) or a mapping:

| Key | Value | Default | Meaning |
|---|---|---|---|
| `kind` | one of the kinds below | `text` | value type |
| `required` | boolean | `false` | the note must have a non-empty value |
| `many` | boolean | `false` | the value is a list (always true for kind `list`) |
| `values` | list of scalars | none | allowed values (an enumeration) |
| `default` | any YAML value | none | value written into new notes |
| `uri` | IRI or CURIE | base IRI + name | identifier of the property |
| `description` | string | none | what the property means (0.4) |

A null declaration (`name:`) is a text property. Within one type, the first declaration of a property name wins.

### 5.2 Kinds

| Kind | Values | Obsidian property type | XSD datatype |
|---|---|---|---|
| `text` | string | Text | `xsd:string` |
| `number` | number | Number | `xsd:decimal` |
| `boolean` | `true` / `false` | Checkbox | `xsd:boolean` |
| `date` | `YYYY-MM-DD` | Date | `xsd:date` |
| `datetime` | ISO 8601 date and time | Date & time | `xsd:dateTime` |
| `link` | a link to a note or a URL | Text (link) | none; an IRI |
| `list` | list of strings | List | `xsd:string`, many |

An unknown kind MUST be read as `text` and reported as `unknown-kind`. TGS 0.1 does not require readers to check that values match their kind.

### 5.3 Edges of a type

`edges` lists the edge types a note of this type may have as outgoing edges. Two forms are allowed.

The **list form** names edge types, each accepting any target: `edges: [knows, worksAt]`.

The **map form** maps each edge type to its target type, or to a list of target types, or to null (any target), or to a mapping:

| Key | Value | Default | Meaning |
|---|---|---|---|
| `target` | type name or list | any | allowed target types |
| `many` | boolean | `true` | more than one edge of this type is allowed |
| `required` | boolean | `false` | at least one edge of this type is required |
| `description` | string | none | what this edge means for the type (0.4) |

```yaml
edges:
  worksAt: Company                          # one target type, many, optional
  knows: [Person, Bot]                      # several target types
  mentor: {target: Person, many: false, required: true}
  likes:                                    # any target
```

Properties default to a single value and edges default to many, because repeated edges of one type are normal (`knows`) and frontmatter values usually are not. An empty list or mapping (`edges: []`) allows no outgoing edges.

## 6. Edge type declarations

An edge type declaration describes an edge type everywhere it is used. Its name, the key under `edgeTypes`, SHOULD be one an edge line can carry: an edge line name (section 2.2), a letter, digit or `_`, then letters, digits, `_`, `-`, `/`, whitespace or emoji, not ending in whitespace (Unicode letters and digits count; up to 0.7, a letter or `_`, then letters, digits, `_` or `-`). A reader MUST report any other name that is not a reserved name (section 2.2), such as `schema:worksFor`, `has.part`, `-knows` or `/x`, as `invalid-name` and MUST still read the declaration, because edge notes and frontmatter edges can carry such a name although edge lines cannot (0.7), and an openCypher query can write it in backticks (0.8).

| Key | Value | Meaning |
|---|---|---|
| `from` | type name or list | allowed source types; absent means any |
| `to` | type name or list | allowed target types; absent means any |
| `properties` | as in 5.1 | properties written on the edge |
| `uri` | IRI or CURIE | identifier of the edge type (an RDF predicate); default: base IRI + name |
| `visualization` | mapping | display hints for edges of this type (section 11); `style` is an alias |
| `description` | string | what the edge type means (0.4) |
| `inverseEdge` | edge type name, or mapping | the name of the same edge read from its target, with its own `uri`, `visualization` and `description` in the mapping form (0.7, section 6.1) |

Undeclared edge properties are allowed. When both a type's `edges` entry and the edge type declare targets, the type's entry wins for sources of that type.

### 6.1 Inverse and symmetric edge types

An edge type MAY name its reverse direction with `inverseEdge`. An edge written with the inverse name from B to A is the declared edge from A to B, with the same properties. The inverse name is another name for one edge, not a second edge. An `inverseEdge` equal to the declaring edge type's own name makes the edge type **symmetric**: an edge from A to B also holds from B to A.

```yaml
edgeTypes:
  worksAt:
    from: Person
    to: Company
    inverseEdge: hasEmployee      # Acme hasEmployee:: [[Ada]] is Ada worksAt Acme
    properties:
      since: date
      role: {values: [engineer, manager]}
  friendsWith:
    from: Person
    to: Person
    inverseEdge: friendsWith      # symmetric
```

`inverseEdge` is an edge type name, or a mapping that describes the inverse direction like a declaration of its own:

| Key | Value | Meaning |
|---|---|---|
| `name` | edge type name | the inverse name; required |
| `uri` | IRI or CURIE | identifier of the inverse direction (an RDF predicate); default: base IRI + name |
| `visualization` | mapping | display hints for edges written with the inverse name (section 11); `style` is an alias. A key it leaves out is taken from the edge type's `visualization` |
| `description` | string | what the edge means read from its target |

```yaml
edgeTypes:
  works_at:
    uri: schema:worksFor
    inverseEdge:
      name: has_employee
      uri: schema:employee
      visualization: {line: dashed}
      description: The company employs the person.
```

The inverse name follows the rule for edge type names (section 6): a reader MUST report any other name that is not a reserved name as `invalid-name` and MUST still read the inverse. The name form is the normal form of a mapping with only `name`: `inverseEdge: has_employee` means `inverseEdge: {name: has_employee}`. A symmetric edge type is its own inverse, so a reader MUST report `uri`, `visualization` and `description` in the mapping form of its `inverseEdge` as `invalid-declaration` and ignore them. A reader MUST report a mapping without a `name` as `invalid-declaration`, and an unknown key in it as `unknown-key` under the rules of section 12. The inverse's `uri` is expanded and checked like any other identifier (section 7).

Only one direction is declared, so `from`, `to` and `properties` exist once. When an inverse name is also declared as an edge type, a reader MUST compare the two declarations. A declaration that **repeats** the inverse, with `from` and `to` swapped, the same properties (in normal form) and no `inverseEdge` other than the declaring edge type, MUST be reported as `inverse-duplicate` and ignored; the inverse name keeps its meaning. Any other declaration of the name, and a name that two edge types share, MUST be reported as `inverse-conflict`, and the edge type that names it MUST then be read as having no inverse. The declaration that comes first by section 3.1 is the declaring one, and the edge type declared first keeps a shared inverse name. A type's `edges` (section 5.3) MAY list an inverse name, because a type's rule is written from that type's side.

An edge has a name at each of its ends. At its declared source the name is its type. At its declared target the name is its inverse name, or its type when the type is symmetric. An edge whose type has no inverse has a name only at its source.

The **canonical edges** of a vault are its written edges with every edge written under an inverse name replaced by the declared edge type with source and target swapped. Two written edges that are the two ends of one edge are one canonical edge:

- an edge of a declared type and an edge written under its inverse name between the same notes in the opposite direction;
- the two directions of a symmetric edge type between the same two notes.

Both edges MUST have the same sign, and they pair in the order they are written. The canonical edge has the properties of the declared direction (for a symmetric type, of the edge written from the note that comes first in path order), filled in from the other end. Writing both ends is allowed and recommended: a validator SHOULD report an edge of an inverse or symmetric type that is written at one end only as `missing-inverse`, at the written end. Edges declared in edge notes, self-loops and edges to stubs are not reported.

## 7. Identifiers

Every type, property and edge type has an IRI, so that schemas can be exchanged.

- `uri` holds a full IRI (`https://schema.org/Person`, `urn:isbn:0451450523`) or a CURIE (`schema:Person`).
- A value whose part after the first colon starts with `//` is a full IRI. Otherwise `p:local` expands to the IRI of prefix `p` followed by `local` when `p` is a known prefix, and is a full IRI when `p` is one of the schemes `http`, `https`, `urn`, `mailto`, `tag`, `did` and `file`.
- Built-in prefixes: `rdf`, `rdfs`, `xsd`, `sh` (SHACL), `owl` (since 0.8), `schema` (`https://schema.org/`), `foaf` and `tgs` (`https://typedgraph.org/ns/tgs#`). A `prefixes` key in any schema note adds prefixes for the whole vault and MAY override a built-in one.
- A CURIE with an unknown prefix MUST be reported as `unknown-prefix`.
- A declaration without `uri` is named by the **base IRI** followed by its percent-encoded name. The base IRI is a reader setting whose default is `urn:tgs:`.

## 8. Templates

A reader that creates notes from types MUST build the new note's frontmatter from `type: <name>` and every declared `default`, and MUST take the body from the first of:

1. the note that the type's `template` link points to, without its frontmatter;
2. the body of the schema note, when the type is declared with `schema`, if that body is not empty;
3. a template **generated** from the schema.

A `template` link is a wikilink (`[[Templates/Person]]`, resolved as the host resolves links), a markdown link (`[Person](../Templates/Person.md)`, relative to the schema note), or a vault-relative path (`Templates/Person`, `.md` optional).

A generated template SHOULD write a key for every declared property (its default, `[]` for many, empty otherwise) and one placeholder per declared edge that does not itself create an edge, so that a new note is complete but creates no links until it is filled in. The reference implementation writes `## Notes` followed by `## Relations` with one `- <edgeType>::` line per edge.

### 8.1 Note identifiers

The `id` key (added in 0.2) names the identifiers a reader generates when it creates a note of the type. It is one **id rule**, or a list of rules. A rule is a kind (`id: uuid7`) or a mapping:

| Key | Value | Default | Meaning |
|---|---|---|---|
| `kind` | `uuid`, `uuid7`, `timestamp` or `luhmann` | required | how the id is made |
| `property` | property name | `id` | frontmatter property that holds the id; required for each rule of a list |
| `auto` | boolean | `true`, except `false` for `luhmann` | generate on every new note; otherwise only when the user asks (for `luhmann`, by placing the note under another) |
| `filename` | boolean | `false` | prefix the file name with the id and a space |

The kinds are:

- `uuid`: a random UUID (RFC 9562 version 4).
- `uuid7`: a time-ordered UUID (RFC 9562 version 7), whose first 48 bits are the Unix time in milliseconds, so ids made later sort later as strings.
- `timestamp`: `YYYYMMDDHHmm` in local time; if the id is in use, the next minute is tried until one is free.
- `luhmann`: a branching id in Luhmann's style: numbers and letters alternate, as in `1`, `1a`, `1a1`, `1a2`, `1b`, `2`. A new root is one more than the largest top-level number. A child of an id ending in a digit appends `a`, and a child of an id ending in a letter appends `1`. A sibling increments the last segment (numbers by one, letters as `a` to `z`, then `aa`). Any id already in use is skipped.

A reader MUST generate ids that are not in use for the same `property` in the vault, MUST write each generated id as a text property of the new note, and SHOULD treat a property named by a rule but not declared in `properties` as a declared text property. A reader MUST report an unknown kind, an unknown key, a list entry without `property` and a repeated `property` as `invalid-declaration` and MUST ignore that rule.

A template (section 8) MAY use these tokens, which a reader that supports them replaces: `{{title}}`, `{{date}}` (`YYYY-MM-DD`), `{{time}}` (`HH:mm`), `{{id}}` (the first generated id), `{{<property>}}` for each generated id, and for a note placed under a parent, `{{parent}}` (its title), `{{parent-id}}` and `{{parent-link}}` (a wikilink to it). Other double-brace text MUST be left unchanged. A template line that contains a parent token is removed when the note has no parent.

## 9. Validation

Validation is advisory. A validator MUST report diagnostics and MUST NOT remove notes or edges from the graph. Stub targets and targets without labels are never reported as having the wrong type.

When edge types declare inverses (section 6.1), a validator MUST check endpoints, edge properties, `missing-edge` and `too-many-edges` on the canonical edges. A node's `required` and `many` rules count the canonical edges by the name they have at that node, so an edge written from the other end satisfies a required edge. A type's rule for an inverse name constrains the declared source, read from the target's type. `edge-not-allowed` MUST be checked on the edges as written, because it governs what a note may write.

A type name is **declared** when a schema note declares it under `schemas` (section 3), abstract or not. A host MAY also treat the labels it gives nodes it makes itself as declared; Typed Graph treats `Section` (a lat.md section), `CodeFile` and `CodeSymbol` (derived code nodes) and `Element` (element nodes) so. These built-in types do not count as declaring a type for the rule below. When at least one type is declared, a validator MUST report `unknown-type` for every type name that is not declared and is named by an edge type's `from` or `to` (section 6), by the targets of a type's `edges` entry (section 5.3), by an element's `type` (section 4.3), or by a note's `type` (section 2), once per note and name. The name is not dropped: an endpoint that names only unknown types accepts no typed node, and a note keeps the label. A vault that declares only edge types reports no `unknown-type`, so that an ontology of edge types can name the types of another one (0.8).

For a node with labels L1, L2, …, the **effective schema** merges the effective declarations (section 4.10) of its labels in order: the first declaration of a property wins; `elements` and `sections` are unioned by tag and by heading, and the first label that declares a tag or heading gives its whole declaration; edge rules are unioned per edge type, with targets unioned (any target if one rule allows any), `many` if any rule allows many and `required` if any rule requires it; `edges` is unrestricted only if no label declares it.

| Diagnostic | Reported when |
|---|---|
| `invalid-declaration` | a key has a value of the wrong shape (e.g. `edges: 5`) |
| `invalid-name` | an edge type name or an inverse name is not one an edge line can carry (sections 6 and 6.1; 0.7), or a type name is not a plain name (section 2.2; 0.8); reserved names are not reported |
| `unknown-kind` | a property declares an unsupported kind |
| `duplicate-declaration` | section 3.1 |
| `type-alias` | a declaration names a type by an alias (section 4.11; 0.8) |
| `frontmatter-yaml` | a note's frontmatter, or the leading `////` block of an AsciiDoc note (section 2.1), is not a valid YAML mapping; reported once per note (0.8) |
| `unknown-prefix` | section 7 |
| `unsupported-version` | section 12 |
| `unknown-key` | section 12 |
| `missing-property` | a `required` property is absent, null or empty |
| `value-not-allowed` | a property value, or an item of a list value, is not in `values` |
| `unexpected-list` | a property that is not `many` holds a list |
| `edge-not-allowed` | an outgoing edge type is not in the effective `edges` |
| `missing-edge` | a `required` edge has no edge of its type |
| `too-many-edges` | an edge that is not `many` has more than one edge of its type |
| `wrong-target-type` | the target has labels and none is an allowed target type |
| `wrong-source-type` | the source has labels and none is in the edge type's `from` |
| `missing-edge-property` | a `required` edge property is absent from the edge |
| `edge-value-not-allowed` | an edge property value is not in its `values` |
| `unknown-base-type`, `inheritance-cycle` | section 4.10 (0.7) |
| `property-conflict` | section 4.10 (0.7) |
| `abstract-type` | a written label of a note is an abstract type (0.7) |
| `unknown-type` | a type name in `from`, `to`, an edge rule's targets, an element's `type` or a note's `type` is not declared (section 9; 0.8) |
| `inverse-conflict` | an inverse name is declared as a different edge type, or two edge types share it (section 6.1; 0.7) |
| `inverse-duplicate` | an inverse name is declared as an edge type that repeats it (section 6.1; 0.7) |
| `inverse-mismatch` | the two written ends of one edge differ in a property other than `id`, or one end asserts an edge the other denies (section 6.1; 0.7); reported at the second end |
| `missing-inverse` | an edge of an inverse or symmetric type is written at one end only (section 6.1; 0.7); SHOULD |

Readers SHOULD report each diagnostic with the note path and, for edges, the line of the edge. Message text is not specified.

## 10. Multiple labels

A note with `type: [Person, Employee]` is checked against the merged schema of section 9. Aliases are replaced by their types' names first, so `type: [ADR, Decision]` has one written label. Its labels are its written labels followed by their supertypes (section 4.10), so a note of a subtype is also checked against what it inherits. The style of a node is taken attribute by attribute from the first label that supplies it.

## 11. Visualization (informative)

`visualization` is a hint for graph displays and does not affect validation. The reference implementation reads `color` (CSS color), `shape`, `icon` (a Lucide icon name) and `label` (a property shown as the node label) for types, `color` and `line` (`solid`, `dashed`, `dotted`) for edge types, and an `edges` mapping inside a type's `visualization` that styles edge types. An edge type's own `visualization` wins over a type's `visualization.edges`. Other readers MAY ignore `visualization` or read further keys.

## 12. Versioning

A schema note MAY declare `tgs: "<major>.<minor>"`. A reader implementing version M.N:

- MUST read a note that declares the same major version and a higher minor version, and MUST report each key inside a type or edge type declaration that it does not know as `unknown-key`;
- MUST report a note that declares another major version as `unsupported-version` and MUST NOT use its declarations;
- MUST read notes without `tgs` as version 0.1.

TGS 0.2 adds the `id` key (section 8.1) and the template tokens. TGS 0.3 adds AsciiDoc notes (section 2.1) and adds no schema key. TGS 0.4 adds `description` (section 4.1), `elements` and `sections` (sections 4.2 to 4.5) and document validation (section 4.8); unknown keys inside an element declaration are reported like those of a type. TGS 0.5 adds no key. It fixes how elements are declared and read: the attribute keys that have a meaning and the reserved `id` (section 4.3), the scope of nested declarations and counting per container (section 4.4), and one normal form for every shorthand (section 4.9). TGS 0.6 adds no key and changes no rule. It moves the identifiers of the specification to `https://typedgraph.org/`: the address of each version, the JSON Schema `$id`, and the `tgs:` namespace, which was `https://volland.github.io/obsigraph/ns/tgs#` in versions 0.1 to 0.5 (section 13.5). TGS 0.7 adds `is` and `abstract` (section 4.10): a node's labels include the supertypes of its written labels, and the diagnostics `unknown-base-type`, `inheritance-cycle`, `property-conflict` and `abstract-type`. It also adds `inverseEdge` to edge type declarations: inverse and symmetric edge types, canonical edges, the `inverse-conflict`, `inverse-duplicate`, `inverse-mismatch` and `missing-inverse` diagnostics (section 6.1) and the `tgs:inverseEdge` annotation (section 13.5). It reports edge type and inverse names that an edge line cannot carry as `invalid-name`, and still reads them. TGS 0.8 adds `aliases` (section 4.11), the shared namespace of type names and aliases (section 3.1), the `type-alias` diagnostic, the `tgs:alias` annotation (section 13.5), and the `frontmatter-yaml` diagnostic for unreadable frontmatter of Markdown and AsciiDoc notes (sections 1 and 9). It also adds the `unknown-type` diagnostic (section 9) for a type name that no schema declares, the kinds of names (section 2.2) with the `invalid-name` report for a type name that is not a plain name, edge line names widened to the keys of Dataview's full-line inline fields (sections 2.2 and 6), the reserved names that start with `tgs:` (section 2.2), the OWL mapping (section 14), an OWL exporter conformance level (section 15), the annotation term `tgs:edgeType` (section 14.6) and the built-in prefix `owl` (section 7). Every 0.1 note is a valid 0.2 note, every 0.2 note is a valid 0.3 note, every 0.3 note is a valid 0.4 note, every 0.4 note is a valid 0.5 note, every 0.5 note is a valid 0.6 note, every 0.6 note is a valid 0.7 note, and every 0.7 note is a valid 0.8 note, except that the JSON Schema rejects a type name no note can have (section 2.2).

Minor versions only add optional keys. A published version never changes; a draft, such as 0.8, may change until it is published.

## 13. SHACL mapping

TGS maps to the W3C Shapes Constraint Language (SHACL) so that schemas can be exchanged with RDF tools. An **exporter** writes a schema set as SHACL in Turtle. An **importer** reads SHACL into TGS declarations.

### 13.1 Types and properties

Each type becomes a `sh:NodeShape` named base IRI + type name + `Shape`:

| TGS | SHACL |
|---|---|
| type `Person` | `sh:targetClass` = the type's IRI; `sh:name "Person"` |
| property | a property shape with `sh:path` = the property's IRI and `sh:name` = its name |
| kind `text`, `number`, `boolean`, `date`, `datetime` | `sh:datatype` per section 5.2 |
| kind `link` | `sh:nodeKind sh:IRI` |
| kind `list` | `sh:datatype xsd:string` and `tgs:kind "list"`, no `sh:maxCount` |
| `required: true` | `sh:minCount 1` |
| not `many` | `sh:maxCount 1` |
| scalar `default` | `sh:defaultValue` |
| list `default` | `tgs:default` with the value as a JSON literal |
| `values` | `sh:in ( … )` |
| declaration order | `sh:order 0, 1, …` |
| `description` of a type or property | `sh:description` on its shape (0.4) |

### 13.2 Edges of a type

Each entry of a type's `edges` becomes a property shape on the type's shape:

| TGS | SHACL |
|---|---|
| edge type | `sh:path` = the edge type's IRI; `sh:name` = its name |
| one target | `sh:class` = the target type's IRI |
| several targets | `sh:or ( [ sh:class A ] [ sh:class B ] )` |
| any target | `sh:nodeKind sh:IRI` and `tgs:edge true` |
| `required: true` | `sh:minCount 1` |
| `many: false` | `sh:maxCount 1` |
| `edges` declared | `tgs:edgesClosed true` on the node shape |
| `description` | `sh:description` on the property shape (0.4) |

`sh:closed` is not used, because it would also close frontmatter properties, which are open in TGS. `tgs:edgesClosed` records the allow-list without changing what SHACL engines validate.

### 13.3 Edge types

Each edge type becomes a `sh:NodeShape` named base IRI + name + `EdgeShape` that describes the edge as an RDF reification (`rdf:Statement`):

```turtle
:worksAtEdgeShape
    a sh:NodeShape ;
    sh:name "worksAt" ;
    sh:property [ sh:path rdf:predicate ; sh:hasValue schema:worksFor ] ;
    sh:property [ sh:path rdf:subject ; sh:class :Person ] ;
    sh:property [ sh:path rdf:object ; sh:class schema:Organization ] ;
    sh:property [ sh:path :since ; sh:name "since" ; sh:datatype xsd:date ; sh:maxCount 1 ; sh:order 0 ] .
```

An edge type's `description` is the `sh:description` of its edge shape. Its inverse (section 6.1) is a `tgs:inverseEdge` blank node on the edge shape (section 13.5), and a type's edge rule for an inverse name (section 13.2) has the inverse's IRI as its `sh:path`:

```turtle
:works_atEdgeShape
    tgs:inverseEdge [
        sh:path schema:employee ;
        sh:name "has_employee" ;
        tgs:visualization "{\"line\":\"dashed\"}"
    ] .
```

 The `rdf:predicate` constraint identifies the edge type; `rdf:subject` carries `from` and `rdf:object` carries `to` (with `sh:or` for several types); the remaining property shapes are the edge's properties. The shape declares no target, so validators apply it to reified statements on request. This uses only SHACL 1.0 and the RDF reification vocabulary; a later TGS version may add RDF 1.2 reifiers.

### 13.4 Inheritance

A node shape lists only the type's own declarations, not what it inherits (section 4.10). Each direct supertype becomes a statement on the type's class, `<type IRI> rdfs:subClassOf <supertype IRI>`, in `is` order, written after the type's node shape. SHACL targets the instances of a subclass with the shapes of its superclasses, so a SHACL engine checks inherited properties without further annotation, and `sh:class` matches instances of subclasses. An abstract type has `tgs:abstract true` on its node shape.

### 13.5 Annotations

What SHACL cannot express is kept as annotations in the namespace `https://typedgraph.org/ns/tgs#`, which SHACL engines ignore. Exporters MUST write that namespace. Versions 0.1 to 0.5 named it `https://volland.github.io/obsigraph/ns/tgs#`, an address that no longer resolves; importers MUST read a term in that former namespace as the same term in the current one, so exports made under earlier versions import unchanged.

| Term | On | Value |
|---|---|---|
| `tgs:note` | node shape | path of the schema note that declared it |
| `tgs:template` | node shape | the `template` link |
| `tgs:templateBody` | node shape | the schema note body of a `schema` type |
| `tgs:visualization` | node shape | the `visualization` mapping as a JSON literal |
| `tgs:edgesClosed` | node shape | `true` when the type declares `edges` |
| `tgs:edge` | property shape | `true` for an edge entry without target types |
| `tgs:kind` | property shape | `"list"` for kind `list` |
| `tgs:default` | property shape | a non-scalar default as a JSON literal |
| `tgs:elements` | node shape | the type's `elements` as a JSON literal in the compact form of section 4.9 (0.4) |
| `tgs:sections` | node shape | the type's `sections` as a JSON literal (0.4) |
| `tgs:abstract` | node shape | `true` for an abstract type (0.7) |
| `tgs:inverseEdge` | edge shape | the edge type's inverse as a blank node: `sh:path` its IRI (its `uri` expanded, else base IRI + name), `sh:name` its name, `sh:description` and `tgs:visualization` (JSON) when declared (0.7) |
| `tgs:alias` | node shape | one alias of the type, repeated per alias in declaration order (0.8) |

### 13.6 Import

An importer MUST read:

- a node shape with `sh:targetClass` as a type named by `sh:name`, else by the local name of the class IRI;
- a property shape with `sh:datatype` (mapped back per section 5.2; integer, double and similar numeric types are `number`) or `sh:nodeKind sh:IRI` as a property;
- a property shape with `sh:class`, `sh:node` (a shape with a target class), an `sh:or` of single `sh:class` alternatives, or `tgs:edge true`, as an edge of the type; its name is `sh:name`, else the name of the edge type with that predicate, else the local name of the path;
- a node shape whose property shape on `rdf:predicate` has `sh:hasValue` as an edge type, named by `sh:name`, else by the local name of the predicate;
- an `rdfs:subClassOf` statement whose subject and object are the target classes of two node shapes as `is`, in statement order, and `tgs:abstract true` as `abstract`;
- a `tgs:inverseEdge` blank node as the edge type's inverse: its name from `sh:name` (else the local name of `sh:path`), its `uri` from `sh:path` by the rule below, its `description` and `visualization`; a plain string `tgs:inverseEdge` as the inverse name alone;
- `sh:minCount` ≥ 1 as `required`, the absence of `sh:maxCount 1` as `many`, and the annotations of 13.5, in the current or the former namespace;
- a `uri` whenever an IRI differs from the base IRI + name, written as a CURIE when a prefix matches.

An importer MUST report, and otherwise skip, every construct outside this subset, including `sh:closed`, `sh:pattern`, `sh:minLength`, `sh:qualifiedValueShape`, `sh:sparql`, `sh:and`, `sh:xone`, `sh:not`, property paths other than a single IRI, unknown datatypes (read as `text`), `sh:maxCount` greater than 1 (read as many) and node shapes without a target class. It MUST import the rest of each shape.

An importer that writes notes SHOULD write one note per type by default (or group types by `tgs:note`), MUST replace only the `schema`, `schemas`, `edgeTypes` and `prefixes` keys of an existing note, MUST NOT delete notes, and SHOULD refuse to rewrite a note that declares types missing from the import unless the user asks. A note that declares several types has no template body, so an importer that groups types into one note SHOULD report each `tgs:templateBody` it cannot keep.

### 13.7 Round trip

For schemas written in TGS, export followed by import MUST reproduce the same types, edge types, properties, edges, identifiers, templates, visualization, descriptions, elements, sections, supertypes, abstract flags, inverse names and aliases. Exporting the result again yields the same RDF graph; the reference implementation produces byte-identical Turtle.

## 14. OWL mapping

TGS exports to the W3C Web Ontology Language (OWL 2) so that reasoners, ontology editors and knowledge-graph tools can load what the types and relations of a vault mean. An **OWL exporter** writes a schema set as one OWL 2 ontology in Turtle. An **OWL importer** reads an ontology back into schema declarations (section 14.8), so that an exported ontology round-trips (section 14.9) and an ontology written in another tool can seed a vault's schemas. Validation stays with section 9, and SHACL (section 13) stays the format that round-trips every key.

The two mappings describe the same schema in different ways. SHACL says what a valid note looks like and is checked under the closed-world assumption: a missing required value is reported. OWL says what the terms mean and is read under the open-world assumption: from the same missing value a reasoner infers that the value exists but is unknown. Every rule below is faithful to TGS for notes that pass validation. On notes that fail it, OWL draws inferences where SHACL reports.

### 14.1 Ontology and identifiers

An exporter MUST use the identifiers of section 7, so that a SHACL export and an OWL export of one schema set name the same classes and properties. The ontology is `owl:Ontology` with `owl:versionInfo "TGS <version>"`. Its IRI is the base IRI without a trailing `#` or `:`, so the base `https://example.org/people#` gives the ontology `<https://example.org/people>` and the default base `urn:tgs:` gives `<urn:tgs>`; a base that ends in `/` is the ontology IRI as it is. An exporter MAY let users give another ontology IRI, and MAY let them give a version IRI, which it then writes as `owl:versionIRI`; without one it writes none. An exporter MAY give it an `rdfs:label`, such as the name of the schema folder. Every class and property whose IRI starts with the base IRI has `rdfs:isDefinedBy` set to the ontology. A term outside the base IRI (`schema:Person`) is described but not defined by the ontology.

The output MUST be in OWL 2 DL:

- every IRI is declared exactly once, as `owl:Class`, `owl:ObjectProperty`, `owl:DatatypeProperty` or `owl:AnnotationProperty`;
- every `tgs:` term the export uses is declared `owl:AnnotationProperty`, so reasoners ignore it;
- no term of the `rdf:`, `rdfs:`, `owl:` or `sh:` vocabularies is declared or used as a class or property of the schema;
- cardinalities are literals of type `xsd:nonNegativeInteger`.

When one IRI would get two roles, for example a property name that is both a frontmatter property and an edge property, the exporter MUST keep one role in the order class, object property, datatype property, annotation property. It MUST NOT write the axioms of the role it drops, and it MUST report `owl-property-conflict` (section 14.7).

### 14.2 Types

| TGS | OWL | SHACL (section 13) |
|---|---|---|
| type `Person` | `:Person a owl:Class` | a node shape with `sh:targetClass :Person` |
| type name | `rdfs:label` | `sh:name` |
| `description` | `rdfs:comment` | `sh:description` |
| a type named only as a target or endpoint (`to: Team`) | `owl:Class` with `rdfs:label` | `sh:class` only |
| schema note, `template`, template body, `visualization`, `sections`, `elements` | the annotations of section 13.5 on the class | the same annotations on the node shape |
| `is: Agent` (section 4.10) | `:Person rdfs:subClassOf :Agent` | `rdfs:subClassOf` on the node shape (section 13.4) |
| `abstract: true` | `tgs:abstract true`; `owl-abstract` | `tgs:abstract true` |
| `aliases` (section 4.11) | one `tgs:alias` literal per alias | the same |

A subclass axiom carries the supertype's restrictions to the subtype, so an exporter MUST write the restrictions of sections 14.3 and 14.5 for a type's own declarations only, not for the declarations it inherits. OWL cannot say that a class has no direct instances, so `abstract` is an annotation and is reported.

An exporter MUST NOT write `owl:disjointWith` or `owl:disjointUnionOf`. A note can carry several types (section 10), and disjoint classes would make such a note inconsistent.

### 14.3 Properties

A SHACL property shape belongs to one node shape. An OWL property is a global term, so an exporter MUST write one property per property IRI. That property merges every type that declares it:

| TGS | OWL |
|---|---|
| kind `text`, `number`, `boolean`, `date`, `datetime`, `list` | `owl:DatatypeProperty` with `rdfs:range` the XSD datatype of section 5.2 |
| kind `link` | `owl:ObjectProperty` with no range and `tgs:kind "link"` |
| kind `list` (every declaration) | also `tgs:kind "list"` |
| declared by types `A` and `B` | `rdfs:domain [ a owl:Class ; owl:unionOf ( :A :B ) ]`; `rdfs:domain :A` for one type |
| declarations with different datatypes | no `rdfs:range`; each declaring class restricts it to its own datatype (below) |
| name, `description` | `rdfs:label`, `rdfs:comment` (one per distinct value) |

Constraints are type-local in TGS, so they become restrictions on the class of the declaring type, `:A rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; … ]`, and not global axioms such as `owl:FunctionalProperty`:

| TGS on type `A` | Restriction on `:A` | SHACL |
|---|---|---|
| `required: true` | `owl:minCardinality 1` | `sh:minCount 1` |
| not `many` | `owl:maxCardinality 1` | `sh:maxCount 1` |
| a datatype that differs from another type's | `owl:allValuesFrom` the XSD datatype | `sh:datatype` |
| `values` of a datatype property | `owl:allValuesFrom [ a rdfs:Datatype ; owl:oneOf ( … ) ]` | `sh:in ( … )` |
| `values` of a `link` property | not exported; `owl-link-values` | `sh:in ( … )` |
| `default` | not exported; `owl-default` | `sh:defaultValue` or `tgs:default` |

### 14.4 Edge types

| TGS | OWL | SHACL (section 13.3) |
|---|---|---|
| edge type `worksAt` | `owl:ObjectProperty` | an edge shape over `rdf:Statement` with `rdf:predicate sh:hasValue :worksAt` |
| `from` | `rdfs:domain`, a union for several types | `sh:class` on `rdf:subject` |
| `to` | `rdfs:range`, a union for several types | `sh:class` on `rdf:object` |
| name, `description` | `rdfs:label`, `rdfs:comment` | `sh:name`, `sh:description` |
| schema note, `visualization` | `tgs:note`, `tgs:visualization` | the same |

`rdfs:domain` and `rdfs:range` are inference rules. An edge from a note that is not a `from` type makes a reasoner infer that the note has that type. It does not report the edge. An edge named in a type's `edges` without an edge type declaration is an `owl:ObjectProperty` with no domain or range.

A named inverse (section 6.1) is a second `owl:ObjectProperty` with `owl:inverseOf` the edge type, at the IRI the SHACL export uses for it: the inverse's `uri`, else the base IRI plus its name. It has the inverse's name and `description` as `rdfs:label` and `rdfs:comment`, and its `visualization` as `tgs:visualization`. An edge type that is its own inverse is also `owl:SymmetricProperty` and has no `owl:inverseOf`. A reasoner then infers the edge from either end, as section 6.1 reads it.

### 14.5 Edges of a type

Each entry of a type's `edges` becomes restrictions on the class of that type, so a target that holds for one source type does not become a global range:

| Entry on type `A` | Restriction on `:A` | SHACL (section 13.2) |
|---|---|---|
| target types | `owl:allValuesFrom` the target class, or a union for several | `sh:class` or `sh:or` |
| any target, with no other restriction | `owl:allValuesFrom owl:Thing` | `sh:nodeKind sh:IRI ; tgs:edge true` |
| `required: true` with target types | `owl:someValuesFrom` the same class expression | `sh:minCount 1` |
| `required: true`, any target | `owl:minCardinality 1` | `sh:minCount 1` |
| `many: false` | `owl:maxCardinality 1` | `sh:maxCount 1` |
| `edges` declared | `tgs:edgesClosed true` on the class; `owl-closed-edges` | `tgs:edgesClosed true` on the node shape |

The `description` of an entry annotates the axiom of its first restriction, `[] a owl:Axiom ; owl:annotatedSource :A ; owl:annotatedProperty rdfs:subClassOf ; owl:annotatedTarget _:r ; rdfs:comment "…"`, where `_:r` is that restriction. An entry that constrains nothing still gets the restriction `owl:allValuesFrom owl:Thing`, which holds for every class, so that the entry has an axiom to annotate and an importer reads it back.

The allow-list of a type is not written as `owl:maxCardinality 0` for the other edge types. Under the open-world assumption one stray edge would make the whole ontology inconsistent, and edges that no schema declares would still be allowed.

### 14.6 Edge properties

OWL has no properties on a property assertion. The reification shape SHACL uses (section 13.3) is not available here, because `rdf:Statement`, `rdf:subject` and `rdf:object` are reserved in OWL 2 DL. Each edge property is therefore an `owl:AnnotationProperty`, which is how OWL 2 annotates an assertion through `owl:Axiom`:

| TGS | OWL |
|---|---|
| property of edge type `worksAt` | `owl:AnnotationProperty` with `tgs:edgeType :worksAt` (one per edge type) |
| kind other than `link` | `rdfs:range` the XSD datatype of section 5.2, which carries no OWL semantics |
| kind `list` or `link` | also `tgs:kind "list"` or `tgs:kind "link"` |
| name, `description` | `rdfs:label`, `rdfs:comment` |
| `required`, `values` | not exported; `owl-edge-property-constraint` |
| `default` | not exported; `owl-default` |

### 14.7 Loss report

An exporter MUST report what it does not express in OWL. Each loss has a code, a subject (a type name, `Type.property`, `EdgeType.property` or a compact IRI) and a message:

| Code | Reported for |
|---|---|
| `owl-abstract` | a type declared `abstract: true` |
| `owl-closed-edges` | a type that declares `edges` |
| `owl-default` | a property or edge property with a `default` |
| `owl-edge-property-constraint` | `required` or `values` on an edge property |
| `owl-foreign-term` | a class or property IRI outside the base IRI, because the ontology makes statements about another vocabulary |
| `owl-link-values` | `values` on a `link` property |
| `owl-property-conflict` | an IRI with two roles (section 14.1) |

The report does not change the ontology. An exporter SHOULD produce byte-identical output for the same schema set. The reference implementation orders declarations by IRI and restrictions by declaration order.

### 14.8 Import

An importer reads an OWL 2 ontology in Turtle by reversing sections 14.2 to 14.6, and also reads the global axioms that ontologies written in other tools use instead of restrictions.

Each named term has the role it is declared with (`owl:Class` or `rdfs:Class`, `owl:ObjectProperty`, `owl:DatatypeProperty`, `owl:AnnotationProperty`); a term declared in two roles keeps the first in the order of section 14.1 and is reported. A term is named by its one `rdfs:label` without a language tag, else by the local name of its IRI, and gets a `uri` when its IRI differs from the base IRI plus that name, as in section 13.6. Terms of the `rdf:`, `rdfs:`, `owl:`, `xsd:`, `sh:` and `tgs:` vocabularies are never schema terms.

An ontology in which any term has `tgs:note` was written by an exporter. In it a class is a type when it has `tgs:note` or any statement other than its declaration, `rdfs:label` and `rdfs:isDefinedBy`; the other classes are only targets and endpoints. In any other ontology every class is a type. An importer MUST read:

| OWL | TGS |
|---|---|
| a class | a type; `rdfs:comment` as `description`, the annotations of section 13.5 as in SHACL |
| `rdfs:subClassOf` a named class other than `owl:Thing` | `is` |
| `owl:DatatypeProperty`, or `owl:ObjectProperty` with `tgs:kind "link"` | a property of every type in its `rdfs:domain` (a class or a union) and of every type that restricts it |
| `rdfs:range` of a datatype property, `owl:allValuesFrom` a datatype on a class | the kind of section 5.2 (`owl:real` and `owl:rational` are `number`, `rdfs:Literal` is `text`); `tgs:kind "list"` makes it `list` |
| `owl:FunctionalProperty` | single (not `many`) on every type that declares it |
| any other `owl:ObjectProperty` that has `tgs:note` (exported) or a domain, range, comment, edge property or `owl:SymmetricProperty` (other ontologies), or is the declared end of `owl:inverseOf` | an edge type; `rdfs:domain` as `from`, `rdfs:range` as `to` |
| `owl:inverseOf` between two object properties | the edge type with `tgs:note`, else the object of the statement, keeps the declaration; the other is its `inverseEdge`, with its own `uri`, `description` and `visualization` |
| `owl:SymmetricProperty` | `inverseEdge` equal to the edge type's name |
| `owl:AnnotationProperty` with `tgs:edgeType` | a property of each named edge type, its kind from `rdfs:range` and `tgs:kind` |
| on class `A`, a restriction on a property: `owl:minCardinality 1`, `owl:maxCardinality 1`, `owl:cardinality 1`, `owl:allValuesFrom [ owl:oneOf ( … ) ]` | `required`, single, both, `values` of that property on `A` |
| on class `A`, a restriction on an edge: `owl:allValuesFrom` a class or union (`owl:Thing` for any target), `owl:someValuesFrom`, `owl:minCardinality 1`, `owl:maxCardinality 1` | an entry of `A`'s `edges` with those targets, `required`, single; an `owl:Axiom` comment on the restriction as its `description` |
| `tgs:edgesClosed true` | `edges` declared, even when empty |

A type whose class restricts edges but has no `tgs:edgesClosed` declares `edges` all the same, because TGS cannot constrain some edges of a type and leave the others open; the entries then also list, with any target, every edge type whose domain names the type, and the importer reports `owl-open-edges`. `owl:someValuesFrom` alone makes an edge required with any target, and is reported unless the edge type's range names the same classes.

An importer MUST report, and otherwise skip, everything else, and MUST import the rest of the ontology. Each loss has a code, a subject and a message:

| Code | Reported for |
|---|---|
| `owl-ambiguous-description` | a term with several `rdfs:comment`s; the first is kept |
| `owl-invalid-annotation` | a `tgs:` annotation whose JSON does not parse |
| `owl-inverse-declaration` | an inverse name with its own domain, range, schema note or edge properties that do not repeat the edge type's, or a second inverse |
| `owl-name-conflict` | two classes, or two properties of one type, with one name |
| `owl-open-edges` | edge restrictions on a class without `tgs:edgesClosed` |
| `owl-role-conflict` | a term declared in two roles |
| `owl-some-values` | `owl:someValuesFrom` whose classes are not kept as targets |
| `owl-unknown-datatype` | a datatype outside section 5.2 or this section, or a datatype property without a range, read as `text` |
| `owl-unplaced-property` | a property that no type declares, because it has no domain and no restriction names it |
| `owl-unsupported` | any other construct, such as `owl:equivalentClass`, disjointness, property characteristics other than functional and symmetric, `rdfs:subPropertyOf`, qualified or other cardinalities, `owl:hasValue`, class expressions other than unions, general class axioms, individuals, `owl:imports` and unknown annotations |

Notes are written as in section 13.6. An importer reads Turtle; other OWL syntaxes are out of scope.

### 14.9 Round trip

For schemas written in TGS, OWL export followed by import MUST reproduce the same types, edge types, properties, edges, identifiers, templates, visualization, elements, sections, supertypes, abstract flags, inverse names and aliases, except what the export reported as lost (section 14.7) and the `description` of a property that several types declare with different descriptions, which OWL merges into one property. A property description that only one type declares is given to every type that declares the property. Exporting the result again yields the same ontology; the reference implementation produces byte-identical Turtle.

## 15. Conformance

| Level | Requirements |
|---|---|
| **Reader** | sections 2.2, 3 to 8 and 12: reads every key, applies defaults, expands identifiers, reports declaration diagnostics; a reader that reads `.adoc` notes also implements section 2.1 |
| **Validator** | Reader, plus section 9 |
| **SHACL exchanger** | Validator, plus section 13 |
| **Document validator** | Validator, plus sections 4.2 to 4.6 and 4.8 |
| **OWL exporter** | Reader, plus sections 14.1 to 14.7 |
| **OWL importer** | Reader, plus sections 14.8 and 14.9 |

The `examples/` folder next to this document contains conformance cases. Each case has a `vault/` folder (schema folder `Types/`, base IRI `urn:tgs:`) and an `expected.json` with:

- `types` and `edgeTypes`: the declarations a reader must produce, with defaults applied and identifiers expanded to IRIs;
- `diagnostics`: what a validator must report, each as `path`, `line` (the 1-based line of the edge, or null for a note-level diagnostic) and `diagnostic` (a name from section 4.8 or 9), in any order;
- `invalidAgainstJsonSchema`: the schema notes that must fail the JSON Schema of section 16.

SHACL cases also have a `shapes.ttl` that an exporter's output must be isomorphic to. Cases with an `ontology.ttl` hold the ontology an OWL exporter's output must be isomorphic to (base IRI `urn:tgs:`, so ontology IRI `urn:tgs`, and no ontology label).

## 16. JSON Schema

`tgs.schema.json` (JSON Schema draft 2020-12) validates the TGS keys of a schema note's frontmatter. It is strict about TGS 0.8 keys and leaves `visualization` and all non-TGS keys open. Notes declaring a newer minor version may not validate against it.

## 17. References

- W3C, *Shapes Constraint Language (SHACL)*, https://www.w3.org/TR/shacl/
- W3C, *OWL 2 Web Ontology Language: Structural Specification and Functional-Style Syntax*, https://www.w3.org/TR/owl2-syntax/
- W3C, *OWL 2 Web Ontology Language: Mapping to RDF Graphs*, https://www.w3.org/TR/owl2-mapping-to-rdf/
- W3C, *RDF 1.1 Turtle*, https://www.w3.org/TR/turtle/
- W3C, *RDF 1.1 Concepts*, reification vocabulary, https://www.w3.org/TR/rdf11-mt/#reification
- *Schema.org*, https://schema.org/
- JSON Schema 2020-12, https://json-schema.org/draft/2020-12
- RFC 2119, *Key words for use in RFCs to Indicate Requirement Levels*
