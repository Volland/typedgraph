import type { Expr, Pattern, Query } from '../cypher/ast.js';
import { LINK_EDGE_TYPE } from '../edges/parse.js';
import { ELEMENT_LABEL } from '../elements/nodes.js';
import { SPEC_LABELS } from '../openspec/frameworks.js';
import { BUILTIN_TYPES } from '../schema/schema.js';

/** Labels tg gives nodes itself, whatever the ontology declares. */
export const GRAPH_LABELS: ReadonlySet<string> = new Set([...BUILTIN_TYPES, ELEMENT_LABEL, 'Requirement', 'Scenario', 'Decision', 'Session', 'Episode', 'SessionRef', ...SPEC_LABELS]);

/** Edge types tg makes itself, whatever the ontology declares. */
export const GRAPH_EDGE_TYPES: ReadonlySet<string> = new Set(['contains', 'references', 'includes', LINK_EDGE_TYPE, 'supersedes', 'amends', 'episode_of', 'touched']);

/** The labels and edge types a parsed query names, in its patterns and in label tests such as `n:Decision`. */
// @tg: implements:: [[openspec:tg-roles#Roles checked against the ontology]]
export function queryNames(q: Query): { labels: string[]; edgeTypes: string[] } {
  const labels = new Set<string>();
  const edgeTypes = new Set<string>();
  const expr = (e: Expr | null): void => {
    if (!e) return;
    switch (e.k) {
      case 'labels':
        for (const l of e.labels) labels.add(l);
        return expr(e.obj);
      case 'prop':
        return expr(e.obj);
      case 'index':
        expr(e.obj);
        return expr(e.idx);
      case 'list':
        return e.items.forEach(expr);
      case 'map':
        return e.entries.forEach(([, v]) => expr(v));
      case 'call':
        return e.args.forEach(expr);
      case 'agg':
        return expr(e.arg);
      case 'not':
      case 'neg':
      case 'isnull':
        return expr(e.e);
      case 'bin':
        expr(e.l);
        return expr(e.r);
      case 'lit':
      case 'param':
      case 'var':
        return;
    }
  };
  const pattern = (p: Pattern): void => {
    for (const n of p.nodes) {
      for (const l of n.labels) labels.add(l);
      for (const [, v] of n.props) expr(v);
    }
    for (const r of p.rels) {
      for (const t of r.types) edgeTypes.add(t);
      for (const [, v] of r.props) expr(v);
    }
  };
  for (const c of q.clauses) {
    if (c.k === 'match') {
      c.patterns.forEach(pattern);
      expr(c.where);
      continue;
    }
    for (const it of c.proj.items) expr(it.expr);
    for (const o of c.proj.order) expr(o.expr);
    expr(c.proj.skip);
    expr(c.proj.limit);
    expr(c.proj.where);
  }
  return { labels: [...labels], edgeTypes: [...edgeTypes] };
}
