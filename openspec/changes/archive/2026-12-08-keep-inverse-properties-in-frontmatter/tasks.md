## 1. Core

- [x] 1.1 Write a missing end with properties into frontmatter as a mapping, into every shape the property can have
- [x] 1.2 Rewrite a frontmatter end that loses a property mismatch in place, in every shape the property can have
- [x] 1.3 Report a frontmatter end that cannot be rewritten on its own as a skip
- [x] 1.4 Apply several rewrites of one frontmatter property in the same run, so a second run changes nothing
- [x] 1.5 Keep YAML comments when adding or rewriting frontmatter ends; report flow collections over several lines

## 2. Tests and docs

- [x] 2.1 Core tests for each frontmatter shape, the `_` target, the rewritten and the reported mismatch
- [x] 2.2 Update `lat.md/graph-model.md`, `lat.md/tests/inverse-edges.md`, the settings descriptions and the changelog
