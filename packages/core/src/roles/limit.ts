import { ELEMENT_LABEL } from '../elements/nodes.js';
import type { Graph, GraphEdge, GraphNode, GraphView } from '../graph/graph.js';
import { markerOf } from './redact.js';
import type { Appearance } from './visibility.js';

/** Text of a visible node as the role may read it: a string property of the node, or of an edge that starts at it. */
export type RedactText = (text: string, node: GraphNode, property: string) => string;

/** A link or link text cut off by the `…` of a shortened property, which no redaction can recognize any more. */
const CUT_LINK = /(?:!?\[(?:[^[\]\n]|\[[^[\]\n]*\])*(?:\[[^[\]\n]*)?(?:\](?:[([][^)\]\n]*)?)?|<a\b(?:(?!<\/a>)[^])*)…$/;

function redactValue(v: unknown, node: GraphNode, property: string, redact: RedactText): unknown {
  if (typeof v === 'string') return redact(v, node, property).replace(CUT_LINK, '…');
  if (Array.isArray(v)) return v.map((x) => redactValue(x, node, property, redact));
  if (v && typeof v === 'object' && !(v instanceof Date)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, redactValue(x, node, property, redact)]));
  return v;
}

/**
 * A copy of the graph as a role sees it, for queries: silently hidden nodes and their edges are gone, other hidden nodes
 * keep their labels and edges but have a marker for an id and no property besides `hidden` (and `title` where the role
 * shows titles). Limiting the graph, not the rows of a result, keeps counts and conditions from reading hidden values.
 * A node that `seen` does not know is left out.
 */
// @tg: implements:: [[openspec:tg-agent-integration#Role graph queries]]
export function limitGraph(graph: Graph, seen: ReadonlyMap<string, Appearance>, role: string, redact: RedactText): GraphView {
  const nodes = new Map<string, GraphNode>();
  const publicId = new Map<string, string>();
  /** Elements around hidden ones: their `text` holds the hidden element's. */
  const around = new Set<string>();
  for (const n of graph.nodes()) {
    if (!n.labels.includes(ELEMENT_LABEL) || seen.get(n.id) === 'visible') continue;
    for (let at = n.props.owner; typeof at === 'string' && !around.has(at); at = graph.node(at)?.props.owner) around.add(at);
  }
  for (const n of graph.nodes()) {
    const appearance = seen.get(n.id) ?? 'silent';
    if (appearance === 'silent') continue;
    if (appearance === 'visible') {
      const props = Object.fromEntries(Object.entries(n.props).filter(([k]) => !(k === 'text' && n.labels.includes(ELEMENT_LABEL) && around.has(n.id))).map(([k, v]) => [k, redactValue(v, n, k, redact)]));
      publicId.set(n.id, n.id);
      nodes.set(n.id, { ...n, labels: [...n.labels], props });
      continue;
    }
    const id = markerOf(role, n.id);
    publicId.set(n.id, id);
    // Two nodes whose markers collide become one with the labels and edges of both.
    const labels = [...new Set([...(nodes.get(id)?.labels ?? []), ...n.labels])];
    nodes.set(id, { id, labels, stub: false, props: { hidden: true, ...(appearance === 'title' && typeof n.props.title === 'string' ? { title: n.props.title } : {}) } });
  }
  const edges = new Map<string, GraphEdge>();
  const out = new Map<string, GraphEdge[]>();
  const into = new Map<string, GraphEdge[]>();
  const ordinals = new Map<string, number>();
  for (const e of graph.edges()) {
    const source = publicId.get(e.source);
    const target = publicId.get(e.target);
    if (source === undefined || target === undefined) continue;
    let edge: GraphEdge;
    if (source === e.source && target === e.target) {
      edge = { ...e, props: redactValue(e.props, graph.node(e.source)!, 'edge', redact) as GraphEdge['props'] };
    } else {
      // The id of an edge holds the ids of its ends, or was written by hand.
      const key = `${source}#${e.type}#${target}`;
      const n = ordinals.get(key) ?? 0;
      ordinals.set(key, n + 1);
      edge = { id: `${key}#${n}`, type: e.type, sign: e.sign, source, target, props: {}, heading: null, line: 0 };
    }
    edges.set(edge.id, edge);
    out.set(source, [...(out.get(source) ?? []), edge]);
    into.set(target, [...(into.get(target) ?? []), edge]);
  }
  return {
    size: { nodes: nodes.size, edges: edges.size },
    nodes: () => nodes.values(),
    edges: () => edges.values(),
    node: (id) => nodes.get(id),
    edge: (id) => edges.get(id),
    outEdges: (id) => out.get(id) ?? [],
    inEdges: (id) => into.get(id) ?? [],
  };
}
