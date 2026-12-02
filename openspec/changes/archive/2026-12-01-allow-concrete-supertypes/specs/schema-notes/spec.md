## MODIFIED Requirements

### Requirement: Type inheritance
A type SHALL be able to name the types it is a kind of with `is`, a type name or a list. Any declared type, abstract or concrete, SHALL be usable as a supertype. Its effective declaration SHALL add what it inherits from each direct supertype, in `is` order and with what that supertype inherits:
- properties it does not declare itself;
- edges, elements and sections, merged as for a node with the type and its supertypes as labels;
- visualization, attribute by attribute;
- `template` and `id` when it has none of its own.

`uri` and `description` SHALL NOT be inherited. An inherited template link SHALL resolve from the schema note that declares it, and an inherited template body SHALL be that note's body.

#### Scenario: Concrete supertype
- **WHEN** `Person` is a concrete type with a required `name`, and `Employee` declares `is: Person` and `employer`
- **THEN** no diagnostic is reported, `Employee` has the properties `employer` and `name`, notes written as `Person` stay valid, and both types are offered for a new note

### Requirement: Inheritance diagnostics
A reader SHALL report these as errors and SHALL ignore the supertype each one names:
- `unknown-base-type`: `is` names a type that is not declared.
- `inheritance-cycle`: `is` names the type itself, or a type that inherits from it.

A reader SHALL also report `property-conflict` when two supertypes, or a type and a supertype, declare the same property with different kinds. The type's own declaration, or else the first supertype's, SHALL win.

#### Scenario: Supertype not usable
- **WHEN** a type names an undeclared type, or a type that inherits from it
- **THEN** `unknown-base-type` or `inheritance-cycle` is reported, and that supertype adds nothing

### Requirement: Base type queries
A node's labels SHALL be its written labels followed by the supertypes of each. A host SHALL apply the hierarchy whenever a schema note changes. Edge type endpoints and edge rule targets that name a supertype SHALL accept nodes of its subtypes.

#### Scenario: Query on a concrete supertype
- **WHEN** `Ann` is written as `Person`, `Ben` as `Employee`, and `Employee` is `Person`
- **THEN** `MATCH (p:Person)` returns both, and `WHERE p.type = 'Person'` keeps only `Ann`
