## Why

`add-type-inheritance` allowed only abstract supertypes, so a type that has notes of its own could not be extended. A vault with `Person` notes that wants `Employee` to be a `Person` with an employer had to make `Person` abstract, add a `GeneralPerson` subtype, and retype every existing person. Ontologies are usually built the other way: a working type is refined later.

## What Changes

- Any declared type can be a supertype. `abstract: true` keeps its meaning: no note may be written with the type, and pickers do not offer it.
- The diagnostic `base-not-abstract` is removed. `unknown-base-type` and `inheritance-cycle` still report an unusable supertype.
- A concrete supertype behaves like an abstract one in every other way. A note of a subtype carries the supertype's label, so `MATCH (p:Person)` also finds `Employee` notes, and edge types and edge rules that name `Person` accept them. The notes written as `Person` itself are told apart by their written type (`WHERE p.type = 'Person'`, or `Graph.writtenLabels`).
- TGS 0.7, which is not released yet, is amended in place: section 4.10, the diagnostics table, the JSON Schema descriptions and conformance example 09.
- The demo vault's `Engineer` becomes a `Person` subtype.

## Capabilities

### Modified Capabilities

- `schema-notes`: type inheritance accepts concrete supertypes; `base-not-abstract` is gone.

## Impact

- `packages/core/src/schema/schema.ts` (`resolveInheritance`) and `packages/core/src/validate/validate.ts` (error codes).
- `spec/tgs/` (SPEC.md section 4.10, the JSON Schema, example 09).
- lat.md decisions: `architecture#Any type can be a supertype` replaces the abstract-only rule.
- Docs: the demo vault, the site docs and the changelog.
