## Context

The code layer (`packages/core/src/code/`) already gives every annotated declaration a `CodeSymbol` node with `startLine` and `endLine` (1-based, inclusive) from the `SymbolProvider`, which reads TypeScript, JavaScript, Python, Go, Rust and C and reports `reliable: false` when a file's strings, comments or braces do not balance. `@tg:` annotations attach to the first declaration within a few lines below their comment run, or to the file. Spec requirements are indexed with the line of their heading. `tg migrate` already shells out to git with `execFileSync`, and the Stop hook reads `git diff HEAD --numstat`.

## Goals / Non-Goals

**Goals:**
- One deterministic mapping from a change to the intent it touches, shared by the CLI, MCP, `tg context`, `tg drift` and the Phase B Action.
- Correct pull request semantics: only what the branch changed.

**Non-Goals:**
- Call-graph or data-flow impact (callers of a changed function); the graph holds intent, not calls. See the recommendation on importing a code graph.
- Running tests; `--tests` only selects them.

## Decisions

**1. Merge base, not the ref.** `--since main` diffs `git merge-base main HEAD` against the working tree, as `git diff main...` does. Rejected: diffing `main` directly, which reports every commit merged to `main` since the branch started as a change of this branch, and would make the Action comment on other people's work.

**2. Innermost declaration, file as fallback.** A hunk maps to the smallest symbol range containing any of its changed lines; a hunk spanning several declarations maps to each. Files in a language the provider does not read, or with `reliable: false`, map to the file, so annotations are never silently skipped. Motivated by [[cli#Symbols]].

**3. Lost coverage only rescans changed files.** Annotations at the merge base are read with `git show <base>:<path>` for the files in the diff only; unchanged files have unchanged annotations. This keeps the command proportional to the diff.

**4. One git helper for Phase A.** `packages/cli/src/git.mts` owns every git call (`execFileSync` with an argument array, never a shell string, and `maxBuffer` set), so ref names cannot inject shell syntax and `add-tg-drift` extends one module.

**5. Versioned JSON.** The JSON output has a top-level `version` (1) and is described by a JSON Schema the MCP tool publishes as its `outputSchema`. A field is only added in a minor change; removing or renaming one raises `version`.

## Risks / Trade-offs

- [Heuristic symbol ranges can be off by a few lines] → Hunks touching the annotation comment run or the declaration line count for that symbol; tests cover decorators and doc comments above a declaration.
- [Large monorepo diffs] → The diff is read once with `--unified=0`; symbol scans are cached per blob for the run.

## Migration Plan

Additive.
