## Why

The `tg-impact` skill answers "what does this change touch?" with half a dozen hand-written Cypher queries the agent has to adapt to each file, and nothing answers it for a whole diff. The GitHub Action planned for Phase B, `tg context --since` and `tg drift` all need the same answer: from a set of changed lines to the requirements, decisions, constraints, scenarios, tests and docs that depend on them. Without one deterministic command, every caller reimplements the mapping and gets it slightly different.

## What Changes

- New command `tg impact [path|path#symbol ...] [--since <ref>] [--staged] [--tests] [--json]`, read-only.
- With `--since <ref>` it diffs the merge base of `<ref>` and `HEAD` against the working tree (what a pull request changes, not what landed on `<ref>` since), and with `--staged` the index against `HEAD`. Each changed hunk maps to the innermost declaration the symbol provider finds; a hunk outside any declaration, in a language the provider does not read, or in a file whose scan is not reliable counts for the file. Explicit paths and `path#symbol` targets work without git.
- For each changed symbol it reports what it `implements`, the scenarios of those requirements with the tests that `verifies` them, the `Constraint` and `-contradicts` edges that bind it, and the lat.md sections that reference those requirements. Changed lat.md sections and spec requirements are reported the other way round: the code that points at them.
- **Lost coverage:** annotations present at `<ref>` and gone from the working tree are listed with the requirement or scenario that lost its last implementer or test.
- `--tests` prints only the test files to run, one per line, for piping into a test runner.
- `--json` output carries `"version": 1` and is the contract the GitHub Action, `tg context --since` and `tg drift --since` consume.
- MCP tool `tg_impact` with an `outputSchema` and `structuredContent`; the `tg-impact` skill calls the command instead of composing queries.

## Capabilities

### New Capabilities
- `tg-impact`: the impact command, diff-to-symbol mapping, lost coverage, test selection and the MCP tool.

### Modified Capabilities

None. `tg_impact` follows the naming rule of [[openspec:tg-agent-integration#MCP server]].

## Impact

- `packages/cli`: `src/commands/impact.mts`; `src/git.mts`, the one git helper of Phase A (`merge-base`, `diff --unified=0 -M`, `show <ref>:<path>`), which `add-tg-drift` extends with blame; the `tg_impact` tool in `src/commands/mcp-server.mts`; the `tg-impact` skill template.
- `packages/core`: none; the command reads the same section and code graph as `tg cypher --code annotated`.
- lat.md: [[cli#Agent integration]] (new tool and skill change), [[cli#Code layer]] (hunks to symbols), a new section in `lat.md/cli.md` and test specs in `lat.md/tests/`.
- Binding decisions: [[cli#Symbols]] (the symbol provider decides what a declaration is), [[cli#Code layer]].
- Requirements added: [[openspec:tg-impact#Impact command]], [[openspec:tg-impact#Code to intent]], [[openspec:tg-impact#Intent to code]], [[openspec:tg-impact#Changed symbols from a diff]], [[openspec:tg-impact#Impact without git]], [[openspec:tg-impact#Files without reliable symbols]], [[openspec:tg-impact#Lost coverage]], [[openspec:tg-impact#Test selection]], [[openspec:tg-impact#Stable JSON output]], [[openspec:tg-impact#Impact MCP tool]].
