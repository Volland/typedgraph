# Contributing to Typed Graph

Thanks for helping. This guide covers setting up the repository, what every pull request must pass, how design intent is kept next to the code, and how a release is cut.

## Setup

```bash
npm install
npm run build:cli          # the tg CLI in packages/cli/dist/tg.mjs
npm run verify             # typecheck + tests + lat check
```

Node 22 or later. The packages are:

- `packages/core`: parser, graph model, schemas and the Cypher engine.
- `packages/plugin`: the Obsidian plugin.
- `packages/cli`: `tg`.
- `packages/sidecar`: REST and MCP over a vault.
- `packages/vscode`: the VS Code extension.
- `action/check`: the GitHub Action.

## Intent lives in `lat.md/`

This repository uses Typed Graph on itself. Architecture, decisions, requirements and test specs are typed sections in `lat.md/`, and OpenSpec capabilities live in `openspec/specs/`. Code and tests point at them with `// @tg: implements:: [[...]]` and `// @tg: verifies:: [[...]]`.

Before changing something, read the intent that binds it:

```bash
node packages/cli/dist/tg.mjs search "what you are changing"
node packages/cli/dist/tg.mjs context path/to/file.ts#symbol
```

Use the CLI you just built, not a globally installed `tg`: the global one may be older than the repository.

New behaviour starts as an OpenSpec change in `openspec/changes/<name>/` (proposal, design, delta specs, tasks). When the change is done, archive it with `npx openspec archive <name>`.

## What every pull request must pass

Run these four before you push:

```bash
node packages/cli/dist/tg.mjs check            # links, code refs, annotations, section structure
npx lat check                                  # lat.md's own validator
node packages/cli/dist/tg.mjs ontology check   # typed edges use declared edge types
npm run verify                                 # typecheck and the full test suite
```

When you add or change behaviour:

- **Update `lat.md/`.** Write typed sections and typed edges, not only prose.
- **Leading paragraphs.** Every section starts with a leading paragraph of at most 250 characters.
- **Code links.** Cite `.mts` files in `lat.md/` as backticked paths, not wiki links: `lat check` rejects them.
- **Annotate new tests.** Put `// @tg: verifies:: [[openspec:<capability>#<Requirement>#<Scenario>]]` above the `it(`. `node packages/cli/dist/tg.mjs trace <capability>` shows what is still unimplemented or unverified.

CI runs `npm run verify`. The **Typed Graph** workflow runs this repository's own action on the pull request. It posts a review comment and reports drift to code scanning. If drift flags code whose intent still holds after you re-read it, add the `{reviewed: "fp:…"}` marker the finding suggests to the annotation.

Commit messages follow `type(scope): summary`, for example `feat(cli): …`, `fix(action): …` or `docs: …`.

## Releasing

Maintainers only. Versions have no `v` prefix.

1. Run `npm run version:bump -- 0.37.0`. This sets the version in `manifest.json`, `versions.json`, every package and the action's pinned CLI version.
2. Move the `## Unreleased` section of `CHANGELOG.md` under `## 0.37.0 — <date>`. The release notes are cut from that section.
3. Commit it as `release: 0.37.0 …`, then tag and push in one step:
   ```bash
   git tag 0.37.0 && git push --atomic origin main 0.37.0
   ```
4. The **Release plugin** workflow tests and builds. It then attaches `main.js`, `manifest.json` and `styles.css` to the GitHub release, which is what Obsidian installs.
5. **Publish the CLI to npm.** This is manual and needs 2FA:
   ```bash
   npm whoami || npm login
   npm run build:cli
   npm publish -w @typedgraph/cli --access public
   npm view @typedgraph/cli version        # should print 0.37.0
   ```
   Always pass `-w @typedgraph/cli`: the root package is private, so a bare `npm publish` fails.
6. **Move the action's `v1` tag** with `npm run action:release`. It refuses until the version is on npm, because `@v1` workflows install the CLI through `npx`.
7. **VS Code extension**, when it changed: `VSCE_PAT=… OVSX_PAT=… npm run release:vscode`.

## License

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
