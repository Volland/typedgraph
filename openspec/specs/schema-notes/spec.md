# schema-notes Specification

## Purpose
Defines optional schema notes that declare a type's properties, defaults, allowed edge types and template, and the command that creates a note from a type, so vault structure can be typed without making the graph depend on it.

## Requirements

### Requirement: Schema notes are discovered by location
The system SHALL treat each markdown note directly in the configured schema folder (default `Types/`) as a schema note, and SHALL work normally when no schema notes exist. A schema note SHALL declare the type named by its title under `schema:`, any number of types under `schemas:` (a mapping from type name to schema), edge types under `edgeTypes:`, or any combination of these, so one note can describe a single type or a whole subgraph.

#### Scenario: Schema found for a type
- **WHEN** the note `Types/Person.md` declares `schema:` and a note has `type: Person`
- **THEN** the schema for `Person` is available for that note

#### Scenario: Several types in one note
- **WHEN** `Types/People and Orgs.md` declares `schemas:` with keys `Person` and `Company`
- **THEN** schemas for both `Person` and `Company` are available and no type named `People and Orgs` exists

#### Scenario: Both forms in one note
- **WHEN** `Types/Person.md` declares `schema:` and also `schemas:` with key `Address`
- **THEN** schemas for both `Person` and `Address` are available

#### Scenario: Notes outside the folder are ignored
- **WHEN** a note in `Types/archive/` or outside `Types/` declares `schemas:`
- **THEN** none of its types are read as schemas

#### Scenario: No schemas present
- **WHEN** the schema folder is missing or empty
- **THEN** the graph builds and queries run exactly as without the feature and no diagnostics are raised

### Requirement: Property declarations
The system SHALL read for each type its properties, each with a name, a kind (text, number, boolean, date, datetime, link or list), an optional default value, a required flag, a `many` flag (default false) marking a list value, an optional `values` list of allowed values, and an optional `uri`. A property MAY be written as a kind shorthand (`born: date`), a mapping, or an entry in a list.

#### Scenario: Declared property with default
- **WHEN** `Types/Person.md` declares property `status` of kind text with default `active`
- **THEN** the schema for `Person` lists `status` with default `active`, required false and many false

#### Scenario: Enum and list attributes read
- **WHEN** a property declares `{kind: text, values: [active, alumni], many: true}`
- **THEN** the schema lists that property with those allowed values and many true

#### Scenario: Unknown kind
- **WHEN** a property declares a kind that is not supported
- **THEN** the property is treated as text and a diagnostic names the schema note and the property

### Requirement: Allowed edge types
The system SHALL read an optional `edges` declaration per type, either as a list of edge type names or as a mapping from edge type name to a target type name or to `{target, many, required}`, and SHALL report an edge whose source node has that type and whose edge type is not declared. Edge entries SHALL default to many true and required false; a list entry or an entry without a target accepts any target.

#### Scenario: Disallowed edge type reported
- **WHEN** `Person` allows only `knows` and `worksAt` and a Person note contains `owns:: [[Car]]`
- **THEN** a diagnostic points at that edge stating `owns` is not allowed for `Person`

#### Scenario: Map form with target
- **WHEN** `Person` declares `edges: {worksAt: Company}`
- **THEN** `worksAt` is allowed for `Person` with target type `Company`

#### Scenario: No list means unrestricted
- **WHEN** a schema declares no `edges`
- **THEN** every edge type is accepted for that type

### Requirement: Required property validation
The system SHALL report a diagnostic for a note whose type declares a property as required and whose frontmatter lacks it, and SHALL NOT exclude the note from the graph.

#### Scenario: Missing required property
- **WHEN** `Person` requires `born` and a Person note has no `born`
- **THEN** a diagnostic names the note and `born`, and the note is still a node in the graph

### Requirement: Create a note from a type
The system SHALL provide a command that asks for a type and a title and creates a note whose frontmatter contains `type` and every declared default, followed by the type's template. The template SHALL be the note named by the type's `template` link when present, otherwise the body of a `schema:` note, otherwise a template generated from the schema.

#### Scenario: Template applied
- **WHEN** the user creates a note titled `Alice` from the type `Person` whose schema defaults `status` to `active` and whose template body has a `## Notes` heading
- **THEN** the new note has `type: Person`, `status: active` and a `## Notes` heading

#### Scenario: Template note used
- **WHEN** `Person` declares `template: "[[Templates/Person]]"` and that note exists
- **THEN** the new note's body is the body of `Templates/Person`

#### Scenario: Template generated from schema
- **WHEN** `Company` is declared under `schemas:` with properties `name` and `founded`, edge `employs: Person`, and no template link
- **THEN** the new note's frontmatter has `type: Company` and keys `name` and `founded` (empty unless defaulted), and its body has one placeholder line for `employs` that does not produce an edge until a target is filled in

#### Scenario: Existing note is never overwritten
- **WHEN** a note with the requested title already exists
- **THEN** the command reports the conflict and leaves the existing note unchanged

### Requirement: Schema changes take effect live
The system SHALL re-read a schema when its note changes, and SHALL update diagnostics for affected notes in the same vault index update that processes the change, without reopening the vault or restarting the plugin.

#### Scenario: Required flag added
- **WHEN** the user marks `born` as required in `Types/Person.md`
- **THEN** after the index processes that change, Person notes without `born` have a diagnostic, with no restart

### Requirement: Duplicate type declarations
The system SHALL report a diagnostic naming both notes when the same type or edge type is declared in more than one place, and SHALL use the declaration from the note whose path sorts first.

#### Scenario: Type declared twice
- **WHEN** `Types/A.md` and `Types/B.md` both declare `Person` under `schemas:`
- **THEN** the schema from `Types/A.md` is used and a diagnostic names both notes

### Requirement: Type aliases
The system SHALL read a type's `aliases` key as one name or a list of names, other than the type's own name, and SHALL accept each alias wherever a note names its type in `type:` (or `types:`), so notes of that type may use either the primary name or an alias. The system SHALL treat a note typed with an alias exactly as a note typed with the primary name.

#### Scenario: Single alias
- **WHEN** `Types/Decision.md` declares `schema: {aliases: ADR, properties: {status: {required: true}}}` and a note has `type: ADR` and no `status`
- **THEN** the note is validated as a `Decision` and a missing-property diagnostic names `status`

#### Scenario: List of aliases
- **WHEN** a schema note declares `schemas: {Decision: {aliases: [ADR, Choice]}}`
- **THEN** notes typed `ADR` or `Choice` are both validated as `Decision`

#### Scenario: Alias equal to the type's name
- **WHEN** a type `Decision` declares `aliases: [Decision]`
- **THEN** the alias is ignored and an invalid-declaration diagnostic names it

### Requirement: Type alias conflicts
The system SHALL treat type names and aliases as one namespace in which declared type names win. An alias equal to the name of a declared type SHALL be dropped from its type, wherever either is declared. When two types declare the same alias, the system SHALL use the alias from the note whose path sorts first (then the first in declaration order within a note). Each dropped alias SHALL be reported as a `duplicate-declaration` diagnostic naming both notes; the type that declared it keeps its other aliases.

#### Scenario: Alias clashes with a type
- **WHEN** `Types/A.md` declares type `Decision` with `aliases: ADR` and `Types/B.md` declares a type `ADR`
- **THEN** the type `ADR` is used, `ADR` is not an alias of `Decision`, and a diagnostic at `Types/A.md` names both notes

#### Scenario: Alias declared by two types
- **WHEN** `Types/A.md` declares `Decision` with `aliases: Choice` and `Types/B.md` declares `Option` with `aliases: Choice`
- **THEN** `Choice` is an alias of `Decision` only, `Option` keeps its other aliases, and a diagnostic names both notes

### Requirement: Aliases in type references
The system SHALL resolve an alias used where a declaration names a type (a type's `is`, the targets of a type's edges, an edge type's `from` and `to`, and an element's `type`) to the primary name before inheritance is resolved, and SHALL report a `type-alias` warning at each such use recommending the primary name.

#### Scenario: Edge target written as an alias
- **WHEN** `Decision` declares `aliases: ADR` and another type declares `edges: {supersedes: ADR}`
- **THEN** the edge's target type is `Decision` and a type-alias warning recommends `Decision`

#### Scenario: Supertype written as an alias
- **WHEN** `Party` declares `aliases: LegalEntity` and `Person` declares `is: LegalEntity`
- **THEN** `Person` inherits from `Party`, its supertypes are `Party`, and a type-alias warning recommends `Party`

### Requirement: Edge type declarations
The system SHALL read edge types declared under `edgeTypes:` as a mapping from edge type name to `{from, to, properties, uri, visualization}`, where `from` and `to` are a type name or list of type names and `properties` uses the same declaration rules as node properties.

#### Scenario: Edge type with properties
- **WHEN** a schema note declares `edgeTypes: {worksAt: {from: Person, to: Company, properties: {since: date, role: {kind: text, required: true}}}}`
- **THEN** the edge type `worksAt` is available with those endpoints and properties

### Requirement: Edge property validation
The system SHALL report, at the edge's line, a declared required edge property missing from the edge's property block and a property value outside its declared `values`; undeclared edge properties SHALL be accepted.

#### Scenario: Missing required edge property
- **WHEN** `worksAt` requires `role` and a note contains `worksAt:: [[Acme]] {since: 2020}`
- **THEN** a diagnostic at that line names `role` and the edge stays in the graph

#### Scenario: Extra edge property accepted
- **WHEN** a `worksAt` edge carries an undeclared property `note`
- **THEN** no diagnostic is raised for it

### Requirement: Edge endpoint validation
The system SHALL report an edge whose typed target note has none of the target types declared for it (by the source type's `edges` entry, else by the edge type's `to`), and an edge whose source has none of the edge type's `from` types. Stub targets and untyped notes SHALL NOT be reported.

#### Scenario: Wrong target type
- **WHEN** `Person` declares `worksAt: Company` and a Person note has `worksAt:: [[Bob]]` where `Bob` has `type: Person`
- **THEN** a diagnostic at that line states `worksAt` expects `Company`

#### Scenario: Stub target not reported
- **WHEN** the target of a `worksAt` edge does not exist as a note
- **THEN** no endpoint diagnostic is raised

### Requirement: Value and cardinality validation
The system SHALL report a property value outside its declared `values`, a list value for a property that is not `many`, and a node lacking an outgoing edge whose entry is `required`, or having more than one where the entry is not `many`.

#### Scenario: Value outside enum
- **WHEN** `status` allows `active` and `alumni` and a note has `status: retired`
- **THEN** a diagnostic names the note, `status` and the allowed values

#### Scenario: Required edge missing
- **WHEN** `Person` declares `worksAt: {target: Company, required: true}` and a Person note has no `worksAt` edge
- **THEN** a diagnostic names the note and `worksAt`

### Requirement: Identifiers
The system SHALL accept an optional `uri` on types, properties and edge types as a full IRI or a CURIE, SHALL know the prefixes `rdf`, `rdfs`, `xsd`, `sh`, `owl`, `schema`, `foaf` and `tgs`, SHALL read additional prefixes from a top-level `prefixes:` mapping in any schema note, and SHALL report a CURIE whose prefix is unknown.

#### Scenario: CURIE expanded
- **WHEN** `Company` declares `uri: schema:Organization`
- **THEN** its identifier is `https://schema.org/Organization`

#### Scenario: Built-in owl prefix
- **WHEN** `Entity` declares `uri: owl:Thing` and no schema note declares prefix `owl`
- **THEN** its identifier is `http://www.w3.org/2002/07/owl#Thing` and no diagnostic is reported

#### Scenario: Unknown prefix
- **WHEN** a type declares `uri: ex:Thing` and no schema note defines prefix `ex`
- **THEN** a diagnostic names the type and the prefix

### Requirement: Multi-label validation
The system SHALL validate a note with several types against the merge of their schemas: the first declaration of a property wins, allowed edge types are the union of all types' edges, the targets of an edge type are the union of its targets, any-target wins over a target list, and `many` and `required` hold when any type sets them.

#### Scenario: Edges from both types allowed
- **WHEN** a note has `type: [Person, Employee]`, `Person` allows only `knows` and `Employee` allows only `works_at`
- **THEN** the note's `knows` and `works_at` edges produce no diagnostic

#### Scenario: Required from one type
- **WHEN** `Employee` requires `employer` and a note typed `[Person, Employee]` lacks it
- **THEN** the note is reported as missing `employer`

### Requirement: Malformed declarations reported
The system SHALL report a malformed declaration (a `schema` that is not a mapping, `edges` that is neither a list nor a mapping, invalid `from` or `to`, a non-string `uri` or `template`, an invalid prefix IRI) as a diagnostic naming the schema note and the key, and SHALL ignore only the malformed part.

#### Scenario: Bad edges value
- **WHEN** `Types/Person.md` declares `edges: 5` and a valid `properties` block
- **THEN** a diagnostic names `Types/Person.md` and `edges`, and the declared properties still validate Person notes

### Requirement: Schema folder from the project config
The Obsidian plugin SHALL offer a "Sync settings with .tg/config.json" setting beside its schema folder. The plugin SHALL hold `.tg/config.json` under Obsidian's external change monitoring while it runs (as a user of the `TExternalFile` that `Vault.getFileByPath` returns, released when it unloads), because the file's `roles` are read whether or not the setting is on. While the setting is on, the plugin SHALL adopt the folder named by `schemaFolder` in it when settings load and on each vault `modify` event for the file, and SHALL write its schema folder setting into that file when the setting changes, keeping the file's other keys, creating the file when absent, and leaving a file that is not a JSON object untouched. A new configuration (no saved plugin data) SHALL start with the setting on when the vault has a `.tg/config.json`, and off otherwise; a saved configuration without the setting SHALL keep it off. Turning it on SHALL adopt the file's folder when it names one, and write the setting's otherwise.

The same sync SHALL cover "Frontmatter links as edges" as `parser.frontmatterEdges`: the plugin SHALL adopt a value the file names, and SHALL write the setting into the file when the file names the key or the setting differs from the default (off), so a file is not filled with defaults. Adopting a value that changes the setting SHALL re-index the vault. The inverse edge settings placement, heading, property source of truth and deletions SHALL be synced the same way as `placement`, `heading`, `propertyWinner` and `deletionWinner` in `sync.inverseEdges`, with defaults `heading`, `Relations`, `declared` and `keep`; "Write inverse edges on save" SHALL NOT be synced.

#### Scenario: New configuration
- **WHEN** the plugin loads in a vault whose `.tg/config.json` holds `{"schemaFolder": "Ontology"}` and no plugin data is saved
- **THEN** the setting is on and the schema folder is `Ontology/`; in a vault without the file it is off and the folder is `Types/`

#### Scenario: Two-way sync
- **WHEN** sync is on and the schema folder setting becomes `Schemas`, then the file is edited outside Obsidian to name `Ontology`
- **THEN** the file gains `"schemaFolder": "Schemas"` with its `notes` kept, and on the file's `modify` event the setting becomes `Ontology/`; the event for the plugin's own write changes nothing

#### Scenario: Parser options synced
- **WHEN** sync is on, the file names no `parser`, and "Frontmatter links as edges" is turned on, then the file is edited to `"frontmatterEdges": false`
- **THEN** the file gains `"parser": {"frontmatterEdges": true}`, and on the file's `modify` event the setting turns off and the vault is re-indexed; with the setting off and no key in the file, nothing is written for it

#### Scenario: Inverse edge options synced
- **WHEN** sync is on, the file holds `{"sync": {"inverseEdges": {"heading": "Links"}}}`, and the placement setting becomes "Frontmatter"
- **THEN** the inverse edge heading becomes `Links`, the file gains `"placement": "frontmatter"` beside the heading, and the property and deletion settings, at their defaults, are not written

### Requirement: Type inheritance
A type SHALL be able to name the types it is a kind of with `is`, a type name or a list. Any declared type, abstract or concrete, SHALL be usable as a supertype. Its effective declaration SHALL add what it inherits from each direct supertype, in `is` order and with what that supertype inherits:
- properties it does not declare itself;
- edges, elements and sections, merged as for a node with the type and its supertypes as labels;
- visualization, attribute by attribute;
- `template` and `id` when it has none of its own.

`uri` and `description` SHALL NOT be inherited. An inherited template link SHALL resolve from the schema note that declares it, and an inherited template body SHALL be that note's body.

#### Scenario: Inherited property
- **WHEN** `LegalEntity` is abstract with a required `name`, and `Person` declares `is: [LegalEntity]` and `email`
- **THEN** `Person` has the properties `email` and `name`, `name` is required, and `Person`'s supertypes are `[LegalEntity]`

#### Scenario: Own declaration wins
- **WHEN** `Company` inherits `name` and redeclares it as text with a default
- **THEN** `Company`'s `name` is its own declaration, and no diagnostic is reported

#### Scenario: Concrete supertype
- **WHEN** `Person` is a concrete type with a required `name`, and `Employee` declares `is: Person` and `employer`
- **THEN** no diagnostic is reported, `Employee` has the properties `employer` and `name`, notes written as `Person` stay valid, and both types are offered for a new note

#### Scenario: Template and ids inherited
- **WHEN** an abstract type declares a template link and `id: uuid`, and a subtype declares neither
- **THEN** the subtype uses that template, resolved from the supertype's note, and generates a uuid

### Requirement: Inheritance diagnostics
A reader SHALL report these as errors and SHALL ignore the supertype each one names:
- `unknown-base-type`: `is` names a type that is not declared.
- `inheritance-cycle`: `is` names the type itself, or a type that inherits from it.

A reader SHALL also report `property-conflict` when two supertypes, or a type and a supertype, declare the same property with different kinds. The type's own declaration, or else the first supertype's, SHALL win.

#### Scenario: Conflicting kinds
- **WHEN** `Vehicle` is `[Asset, Valued]`, and `Asset` declares `value: number` while `Valued` declares `value: text`
- **THEN** a `property-conflict` naming both supertypes is reported, and `Vehicle`'s `value` is a number

#### Scenario: Supertype not usable
- **WHEN** a type names an undeclared type, or a type that inherits from it
- **THEN** `unknown-base-type` or `inheritance-cycle` is reported, and that supertype adds nothing

### Requirement: Base type queries
A node's labels SHALL be its written labels followed by the supertypes of each. A host SHALL apply the hierarchy whenever a schema note changes. Edge type endpoints and edge rule targets that name a supertype SHALL accept nodes of its subtypes.

#### Scenario: Query on a base type
- **WHEN** `Alice` is a `Person`, `Acme` is a `Company`, and both own a patent
- **THEN** `MATCH (a:LegalEntity)-[:owns]->(p:Patent)` returns both

#### Scenario: Query on a concrete supertype
- **WHEN** `Ann` is written as `Person`, `Ben` as `Employee`, and `Employee` is `Person`
- **THEN** `MATCH (p:Person)` returns both, and `WHERE p.type = 'Person'` keeps only `Ann`

#### Scenario: Edge rules name a base type
- **WHEN** the edge type `owns` declares `from: LegalEntity`, and a `Patent` declares `heldBy: LegalEntity`
- **THEN** `owns` from a `Person` and `heldBy` to a `GeneralLegalEntity` are accepted, and `owns` from a `Patent` is reported as `wrong-source-type`

#### Scenario: Hierarchy follows schema edits
- **WHEN** a schema note drops `is: [LegalEntity]` from `Person`, and the hierarchy is applied again
- **THEN** `Person` notes no longer carry the label `LegalEntity`, and only the nodes whose labels changed are reported as changed

### Requirement: Abstract types
A type declared `abstract: true` SHALL be usable only as a supertype, in queries, edge rules and edge types. A note whose written labels include an abstract type SHALL be reported as an `abstract-type` error that names the type's subtypes. `tg ontology check` SHALL report a doc file typed with an abstract type.

#### Scenario: Note of an abstract type
- **WHEN** a note declares `type: LegalEntity`, and `LegalEntity` is abstract
- **THEN** `abstract-type` is reported for that note, naming `Person`, `Company` and `GeneralLegalEntity`

### Requirement: Unknown type names
When the schema notes declare at least one type, the system SHALL report `unknown-type` as a warning for each type name that no schema declares under `schemas` and that is named by an edge type's `from` or `to`, by the targets of a type's `edges` entry, by an element's `type` (nested elements included), or by a note's `type`, once per note and name. Abstract types and supertypes SHALL count as declared, and so SHALL the built-in types `Section`, `CodeFile`, `CodeSymbol` and `Element`, the labels tg gives the nodes it makes itself; the built-in types SHALL NOT count as declaring a type for the condition above. The unknown name SHALL be kept in the declaration and as the note's label. Schema notes that declare only edge types SHALL report no `unknown-type`.

#### Scenario: Typo in an edge endpoint
- **WHEN** an edge type declares `to: [Person, Persn]` and only `Person` and `Company` are declared
- **THEN** `unknown-type` is reported at that schema note for `Persn`, and the edge type still accepts a `Person` target

#### Scenario: Note of an undeclared type
- **WHEN** a note declares `type: [Person, Robot]` and `Robot` is not declared
- **THEN** `unknown-type` is reported for that note, and the `Person` schema still applies to it

#### Scenario: Edge types only
- **WHEN** the schema notes declare only the edge type `cites` from `Paper` to `Paper`, and a note has `type: Paper`
- **THEN** no `unknown-type` is reported

#### Scenario: Built-in node types
- **WHEN** a type's edge rule targets `Section`, an element's `type` is `CodeSymbol`, an edge type's `from` is `[CodeSymbol, CodeFile]`, another edge type's `from` is `Element`, and a note is typed `[Decision, Section]`, with none of the four declared
- **THEN** no `unknown-type` is reported

### Requirement: Type names
A type, edge type or property MAY have any name, and a Cypher query SHALL reach a name that is not a plain name (a letter or `_`, then letters, digits or `_`) in backticks. A type name, under `schemas` or as the title of a `schema:` note, that is neither a plain name nor a reserved one SHALL be reported as `invalid-name` with its backtick form, or, when it is empty or starts or ends with whitespace, with the reason no note can have it; the declaration SHALL still be read.

#### Scenario: Names a query writes in backticks
- **WHEN** a schema declares the type `Legal Entity` with the property `date of birth`, the type `Org.Unit` and the edge type `works for`
- **THEN** `Legal Entity`, `Org.Unit` and `works for` are reported as `invalid-name` with their backtick forms, the property is not, validation names each as written, and `MATCH (p:`Legal Entity`)-[:`works for`]->(o:`Org.Unit`) RETURN p.`date of birth`` finds the notes

#### Scenario: Type name no note can have
- **WHEN** a schema declares the types ` Person` and `` (empty)
- **THEN** each is reported as `invalid-name` and still read, and a note typed ` Person` has the label `Person`

### Requirement: Reserved names
A type, edge type or inverse name that is `tgs:` followed by a plain name SHALL be read without an `invalid-name` report, as the vocabulary of TGS itself, which the schema ontology declares. Any other name with a `:` SHALL be reported as before, and an edge line SHALL NOT carry a reserved name.

#### Scenario: Names of the schema ontology
- **WHEN** a schema note declares the type `tgs:Thing` and the edge type `tgs:part_of` with the inverse `tgs:has_part`, and another the type `schema:Thing`, the edge type `tgs:a-b` and the inverse `tg:x`
- **THEN** the first has no diagnostics, and each name of the second is reported as `invalid-name`

### Requirement: Inverse edge declarations
An edge type declaration MAY name its reverse direction with `inverseEdge`: an edge type name, or a mapping with `name` and optional `uri` (IRI or CURIE of the inverse direction), `visualization` (alias `style`, for edges written with the inverse name; attributes it leaves out come from the edge type's) and `description`. The name form is short for a mapping with only `name`. An edge written with that name from B to A SHALL be the declared edge from A to B, with the same properties. An `inverseEdge` equal to the declaring edge type's own name SHALL make the edge type symmetric: an edge from A to B also holds from B to A. An inverse name that is also declared as an edge type repeating it (`from` and `to` swapped, the same properties, no other inverse) SHALL be reported as `inverse-duplicate`, and that declaration SHALL be ignored. An inverse name declared as a different edge type, or one that two edge types share, SHALL be reported as `inverse-conflict`, and that `inverseEdge` SHALL be ignored. An `inverseEdge` that is neither a name nor a mapping with a `name` SHALL be reported as `invalid-declaration`. Edge type names (the keys under `edgeTypes`) and inverse names that are not names an edge line can carry (a letter, digit or `_`, then letters, digits, `_`, `-`, `/`, whitespace or emoji, not ending in whitespace) SHALL be reported as `invalid-name`, and the edge type and its inverse SHALL still be read, because edge notes and frontmatter edges can carry such names.

#### Scenario: Inverse name declared
- **WHEN** a schema note declares `worksAt: {from: Person, to: Company, inverseEdge: hasEmployee}`
- **THEN** `hasEmployee` is the inverse name of `worksAt`, and `hasEmployee` is not an edge type of its own

#### Scenario: Inverse with its own uri and visualization
- **WHEN** `works_at` declares `inverseEdge: {name: has_employee, uri: "schema:employee", visualization: {line: dashed}}` and its own `visualization: {color: "#0ea5e9"}`
- **THEN** `has_employee` has the uri `schema:employee`, and edges written as `has_employee` are drawn dashed in `#0ea5e9`

#### Scenario: Names an edge line cannot carry
- **WHEN** an inverse name or an edge type name that is not reserved contains `:` or `.`, or starts with `-` or `/`, such as `schema:employee`, `has.part`, `/x` or `-x`
- **THEN** reading does not fail, `invalid-name` is reported for that name with a message that says edge notes and frontmatter edges can carry it and gives its backtick-escaped Cypher form, and the edge type, its inverse and the rest of the note are still read; names such as `x-`, `a-b`, `a/b` and `works for` raise nothing, and `x-:: [[Acme]]` is an edge of type `x-`

#### Scenario: Symmetric edge type declared
- **WHEN** a schema note declares `friendsWith: {inverseEdge: friendsWith}`
- **THEN** `friendsWith` is symmetric, and a `uri`, `visualization` or `description` in a mapping form of its `inverseEdge` is reported as `invalid-declaration` and ignored

#### Scenario: Inverse name declared twice
- **WHEN** `has_part` declares `inverseEdge: part_of` and `part_of` is declared as an edge type with other properties
- **THEN** an `inverse-conflict` diagnostic names both, and `has_part` has no inverse

#### Scenario: Inverse name declared again the same way
- **WHEN** `has_part: {from: Whole, to: Part, inverseEdge: part_of}` is declared and `part_of: {from: Part, to: Whole}` is declared with the same properties
- **THEN** an `inverse-duplicate` diagnostic is reported, the `part_of` declaration is ignored, and `part_of` stays the inverse of `has_part`

### Requirement: Edges read from either end
An edge SHALL have a name at each end. At its declared source the name is its type. At its declared target the name is the inverse name, or the type for a symmetric edge type. An edge whose type has no inverse SHALL have a name only at its source.

#### Scenario: Name from each end
- **WHEN** Ada worksAt Acme is read from Acme
- **THEN** its name there is `hasEmployee`

### Requirement: Inverse edge validation
Validation SHALL check endpoints, edge properties and edge counts on the canonical edges (see [[openspec:graph-model#Canonical edge view]]), and a type's `required` and `many` edge rules SHALL count the edges of a node by the names they have at that node. A type's rule for an inverse name SHALL constrain the other end of the edge. Which names a note may write SHALL be checked on the edges as written. When the two written ends of one edge differ in a property, or one end asserts the edge while the other denies it, validation SHALL report `inverse-mismatch` at the second end. An edge of an inverse or symmetric type written at one end only SHALL be reported as `missing-inverse` at that end, except for edges in edge notes, self-loops and edges to stubs.

#### Scenario: Other end satisfies a required edge
- **WHEN** Person requires `worksAt` and only Acme's note writes `hasEmployee:: [[Ada]]`
- **THEN** Ada has no `missing-edge` diagnostic

#### Scenario: Ends disagree
- **WHEN** Ada writes `worksAt:: [[Acme]] {role: engineer}` and Acme writes `hasEmployee:: [[Ada]] {role: manager}`
- **THEN** one `inverse-mismatch` diagnostic is reported at Acme's line, naming `role`

#### Scenario: Endpoints checked in the declared direction
- **WHEN** a Company writes `hasEmployee:: [[Globex]]` and Globex is a Company
- **THEN** `wrong-source-type` reports that `worksAt` starts at Person

#### Scenario: Lone end reported
- **WHEN** Ada writes `worksAt:: [[Acme]]` and Acme's note has no `hasEmployee:: [[Ada]]`
- **THEN** `missing-inverse` is reported at Ada's line

### Requirement: Maintain inverse edges
The system SHALL offer to write the missing end of each inverse or symmetric edge into the Markdown note at its other end, with the edge's properties, under a configurable heading (default `Relations`, created when missing), at the end of the note, or in its frontmatter, as chosen at run time. In frontmatter, an end without properties SHALL be a quoted link, and an end with properties a mapping with the target under the edge name, or under `_` when a property has that name, and its properties as the other keys; it SHALL be added to whatever the frontmatter property already holds (nothing, a link, a block or flow list, or a single mapping). A source of truth is either `declared`, the end written with the declared name, or `last-edited`, the end in the more recently modified note. Two sources of truth SHALL be chosen independently. When the two ends differ in properties, the end chosen by `propertyWinner` SHALL keep its properties and the other end's property block SHALL be rewritten; when the losing end is an entry of a frontmatter property, that entry SHALL be rewritten in place in the shape a missing end would be written, keeping a pinned `id`, and when it cannot be rewritten on its own (its entry lists several links, or it is not found) the pair SHALL be reported and neither end rewritten. `deletionWinner` is `keep`, `declared` or `last-edited`. With `declared` or `last-edited`, deletions are mirrored: a lone end that this source of truth finds left over SHALL be removed instead of completed, under `declared` an end written with the inverse name, and under `last-edited` an end whose other note was modified after its own. With the default `keep`, nothing SHALL be removed. Edits to frontmatter SHALL keep its YAML comments: those outside the entry written where they are, and in a rewritten entry each key's comments with that key, the comments of keys that are gone as comment lines. A frontmatter property written as a flow collection over several lines SHALL be reported and left alone. Written lines SHALL carry no marker. One run SHALL leave the vault consistent, applying every rewrite it plans, several in one frontmatter property included, so that a second run with the same options and no edits in between changes nothing. A dry run SHALL name `--write` only when there is a change to apply.

#### Scenario: Missing end written under a heading
- **WHEN** Ada writes `worksAt:: [[Acme]] {role: engineer}` and Acme's note has no `hasEmployee` line
- **THEN** `- hasEmployee:: [[Ada]] {role: engineer}` is added under `## Relations` in Acme's note, and a second run changes nothing

#### Scenario: Placement chosen at run time
- **WHEN** the placement is `end` or `frontmatter`
- **THEN** the line is appended at the end of the note, or `hasEmployee: "[[Ada]]"` is added to its frontmatter

#### Scenario: Properties written in frontmatter
- **WHEN** the placement is `frontmatter`, Ada writes `worksAt:: [[Acme]] {role: engineer}` and Acme's frontmatter has `hasEmployee: "[[Bo]]"`
- **THEN** Acme's frontmatter becomes a list of `"[[Bo]]"` and the mapping `{hasEmployee: "[[Ada]]", role: engineer}`, and a second run changes nothing

#### Scenario: Frontmatter end rewritten
- **WHEN** Ada writes `worksAt:: [[Acme]] {role: engineer}`, Acme's frontmatter has `hasEmployee: "[[Ada]]"` and `propertyWinner` is `declared`
- **THEN** Acme's entry becomes `hasEmployee: {hasEmployee: "[[Ada]]", role: engineer}`, the rest of its frontmatter is unchanged, and a second run changes nothing

#### Scenario: Comments kept in frontmatter
- **WHEN** Acme's frontmatter has `hasEmployee:` with the item `- "[[Ada]]"  # since the merger`, a comment line above it, and Ada writes `worksAt:: [[Acme]] {role: engineer}`
- **THEN** the item becomes `- hasEmployee: "[[Ada]]"  # since the merger` with `role: engineer` below it, and the comment line above it stays

#### Scenario: One run reaches a consistent vault
- **WHEN** Acme's frontmatter has `hasEmployee: ["[[Ada]]", "[[Bo]]"]` and Ada and Bo both write `worksAt:: [[Acme]]` with properties
- **THEN** one run rewrites both entries, and a second run with the same options changes nothing

#### Scenario: Frontmatter end shared with other links
- **WHEN** Ada writes `worksAt:: [[Acme]] {role: engineer}` and Acme's frontmatter has `hasEmployee: {hasEmployee: ["[[Ada]]", "[[Bo]]"], role: cto}`
- **THEN** the sync reports a skip at Acme and changes neither note, and a dry run of `tg sync` exits 0 without advice to run it with `--write`

#### Scenario: Declared direction wins
- **WHEN** Ada writes `{role: engineer}` and Acme writes `{role: manager}` and `propertyWinner` is `declared`
- **THEN** Acme's line is rewritten to `{role: engineer}`

#### Scenario: Last edited wins
- **WHEN** the same mismatch is synced with `propertyWinner` `last-edited` and Acme's note is newer
- **THEN** Ada's line is rewritten to `{role: manager}`

#### Scenario: Deletion mirrored
- **WHEN** Acme writes `hasEmployee:: [[Ada]]`, Ada's note no longer has `worksAt:: [[Acme]]`, and `deletionWinner` is `declared`
- **THEN** Acme's line is removed

#### Scenario: Sources of truth chosen separately
- **WHEN** `propertyWinner` is `last-edited` and `deletionWinner` is `declared`
- **THEN** mismatched properties follow the newer note while lone ends are judged by the declared side

#### Scenario: Run from the CLI as tg sync
- **WHEN** `tg sync` or its alias `tg inverses`, the command's former name, runs on a vault
- **THEN** both list the same changes as a dry run and exit 1 when there are any, `--write` applies them, and `tg sync --help` lists `inverses` on its `Aliases:` line
