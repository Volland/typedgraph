import type { ParsedEdge } from '../edges/parse.js';
import type { Props } from '../edges/props.js';
import { Graph, type GraphEdge, type GraphNode, type GraphView } from '../graph/graph.js';
import { BUILTIN_TYPES, DEFAULT_BASE_IRI, iriOf, type ElementSchema, type PropertySchema, type SchemaSet } from './schema.js';

/** The abstract supertype of every declaration in the schema graph (`ontologies/schema`). */
export const SCHEMA_DECLARATION = 'tgs:SchemaDeclaration';
/** Labels of the schema graph's declaration nodes, as the schema ontology declares them. */
export const SCHEMA_LABELS = ['tgs:SchemaType', 'tgs:SchemaEdgeType', 'tgs:SchemaProperty', 'tgs:SchemaElement', 'tgs:SchemaSection', 'tgs:SchemaEdgeRule'] as const;
/** Label of a schema note's node, which the types and edge types it declares point at with `tgs:declared_by`. */
export const SCHEMA_FILE = 'tgs:SchemaFile';
/** The edge from a data node to the schema node of a type it carries, in a joined graph. */
export const INSTANCE_OF = 'tgs:instance_of';

export interface SchemaGraphOptions {
  /** Base IRI for declarations without a `uri`; default `urn:tgs:`, as SHACL export uses. */
  base?: string;
}

/** Node id of a type in the schema graph. */
export const schemaTypeId = (name: string): string => `type:${name}`;
/** Node id of an edge type, or of an inverse name, in the schema graph. */
export const schemaEdgeTypeId = (name: string): string => `edge:${name}`;
/** Node id of a schema note in the schema graph. */
export const schemaFileId = (path: string): string => `file:${path}`;

/** A string as written, any other value as JSON, so a query compares `p.default = 'draft'`. */
const text = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v));

interface Pending {
  id: string;
  props: Record<string, unknown>;
  edges: ParsedEdge[];
}

/**
 * The ontology as a graph, typed by the schema ontology (`ontologies/schema`): a
 * `tgs:SchemaType` node per declared type and per type name used without a declaration
 * (built-in or unknown), a `tgs:SchemaEdgeType` node per edge type and inverse name, and
 * `tgs:SchemaProperty`, `tgs:SchemaElement`, `tgs:SchemaSection` and `tgs:SchemaEdgeRule` nodes for
 * what they declare. Each node holds only its own declaration (`SchemaSet.declared`);
 * inherited parts are reached through `tgs:subtype_of`. A `tgs:SchemaFile` node stands for
 * each schema note that declares a type or edge type, and those declarations point
 * at it with `tgs:declared_by`. Node ids are `type:Name`, `edge:name`, `file:path` and,
 * below types and edge types, `/property:p`, `/rule:e`, `/element:tag`,
 * `/attribute:a` and `/section:heading`.
 *
 * `openEdges` alone says what a type inherits too: a subtype of a type with an
 * edges list is as closed as its parent. Every edge is `literal`, so the
 * ontology's own inverse and symmetric names never rewrite the schema graph.
 */
// @tg: implements:: [[openspec:schema-graph#Schema graph from the ontology]]
export function schemaGraph(set: SchemaSet, opts: SchemaGraphOptions = {}): Graph {
  const base = opts.base ?? DEFAULT_BASE_IRI;
  const prefixes = set.prefixes;
  const nodes = new Map<string, Pending>();
  const add = (id: string, label: string, props: Record<string, unknown>): Pending => {
    const clean: Record<string, unknown> = { type: label, title: props.name };
    for (const [k, v] of Object.entries(props)) if (v !== null && v !== undefined) clean[k] = v;
    const n = { id, props: clean, edges: [] };
    nodes.set(id, n);
    return n;
  };
  const link = (from: Pending, type: string, target: string, props: Props = {}) => {
    from.edges.push({ type, sign: 1, target, subpath: null, alias: null, props, line: from.edges.length, heading: null });
  };
  /** A type name used in a declaration: its node, made undeclared when no schema note declares it. */
  const typeRef = (name: string): string => {
    const id = schemaTypeId(name);
    if (!nodes.has(id)) add(id, 'tgs:SchemaType', { name, declared: false, builtin: BUILTIN_TYPES.has(name), abstract: false, openEdges: true });
    return id;
  };
  const edgeRef = (name: string): string => {
    const id = schemaEdgeTypeId(name);
    if (!nodes.has(id)) add(id, 'tgs:SchemaEdgeType', { name, declared: false, inverse: false, symmetric: false });
    return id;
  };
  /** The node of the schema note at `path`, made on first use. */
  const noteRef = (path: string): string => {
    const id = schemaFileId(path);
    if (!nodes.has(id)) add(id, SCHEMA_FILE, { name: (path.split('/').pop() ?? path).replace(/\.(md|adoc)$/i, ''), file: path });
    return id;
  };
  const property = (owner: Pending, edge: 'tgs:has_property' | 'tgs:has_attribute', p: PropertySchema, i: number, note: string) => {
    const id = `${owner.id}/${edge === 'tgs:has_property' ? 'property' : 'attribute'}:${p.name}`;
    add(id, 'tgs:SchemaProperty', {
      name: p.name,
      description: p.description,
      iri: iriOf(p, p.name, base, prefixes),
      note,
      kind: p.kind,
      many: p.many,
      required: p.required,
      values: p.values?.map(text),
      default: p.default === null || p.default === undefined ? null : text(p.default),
    });
    link(owner, edge, id, { order: i + 1 });
  };
  const element = (owner: Pending, e: ElementSchema, i: number, note: string) => {
    const id = `${owner.id}/element:${e.tag}`;
    const n = add(id, 'tgs:SchemaElement', { name: e.tag, description: e.description, note, required: e.required, many: e.many, node: e.node === true ? 'always' : e.node === false ? 'with-id' : 'auto' });
    link(owner, 'tgs:has_element', id, { order: i + 1 });
    e.types.forEach((t) => link(n, 'tgs:element_type', typeRef(t)));
    e.attributes.forEach((a, j) => property(n, 'tgs:has_attribute', a, j, note));
    e.elements.forEach((c, j) => element(n, c, j, note));
  };

  // Declared types first, so a name used before its declaration still gets the declared node.
  for (const t of set.declared.values()) {
    add(schemaTypeId(t.type), 'tgs:SchemaType', {
      name: t.type,
      description: t.description,
      iri: iriOf(t, t.type, base, prefixes),
      note: t.path,
      declared: true,
      builtin: BUILTIN_TYPES.has(t.type),
      abstract: t.abstract === true,
      openEdges: (set.schemas.get(t.type) ?? t).edges === null,
      aliases: t.aliases?.length ? t.aliases : null,
      template: t.template,
      ids: t.ids.length ? t.ids.map((r) => r.kind) : null,
      visualization: t.style ? JSON.stringify(t.style) : null,
    });
  }
  for (const e of set.edgeTypes.values()) {
    add(schemaEdgeTypeId(e.type), 'tgs:SchemaEdgeType', {
      name: e.type,
      description: e.description,
      iri: iriOf(e, e.type, base, prefixes),
      note: e.path,
      declared: true,
      inverse: false,
      symmetric: e.inverseEdge?.name === e.type,
      visualization: e.style ? JSON.stringify(e.style) : null,
    });
  }
  // The built-in types are always there, so every Section and code node of a joined graph has its type.
  for (const name of BUILTIN_TYPES) typeRef(name);

  for (const t of set.declared.values()) {
    const n = nodes.get(schemaTypeId(t.type))!;
    link(n, 'tgs:declared_by', noteRef(t.path));
    (t.is ?? []).forEach((s, i) => link(n, 'tgs:subtype_of', typeRef(s), { order: i + 1 }));
    t.properties.forEach((p, i) => property(n, 'tgs:has_property', p, i, t.path));
    const seen = new Map<string, number>();
    (t.edges ?? []).forEach((r, i) => {
      // The list form may name an edge type twice; the later ones get their position as a suffix.
      const k = seen.get(r.type) ?? 0;
      seen.set(r.type, k + 1);
      const id = `${n.id}/rule:${r.type}${k ? `@${i + 1}` : ''}`;
      const rule = add(id, 'tgs:SchemaEdgeRule', { name: r.type, description: r.description, note: t.path, many: r.many, required: r.required });
      link(n, 'tgs:allows_edge', id, { order: i + 1 });
      link(rule, 'tgs:rule_edge_type', edgeRef(r.type));
      for (const target of r.targets ?? []) link(rule, 'tgs:rule_target', typeRef(target));
    });
    (t.elements ?? []).forEach((e, i) => element(n, e, i, t.path));
    (t.sections ?? []).forEach((h, i) => {
      const id = `${n.id}/section:${h.heading}`;
      add(id, 'tgs:SchemaSection', { name: h.heading, description: h.description, note: t.path, required: h.required });
      link(n, 'tgs:has_section', id, { order: i + 1 });
    });
  }

  for (const e of set.edgeTypes.values()) {
    const n = nodes.get(schemaEdgeTypeId(e.type))!;
    link(n, 'tgs:declared_by', noteRef(e.path));
    for (const f of e.from ?? []) link(n, 'tgs:edge_from', typeRef(f));
    for (const t of e.to ?? []) link(n, 'tgs:edge_to', typeRef(t));
    e.properties.forEach((p, i) => property(n, 'tgs:has_property', p, i, e.path));
    const inv = e.inverseEdge;
    if (!inv) continue;
    if (inv.name === e.type) {
      link(n, 'tgs:inverse_of', n.id);
      continue;
    }
    // The inverse name is an edge name of its own, with the ends swapped.
    const i = add(schemaEdgeTypeId(inv.name), 'tgs:SchemaEdgeType', {
      name: inv.name,
      description: inv.description,
      iri: iriOf(inv, inv.name, base, prefixes),
      note: e.path,
      declared: true,
      inverse: true,
      symmetric: false,
      visualization: inv.style ? JSON.stringify(inv.style) : null,
    });
    link(i, 'tgs:inverse_of', n.id);
    link(i, 'tgs:declared_by', noteRef(e.path));
    for (const t of e.to ?? []) link(i, 'tgs:edge_from', typeRef(t));
    for (const f of e.from ?? []) link(i, 'tgs:edge_to', typeRef(f));
  }
  // Edge rules may name edge types nobody declares.
  for (const n of [...nodes.values()]) for (const e of n.edges) if (e.type === 'tgs:rule_edge_type') edgeRef(e.target);

  const graph = new Graph((l) => (nodes.has(l) ? l : null));
  graph.setTypeHierarchy(new Map(SCHEMA_LABELS.map((l) => [l, [SCHEMA_DECLARATION]])));
  for (const n of nodes.values()) graph.upsertNote({ path: n.id, text: '', frontmatter: n.props, edges: n.edges });
  for (const e of graph.edges()) e.literal = true;
  return graph;
}

/**
 * The file a host opens for a node: the node's own path, and for a node of the schema graph the schema note that
 * declares it. Null for a stub and for a declaration no note holds (a built-in or undeclared name), where opening the
 * node id would create or miss a file.
 */
// @tg: implements:: [[openspec:schema-graph#Opening a schema node]]
export function notePathOf(n: GraphNode): string | null {
  const own = (key: 'note' | 'file') => (typeof n.props[key] === 'string' ? (n.props[key] as string) : null);
  if (/^(type|edge):/.test(n.id) && n.labels.includes(SCHEMA_DECLARATION)) return own('note');
  if (n.id.startsWith('file:') && n.labels.includes(SCHEMA_FILE)) return own('file');
  return n.stub ? null : n.id;
}

export interface JoinOptions {
  /** The labels a node was written with (`Graph.writtenLabels`); other labels of a node are supertypes, and their `tgs:instance_of` edges are `inferred`. */
  writtenLabels?: (id: string) => string[];
}

/**
 * A view of a data graph joined with its schema graph: every node and edge of
 * both, plus a `tgs:instance_of` edge from each data node to the `tgs:SchemaType` of
 * every label it carries that the schema graph has (a declared type, a name a
 * declaration uses, `Section`, `CodeFile` or `CodeSymbol`), with `inferred: true`
 * when the label comes from a supertype. A label the ontology never names gets none. The data graph wins a
 * node id that both have; neither graph is changed.
 */
// @tg: implements:: [[openspec:schema-graph#Joined with the data]]
export function joinSchemaGraph(data: GraphView, schema: GraphView, opts: JoinOptions = {}): GraphView {
  return new JoinedView(data, schema, opts);
}

class JoinedView implements GraphView {
  private readonly instanceEdges = new Map<string, GraphEdge>();
  private readonly instanceOut = new Map<string, GraphEdge[]>();
  private readonly instanceIn = new Map<string, GraphEdge[]>();

  constructor(
    private readonly data: GraphView,
    private readonly schema: GraphView,
    opts: JoinOptions,
  ) {
    for (const n of data.nodes()) {
      if (n.stub) continue;
      const written = opts.writtenLabels ? new Set(opts.writtenLabels(n.id)) : null;
      for (const label of n.labels) {
        const target = schemaTypeId(label);
        if (!schema.node(target) || data.node(target)) continue;
        const e: GraphEdge = { id: `${INSTANCE_OF}:${n.id}->${target}`, type: INSTANCE_OF, sign: 1, source: n.id, target, props: { inferred: written ? !written.has(label) : false }, heading: null, line: 0, literal: true };
        this.instanceEdges.set(e.id, e);
        this.instanceOut.set(n.id, [...(this.instanceOut.get(n.id) ?? []), e]);
        this.instanceIn.set(target, [...(this.instanceIn.get(target) ?? []), e]);
      }
    }
  }

  /** A schema node the data graph does not shadow. */
  private schemaNode(id: string): GraphNode | undefined {
    return this.data.node(id) ? undefined : this.schema.node(id);
  }

  get size(): { nodes: number; edges: number } {
    let nodes = this.data.size.nodes;
    for (const n of this.schema.nodes()) if (!this.data.node(n.id)) nodes++;
    let edges = this.data.size.edges + this.instanceEdges.size;
    for (const e of this.schema.edges()) if (this.schemaNode(e.source) && this.schemaNode(e.target)) edges++;
    return { nodes, edges };
  }

  *nodes(): IterableIterator<GraphNode> {
    yield* this.data.nodes();
    for (const n of this.schema.nodes()) if (!this.data.node(n.id)) yield n;
  }

  *edges(): IterableIterator<GraphEdge> {
    yield* this.data.edges();
    for (const e of this.schema.edges()) if (this.schemaNode(e.source) && this.schemaNode(e.target)) yield e;
    yield* this.instanceEdges.values();
  }

  node(id: string): GraphNode | undefined {
    return this.data.node(id) ?? this.schema.node(id);
  }

  edge(id: string): GraphEdge | undefined {
    const d = this.data.edge(id);
    if (d) return d;
    const s = this.schema.edge(id);
    if (s && this.schemaNode(s.source) && this.schemaNode(s.target)) return s;
    return this.instanceEdges.get(id);
  }

  outEdges(nodeId: string): GraphEdge[] {
    if (this.data.node(nodeId)) return [...this.data.outEdges(nodeId), ...(this.instanceOut.get(nodeId) ?? [])];
    return this.schema.outEdges(nodeId).filter((e) => this.schemaNode(e.target));
  }

  inEdges(nodeId: string): GraphEdge[] {
    if (this.data.node(nodeId)) return this.data.inEdges(nodeId);
    return [...this.schema.inEdges(nodeId).filter((e) => this.schemaNode(e.source)), ...(this.instanceIn.get(nodeId) ?? [])];
  }
}

/** Which graph a query runs on: the data alone (`off`), the data joined with its ontology (`join`), or the ontology alone (`only`). */
export type OntologyMode = 'off' | 'join' | 'only';
export const ONTOLOGY_MODES: readonly OntologyMode[] = ['off', 'join', 'only'];

/**
 * The graph a query with `mode` runs on, for any host: `data` itself, its join with
 * the schema graph of `set`, or the schema graph alone. `schema` reuses a schema
 * graph the host has cached for `set`.
 */
// @tg: implements:: [[openspec:schema-graph#Joined with the data]]
export function queryView(data: Graph, set: SchemaSet, mode: OntologyMode, schema?: Graph): GraphView {
  if (mode === 'off') return data;
  const s = schema ?? schemaGraph(set);
  return mode === 'only' ? s : joinSchemaGraph(data, s, { writtenLabels: (id) => data.writtenLabels(id) });
}
