---
type: Decision
openspec: [sidecar-mcp-graphrag, sidecar-service]
---
# Sidecar

A headless Docker service that mounts a vault read-only and serves it as RAG-ready graph and vector storage, with no Obsidian running.

## Shared core

The sidecar imports the same `core` package as the plugin, so edge syntax, IDs and queries behave identically in both.

It watches the vault directory, maintains the [[ladybug-mirror|Ladybug mirror]] and the [[vector-search|vector index]] server-side, which also lifts the desktop-only limit on vector search.

`VaultSync` (`packages/sidecar/src/sync.mts`) builds the graph from every note on start, then hands only files whose content hash changed since the stored state to downstream processors (the mirror and vectors plug in here). It watches with debounced native events, a one-time catch-up scan after the watcher starts, and an optional polling fallback for bind mounts. Frontmatter is parsed with a YAML library and links resolve like Obsidian through [[packages/core/src/graph/resolve.ts#pathResolver]]. `OBSIGRAPH_LINK_EDGES=1` turns on [[graph-model#Plain link edges]] for serving [[okf]] bundles. `.adoc` files are indexed as notes too, read through [[packages/node-vault/src/index.ts#listNotes]]; `OBSIGRAPH_ASCIIDOC=0` turns that off ([[asciidoc#Hosts route by extension]]).

Sidecar sources use the `.mts` extension (Node ES-module TypeScript). The Obsidian directory scanner lints every `.ts` file as plugin code; `.mts` marks the sidecar as the Node service it is. lat cannot resolve symbols in `.mts`, so the sidecar sections cite files in plain text.

## Interfaces

The sidecar exposes a REST API and an MCP server offering Cypher queries, vector search and a hybrid GraphRAG retrieve call.

Hybrid retrieve takes vector hits, expands their graph neighborhood and returns cited chunks, so agents such as Claude can use the vault directly.

Implemented by `createApi` (`packages/sidecar/src/http.mts`): `GET /health` (open), `GET /status`, `POST /query` with `{query, params, backend, ontology}` (`ontology` is `off`, `join` or `only`, see [[schema-graph]]), `POST /search` (see [[vector-search#Vector index]]), `POST /retrieve`, `POST /vectors/rebuild` and `POST /mcp`. REST and MCP share `Ops` (`packages/sidecar/src/ops.mts`), so both surfaces return identical results.

`createMcpServer` (`packages/sidecar/src/mcp/server.mts`) exposes three read-only tools, `cypher_query`, `vector_search` and `graphrag_retrieve`, over stateless streamable HTTP at `/mcp` behind the same token, bind address and limits, or over stdio with `server.mjs --stdio` (no listener, no token), e.g. `claude mcp add obsigraph -e OBSIGRAPH_VAULT=/vault -e OBSIGRAPH_DATA=/data -- node server.mjs --stdio`. The server identifies as `typed-graph` with the sidecar package version, injected by the esbuild build and read from `package.json` when run from source (`packages/sidecar/src/version.mts`).

`retrieve` (`packages/sidecar/src/rag/retrieve.mts`) embeds the question once, takes top-k node and edge hits (an edge hit seeds both endpoints), expands `depth` hops breadth-first ranking neighbors by their best chunk with a per-node cap, then returns up to `chunk_cap` best chunks within a total text budget (16,000 characters by default), hits first and neighbors by distance, each cited with path, heading, score, role and distance, plus hit and connecting edges. Truncation by the neighbor cap, the chunk cap or the text budget is flagged as `truncated`, and chunk text is marked as untrusted vault content. Like search, retrieve reports `stale` and notices for a mismatched index and refuses a query of another dimension. Results use the plugin's contract, serialized by [[packages/core/src/cypher/json.ts#toJsonValue]] with `_type`-tagged nodes, relationships and paths. Errors are JSON `{error: {kind, message, line?, column?}}`, never stack traces: 400 for bad input, syntax, unsupported and read-only, 401 without a valid token, 404 for an unknown route, 405 for a wrong method, 413 for an oversized body, 503 when embeddings, vectors or the Ladybug backend are unavailable, and 504 for timeouts.

## Security

The service is read-only toward the vault and safe by default on the network; it is configured through `OBSIGRAPH_*` environment variables.

- The vault is mounted `:ro`; every write goes through `DataDir` (`packages/sidecar/src/data-dir.mts`), which refuses paths outside the data directory or inside the vault. `loadConfig` (`packages/sidecar/src/config.mts`) refuses to start without a writable data directory outside the vault.
- A bearer token (`OBSIGRAPH_TOKEN` or `OBSIGRAPH_TOKEN_FILE`) is required on everything but `/health`, compared in constant time over SHA-256 digests and redacted from logs. Without one the service refuses to start unless `OBSIGRAPH_ALLOW_NO_AUTH=1`, which is loopback-only.
- Binds `127.0.0.1` by default. The container binds `0.0.0.0` but the compose example publishes only on host loopback; any non-loopback bind logs a TLS warning unless `OBSIGRAPH_BEHIND_TLS_PROXY=1`.
- Request bodies are size-limited and queries carry a cooperative deadline checked inside the matcher, so a runaway traversal aborts with a timeout.
- The image runs as the non-root `node` user; the compose example adds a read-only root filesystem, dropped capabilities and a Docker secret for the token.
