---
description: "Ladybug, vector search, GraphRAG and MCP."
icon: server
---
# The sidecar {#sidecar}

*Run an optional local service next to Obsidian for larger queries, semantic search and agents.*

An optional headless Node service over a read-only copy of your vault. It powers the Ladybug backend, vector search, GraphRAG and MCP.

```bash
npm install && npm run build:sidecar
OBSIGRAPH_VAULT=/path/to/vault OBSIGRAPH_DATA=/path/to/data OBSIGRAPH_TOKEN=change-me \
  node packages/sidecar/dist/server.mjs
```

Docker: `packages/sidecar/Dockerfile` and `compose.example.yaml` mount the vault `:ro`, run as non-root and publish on host loopback only.

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | Liveness (no token) |
| `GET /status` | Graph, mirror and vector state |
| `POST /query` | `{query, params, backend}` → `{columns, rows}` |
| `POST /search` | Vector search, optional `then` Cypher with `$hits` |
| `POST /retrieve` | GraphRAG retrieve |
| `POST /vectors/rebuild` | Re-embed after a model change |
| `POST /mcp` | MCP over streamable HTTP |

| Variable | Default |
| --- | --- |
| `OBSIGRAPH_VAULT`, `OBSIGRAPH_DATA` | `/vault`, `/data` |
| `OBSIGRAPH_TOKEN` / `OBSIGRAPH_TOKEN_FILE` | required (except `--stdio`) |
| `OBSIGRAPH_HOST`, `OBSIGRAPH_PORT` | `127.0.0.1`, `8765` |
| `OBSIGRAPH_POLL_MS` | `0` (set e.g. 5000 on macOS bind mounts) |
| `OBSIGRAPH_LADYBUG`, `OBSIGRAPH_VECTORS` | on; set `0` to disable |
| `OBSIGRAPH_EMBED_PROVIDER`, `_URL`, `_MODEL`, `_KEY`/`_KEY_FILE` | `ollama`, `http://localhost:11434`, `nomic-embed-text` |

## Ladybug backend {#ladybug}

The sidecar mirrors the graph one-way into [LadybugDB](https://github.com/LadybugDB/ladybug). Set the sidecar URL and token in plugin settings, then use `backend: ladybug` in a block. Queries the built-in parser reads are translated so they return the same results. A conformance suite keeps the two engines in agreement.

Other read Cypher (`UNWIND`, `CASE`, `UNION`, `=~`) runs on LadybugDB **untranslated**, against the mirror layout. The result carries a notice saying so. In that layout:

- Every note is a `Node`, with `title`, `path`, `stub` and a `labels` list.
- Each edge type is its own relationship table.
- Properties are typed columns named `p_<name>_<kind>`. The kind is `s` (text), `n` (number), `b` (boolean), `ls` or `ln` (lists) or `j` (anything else).

````markdown title="Queries/Core contributors.md"
```graph-query
backend: ladybug
view: table

MATCH (p:Node)-[c:contributes]->(proj:Node)
WHERE list_contains(p.labels, "Person")
RETURN p.title AS person, proj.title AS project,
       CASE WHEN c.p_hours_n >= 100 THEN "core" ELSE "helper" END AS involvement
```
````

## Vector search {#vectors}

Notes are chunked by heading with title, type and frontmatter as context; each edge becomes a sentence like *Alice (Person) knows Bob (Person) - met at NeurIPS*. Embeddings come from local Ollama by default.

```http
POST /search
{"query": "machine learning", "target": "nodes", "k": 5, "types": ["Person"],
 "then": "MATCH (p)-[:works_at]->(c) WHERE id(p) IN $hits RETURN c.title"}
```

## GraphRAG {#graphrag}

```http
POST /retrieve
{"question": "Who works with Alice on search?", "k": 5, "depth": 1}
```

Returns the best chunks of the vector hits and of their graph neighbors (hits first, then by distance), each with path, heading, score and role, plus the connecting edges. Hub expansion is capped and flagged.

## MCP for agents {#mcp}

```bash
claude mcp add typed-graph \
  -e OBSIGRAPH_VAULT=/path/to/vault -e OBSIGRAPH_DATA=/path/to/data \
  -- node /path/to/packages/sidecar/dist/server.mjs --stdio
```

Tools: `cypher_query`, `vector_search`, `graphrag_retrieve` — all read-only. Over HTTP use `POST /mcp` with the bearer token.

## Security {#security}

- The vault is never written: mounted read-only, with every write confined to the data directory.
- Bearer token on everything but `/health`; loopback bind by default; body and time limits.
- Read-only queries enforced twice on Ladybug: a guard and a read-only database snapshot.
- Retrieved note text is marked as untrusted content for agents.
