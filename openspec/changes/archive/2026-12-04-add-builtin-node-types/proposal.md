## Why

`unknown-type` reported `Section`, `CodeFile` and `CodeSymbol` whenever a schema named them without declaring them. tg makes these nodes itself in every graph, whatever the ontology says, so a project with its own ontology, or with a code ontology from before `CodeSymbol` and `CodeFile` were declared, got warnings for types it cannot avoid.

## What Changes

- `Section`, `CodeFile` and `CodeSymbol` are built-in types (`BUILTIN_TYPES`): they count as declared in edge type endpoints, edge rule targets, element types and note types, in `tg validate`, the plugin and `tg ontology check`.
- The built-in types do not switch the check on: schema notes that declare only edge types still report nothing.
- TGS 0.8 lets a host treat the labels of nodes it makes itself as declared (a MAY), and names tg's.

## Capabilities

### Modified Capabilities

- `schema-notes`: built-in types count as declared for `unknown-type`.

## Impact

- `packages/core/src/schema/schema.ts` (`BUILTIN_TYPES`, `isKnownType`), `packages/cli/src/commands/ontology.mts`.
- `spec/tgs/SPEC.md` section 9; lat.md decision `architecture#Unknown type names are warnings`, `graph-model#Unknown type names`; changelog.
