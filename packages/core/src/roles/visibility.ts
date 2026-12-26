import { BuiltinEngine } from '../cypher/engine.js';
import { CypherError } from '../cypher/lexer.js';
import { NodeRef, PathRef, type Value } from '../cypher/values.js';
import { ELEMENT_LABEL } from '../elements/nodes.js';
import type { Graph, GraphNode } from '../graph/graph.js';
import { configFolder, primaryTypes, withSupertypes, type SchemaSet } from '../schema/schema.js';
import { DEFAULT_ROLE_OUTSIDE, type RoleConfig } from './role.js';

/** How a role sees one node: whole, as type and title, as type and opaque id, or not at all. */
export type Appearance = 'visible' | 'title' | 'marker' | 'silent';

/** A role that cannot be evaluated: a query that fails, or one that returns something other than nodes. */
export class RoleError extends Error {}

/** A role whose queries together ran longer than the limit its reader set. */
export class RoleTimeoutError extends RoleError {}

export interface RoleVisibilityOptions {
  /** How long all queries of the role may run together, in milliseconds. Without it each query has ten seconds. */
  timeoutMs?: number;
}

const QUERY_TIMEOUT_MS = 10_000;

const isCodeNode = (n: GraphNode): boolean => n.labels.includes('CodeFile') || n.labels.includes('CodeSymbol');
const isElementNode = (n: GraphNode): boolean => n.labels.includes(ELEMENT_LABEL);

/** The nodes in one returned value; anything but nodes, paths, lists of these and null is an error. */
function nodeIds(v: Value, column: string, out: Set<string>): void {
  if (v === null) return;
  if (v instanceof NodeRef) out.add(v.id);
  else if (v instanceof PathRef) for (const n of v.nodes) out.add(n.id);
  else if (Array.isArray(v)) for (const x of v) nodeIds(x, column, out);
  else throw new RoleError(`"${column}" is not a node; a query of a role must return nodes or paths`);
}

const tooSlow = (ms: number): string => `too slow: its queries take longer than ${ms / 1000} s`;

/** The node ids the queries return, combined. */
function runQueries(graph: Graph, queries: readonly string[], schemas: SchemaSet | undefined, limitMs: number | undefined): Set<string> {
  const out = new Set<string>();
  const deadline = limitMs === undefined ? Infinity : Date.now() + limitMs;
  // The engine reads 0 as no limit, so a used-up limit leaves the next query one millisecond.
  const engine = new BuiltinEngine(graph, () => ({ timeoutMs: limitMs === undefined ? QUERY_TIMEOUT_MS : Math.max(1, deadline - Date.now()), ...(schemas ? { schemas } : {}) }));
  queries.forEach((query, i) => {
    try {
      const { columns, rows } = engine.run(query);
      // The engine reads the clock only while it matches, so a query can end past the limit without an error.
      if (Date.now() > deadline) throw new RoleTimeoutError(tooSlow(limitMs!));
      for (const row of rows) row.forEach((v, c) => nodeIds(v, columns[c]!.name, out));
    } catch (e) {
      if (e instanceof RoleTimeoutError) throw e;
      if (limitMs !== undefined && e instanceof CypherError && e.kind === 'timeout') throw new RoleTimeoutError(tooSlow(limitMs));
      if (!(e instanceof RoleError) && !(e instanceof CypherError)) throw e;
      const at = e instanceof CypherError && e.line > 0 ? ` (line ${e.line}, column ${e.column})` : '';
      throw new RoleError(`"select" query ${i + 1}: ${e.message}${at}`);
    }
  });
  return out;
}

/** The section, requirement or scenario that holds an element node; any other node is its own holder. */
function holderOf(graph: Graph, id: string): string {
  let at = id;
  for (const seen = new Set<string>(); !seen.has(at); ) {
    seen.add(at);
    const n = graph.node(at);
    if (!n || !isElementNode(n) || typeof n.props.owner !== 'string') break;
    at = n.props.owner;
  }
  return at;
}

/** The nodes the queries select: elements stand for their holder, and a spec requirement brings its scenarios. */
// @tg: implements:: [[openspec:tg-roles#Role selection]]
function selectedIds(graph: Graph, queries: readonly string[], schemas: SchemaSet | undefined, limitMs: number | undefined): Set<string> {
  const out = new Set([...runQueries(graph, queries, schemas, limitMs)].map((id) => holderOf(graph, id)));
  for (const id of [...out]) {
    if (!graph.node(id)?.labels.includes('Requirement')) continue;
    for (const e of graph.outEdges(id)) {
      const labels = graph.node(e.target)?.labels ?? [];
      // A child section is not a scenario of its parent, whatever type its file has.
      if (e.type === 'contains' && labels.includes('Scenario') && !labels.includes('Section')) out.add(e.target);
    }
  }
  return out;
}

/** The nodes a role never sees: in an excluded folder, of an excluded type or a subtype, or contained in such a node. */
// @tg: implements:: [[openspec:tg-roles#Role exclusion]]
// @tg: implements:: [[openspec:tg-roles#Ids of visible nodes]]
function excludedIds(graph: Graph, role: RoleConfig, schemas: SchemaSet | undefined): Set<string> {
  // Folders compare without case, so `docs/Private` also covers `docs/private`: a slip hides more, never less.
  const folders = (role.exclude?.folders ?? []).map((f) => `${configFolder(f).split('/').filter((p) => p && p !== '.').join('/')}/`.toLowerCase());
  const types = new Set(primaryTypes(role.exclude?.types ?? [], schemas?.aliases));
  const out = new Set<string>();
  if (!folders.length && !types.size) return out;
  for (const n of graph.nodes()) {
    if (isCodeNode(n)) continue;
    // A note's id is its path; a section, requirement or element names its file.
    const paths = [n.id, n.props.file].filter((p): p is string => typeof p === 'string').map((p) => p.toLowerCase());
    const labels = schemas ? withSupertypes(n.labels, schemas) : n.labels;
    if (folders.some((f) => paths.some((p) => p.startsWith(f))) || labels.some((l) => types.has(l))) out.add(n.id);
  }
  // A Set visits what is added while it is walked, so this reaches every depth.
  for (const id of out) for (const e of graph.outEdges(id)) if (e.type === 'contains') out.add(e.target);
  return out;
}

/**
 * How a role sees each node of a graph: visible means selected by its queries and not excluded by its rules. It takes
 * any graph, of sections and specs or of notes. Throws a {@link RoleError} when a query cannot be used, and a
 * {@link RoleTimeoutError} when the queries pass `timeoutMs`.
 */
export function roleVisibility(graph: Graph, role: RoleConfig, schemas?: SchemaSet, options: RoleVisibilityOptions = {}): Map<string, Appearance> {
  const selected = role.select ? selectedIds(graph, role.select, schemas, options.timeoutMs) : null;
  const excluded = excludedIds(graph, role, schemas);
  const outside = role.outside ?? DEFAULT_ROLE_OUTSIDE;
  const out = new Map<string, Appearance>();
  for (const n of graph.nodes()) {
    // @tg: implements:: [[openspec:tg-roles#Code stays visible]]
    if (isCodeNode(n)) out.set(n.id, 'visible');
    else if (excluded.has(n.id)) out.set(n.id, outside === 'silent' ? 'silent' : 'marker');
    else out.set(n.id, !selected || selected.has(holderOf(graph, n.id)) ? 'visible' : outside);
  }
  return out;
}
