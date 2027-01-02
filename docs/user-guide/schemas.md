---
description: "Declare types, properties and allowed edges."
icon: shapes
---
# Schema notes {#schemas}

*Describe each type of note once, and let Typed Graph check your notes against it.*

Notes directly in `Types/` (configurable) declare types. `schema:` describes the type named by the note's title, and its body is that type's template:

```markdown title="Types/Person.md"
---
schema:
  properties:
    status: {kind: text, default: active, values: [active, alumni]}
    born: {kind: date, required: true}
    aliases: list
  edges: {knows: Person, worksAt: Company}
  visualization:
    color: "#7c5cff"
    shape: ellipse
    icon: user
    label: name
    edges:
      knows: {color: orange, line: dotted}
---
## Notes
```

One note can also describe a whole subsystem: several types under `schemas:` and edge types with their own properties under `edgeTypes:`.

```markdown title="Types/Work.md"
---
schemas:
  Person: {properties: {email: {required: true}}, edges: {worksAt: Company}}
  Company: {uri: schema:Organization, properties: {founded: date}}
edgeTypes:
  worksAt:
    from: Person
    to: Company
    properties: {since: date, role: {values: [engineer, manager]}}
    visualization: {color: green}
---
```

- Kinds: `text`, `number`, `boolean`, `date`, `datetime`, `link`, `list`. Properties take `required`, `many`, `values`, `default` and `uri`.
- `edges` is a list of allowed outgoing edge types, or a map to target types (`worksAt: Company`) or to `{target, many, required}`. Omit it to allow any edge.
- `uri` accepts an IRI or a CURIE such as `schema:Person`; add prefixes with a `prefixes:` key.
- `is` names the types a type is a kind of, and `abstract: true` marks a type that exists only to be inherited from (TGS 0.7). Any type can be a supertype: `Employee: {is: Person}` extends a `Person` type that keeps its own notes, and `MATCH (p:Person)` then finds employees too (`WHERE p.type = "Person"` keeps only the plain ones). A subtype inherits properties, edges, elements and sections, and the template, look and ids when it has none of its own. A query, an edge type or an edge rule that names a supertype reaches every subtype: with `Person` and `Company` both `is: LegalEntity`, `MATCH (a:LegalEntity)` finds both, and `owns: {from: LegalEntity}` accepts either as its source. A note cannot be of an abstract type, and *New typed note* does not offer one.
- *New typed note* (command, ribbon menu, or a folder's context menu) uses the `template` note if set, else the `schema:` note's body, else a template generated from the schema. It never overwrites a note. VS Code has *Typed Graph: New Typed Note* and the same templates.
- `id` gives new notes identifiers (TGS 0.2): `uuid`, `uuid7` (time-ordered, so ids sort by creation), `timestamp` (`YYYYMMDDHHmm`) or `luhmann` (`1`, `1a`, `1a1`, `2`). A list names a `property` for each; `auto: false` keeps an id for when you ask, and `filename: true` prefixes the file name. Luhmann ids are made by *New child note* and *New sibling note* from a note that has one, or *New top-level note* for the next number.
- Templates may use `{{title}}`, `{{date}}`, `{{time}}`, `{{id}}`, `{{<id property>}}` and, for a child or sibling, `{{parent}}`, `{{parent-id}}` and `{{parent-link}}`. A line that names the parent is dropped when there is none; other braces, such as edge embeds, stay as written.
- Validation is advisory: required and allowed values, lists, allowed, required and single edges, edge endpoints and edge properties. A type name that no schema declares, in `from`, `to`, an edge rule, an element's `type` or a note's `type`, is an `unknown-type` warning (TGS 0.8). Issues show in the status bar and *Show diagnostics*.
- *Export schemas as SHACL* and *Import SHACL shapes* exchange schemas with RDF tools, as do `tg ontology export` and `tg ontology import`. *Export schemas as OWL* writes the same schemas as an OWL 2 ontology for reasoners and ontology editors, and lists what OWL cannot express, and *Import OWL ontology* reads an ontology back into schema notes, listing what TGS cannot express; the settings *OWL ontology IRI* and *OWL ontology version IRI* name the ontology and its version.

The format is an open specification, [Typed Graph Schema (TGS) 0.8](https://typedgraph.org/spec/tgs/v0.8/) (draft), with a JSON Schema and conformance examples; earlier versions stay published, and every schema note of an earlier version is valid 0.8. Inheritance is [section 4.10](https://typedgraph.org/spec/tgs/v0.7/#4-10-inheritance).
