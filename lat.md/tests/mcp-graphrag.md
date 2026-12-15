---
type: Scenario
lat:
  require-code-mention: true
---
# MCP and GraphRAG Tests

Test specifications for the sidecar's MCP tools and hybrid retrieve described in [[sidecar#Interfaces]], run through the official MCP client over HTTP and stdio.

## Three read-only tools listed

An authenticated client sees `cypher_query`, `vector_search` and `graphrag_retrieve`, each with a description, an object input schema and read-only annotations.

## Token required for MCP

MCP over HTTP without a token gets 401, a wrong token fails to connect, and the configured token works.

## Cypher tool reads

`cypher_query` returns `{columns, rows}` for a read query.

## Cypher tool rejects writes

A write query is a tool error naming the rejected clause, and the graph does not change.

## Vector search tool

`vector_search` returns at most k node hits with title, score and a citation of path, heading and text.

## Retrieve expands one hop

`graphrag_retrieve` at depth 1 returns chunks of hit notes and of notes one edge away, with the connecting edges and an untrusted-content notice.

## Edge hit seeds both endpoints

When an edge sentence is a hit, both endpoint notes enter the seed set at distance 0.

## Depth zero returns hits only

At depth 0 every returned chunk is a hit chunk.

## Citations with and without heading

Chunks cite path and heading, or path and no heading for text before the first heading.

## Hits before neighbors

Hit chunks come first, followed by neighbor chunks ordered by distance, each reporting its distance.

## Hub expansion capped

A hub with more neighbors than the cap expands only up to the cap and the result is marked truncated.

## Retrieve text budget

Chunks past the total returned-text budget are dropped in order, the kept text stays within the budget and the result says it was truncated.

## REST retrieve parity

`POST /retrieve` with the same arguments returns exactly the MCP tool's result.

## Retrieve degrades without embeddings

With the provider down, retrieve is a tool error saying embeddings are unavailable while Cypher still works.

## Retrieve flags a stale index

With a changed model of equal dimension, retrieve still answers from the old index with `stale: true` and a notice naming both models.

## Vector search then Cypher

The MCP `vector_search` tool takes `types`, `mode` and a `then` Cypher query that runs over the hit ids as `$hits`, like REST.

## Server version reported

The MCP server identifies as `typed-graph` with the sidecar package version, both from source and from the built bundle over stdio.

## Stdio mode

The built `server.mjs --stdio` serves the same three tools over stdio without a token or HTTP listener.

## Cypher tool queries the ontology

`cypher_query` with `ontology: "only"` lists the built-in types from the schema graph, `"join"` still finds the notes, and `"only"` on the Ladybug backend is an error naming the builtin backend. See [[schema-graph#Hosts]].
