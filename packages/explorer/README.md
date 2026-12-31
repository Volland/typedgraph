# Explorer for OpenSpec requirements

A local web page that shows each [OpenSpec](https://github.com/Fission-AI/OpenSpec) requirement of a project next to the tests, code and design docs linked to it.

```bash
npx @typedgraph/explorer
```

Run it in a project with a `lat.md/` or `tg.md/` folder ([`tg init`](https://www.npmjs.com/package/@typedgraph/cli) makes one), and open the link it prints. Needs Node 20 or newer.

## What you see

- **Overview**: how many requirements are linked to code and tests, the capabilities with the most gaps, and the pending changes.
- **Requirements**: the text, each scenario with the tests that verify it, the implementing code, and the design docs with how each was found. Choose code, a test or a section to read it beside the requirement. For a requirement without code, copy the comment that links it.
- **Design docs**: each section with the requirements it explains, the code and tests linked to it, and the sections that link to it.
- **Search**: press `/` on any page to find requirements, scenarios, sections, files and symbols by name.

A switch turns each page into the Markdown file it comes from. Pages follow the files as you edit them, and every address can be bookmarked or shared.

The links come from comments such as these:

```ts
// @tg: implements:: [[openspec:auth#Token expiry]]
export function refreshToken() {}

// @tg: verifies:: [[openspec:auth#Token expiry#Expired token]]
it('refuses an expired token', () => {});
```

A link says that code or a test names the requirement. It does not say that the test passes.

## Options

| Option | Meaning |
|---|---|
| `--host [address]` | Listen on the network: on every address, or on the given one |
| `--port <port>` | Use exactly this port. The default is 4830, or the next free one |
| `--dir <path>` | The project's folder. The default is this folder or the nearest one above it |

## Safety

The explorer only reads the project, and shows only the docs, specs and source files that `tg` scans; ignored files are left out. It listens on your machine only. With `--host`, anyone who can reach the machine can read these files, without a password.

The page loads nothing from the internet.
