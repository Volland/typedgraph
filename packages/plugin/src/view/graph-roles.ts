import { RoleError, roleVisibility, TG_CONFIG_PATH, type Graph, type RoleConfig, type SchemaSet } from '@typedgraph/core';
import type { GraphElements } from '@typedgraph/graph-ui';
import type { ProjectRoles } from '../tg-config';

/** How long all queries of one role may run together, in milliseconds: they run on the interface thread. */
export const ROLE_LIMIT_MS = 1000;

/** What a role sees of the vault, or why it cannot be used. */
export type RoleSight = { visible: ReadonlySet<string>; notes: number; reason?: undefined } | { reason: string };

/** A line of the picker. `notes` is null until the role is evaluated; `reason` says why it cannot be chosen. */
export interface RoleRow {
  name: string;
  purpose: string;
  notes: number | null;
  reason: string | null;
}

/** The elements a chosen role leaves in the view, and what the view says about it. */
export interface RoleResult {
  elements: GraphElements;
  /** Nodes of the current view the role hides, not counting the followed note. */
  hidden: number;
  /** The followed note stays although the role does not see it. */
  followedOutside: boolean;
  /** Why the chosen role cannot be used, or null. */
  reason: string | null;
}

export interface RoleSource {
  graph(): Graph;
  schemas(): SchemaSet;
  roles(): ProjectRoles;
}

const NOT_NOTES = ['CodeFile', 'CodeSymbol', 'Element'];

/**
 * The role chosen in a Graph view and what each role sees. Visibility is computed on the whole vault graph, because a
 * query may pass through notes that are not drawn, and kept until the graph or the config changes.
 */
// @tg: implements:: [[visualization#Graph view filters#Roles in the Graph view]] {since: "0.43"}
// @lat: [[visualization#Graph view filters#Roles in the Graph view]]
// @tg: implements:: [[openspec:graph-view#Role picker]]
// @tg: implements:: [[openspec:graph-view#Roles that cannot be used]]
export class ViewRoles {
  /** The chosen role, or null for "Everything". It lasts while the view is open. */
  chosen: string | null = null;
  private readonly sights = new Map<string, { version: number; schemas: SchemaSet; role: RoleConfig; sight: RoleSight }>();

  constructor(
    private readonly source: RoleSource,
    private readonly limitMs = ROLE_LIMIT_MS,
  ) {}

  /** What a role sees now. A role that cannot be used says why; it never falls back to everything. */
  sight(name: string): RoleSight {
    const { roles, errors, error } = this.source.roles();
    if (error !== null) return { reason: error };
    const broken = errors.get(name);
    if (broken !== undefined) return { reason: broken };
    const role = Object.hasOwn(roles, name) ? roles[name] : undefined;
    if (!role) return { reason: `it is no longer declared in ${TG_CONFIG_PATH}` };
    const graph = this.source.graph();
    const schemas = this.source.schemas();
    const last = this.sights.get(name);
    if (last && last.version === graph.version && last.schemas === schemas && last.role === role) return last.sight;
    const sight = evaluate(graph, role, schemas, this.limitMs);
    this.sights.set(name, { version: graph.version, schemas, role, sight });
    return sight;
  }

  /** The declared roles as last evaluated, usable ones first; a count may be from before the latest edit. */
  rows(): RoleRow[] {
    const { roles, errors } = this.source.roles();
    const usable = Object.entries(roles).map(([name, role]): RoleRow => {
      const last = this.sights.get(name);
      const sight = last?.role === role ? last.sight : null;
      return { name, purpose: role.purpose, notes: sight && sight.reason === undefined ? sight.notes : null, reason: sight?.reason ?? null };
    });
    return [...usable, ...[...errors].map(([name, reason]): RoleRow => ({ name, purpose: '', notes: null, reason }))];
  }

  /** Why no role can be read at all, or null. */
  error(): string | null {
    return this.source.roles().error;
  }

  /**
   * Leave only what the chosen role sees, plus the followed note. With a role that cannot be used nothing else is
   * left, so a broken role never looks like a small graph or like everything.
   */
  // @tg: implements:: [[openspec:graph-view#Role with other filters]]
  apply(g: GraphElements, followed: string | null): RoleResult {
    if (this.chosen === null) return { elements: g, hidden: 0, followedOutside: false, reason: null };
    const sight = this.sight(this.chosen);
    const sees = (id: string) => sight.reason === undefined && sight.visible.has(id);
    const nodes = g.nodes.filter((n) => sees(n.id) || n.id === followed);
    const keep = new Set(nodes.map((n) => n.id));
    return {
      elements: { nodes, edges: g.edges.filter((e) => keep.has(e.source) && keep.has(e.target)) },
      hidden: g.nodes.length - nodes.length,
      followedOutside: followed !== null && keep.has(followed) && !sees(followed),
      reason: sight.reason ?? null,
    };
  }

  /** True when the chosen role sees the node, or none is chosen. */
  sees(id: string): boolean {
    if (this.chosen === null) return true;
    const sight = this.sight(this.chosen);
    return sight.reason === undefined && sight.visible.has(id);
  }
}

function evaluate(graph: Graph, role: RoleConfig, schemas: SchemaSet, timeoutMs: number): RoleSight {
  try {
    const visible = new Set<string>();
    let notes = 0;
    for (const [id, appearance] of roleVisibility(graph, role, schemas, { timeoutMs })) {
      if (appearance !== 'visible') continue;
      visible.add(id);
      const n = graph.node(id)!;
      if (!n.stub && !n.labels.some((l) => NOT_NOTES.includes(l))) notes++;
    }
    return { visible, notes };
  } catch (e) {
    if (e instanceof RoleError) return { reason: e.message };
    throw e;
  }
}

/** What the view says about its role, in one line that stays when the controls are closed. */
// @tg: implements:: [[openspec:graph-view#Chosen role stays visible]]
export function roleLine(name: string, r: Pick<RoleResult, 'hidden' | 'followedOutside' | 'reason'>): string {
  if (r.reason !== null) return `Role ${name} cannot be used: ${r.reason}`;
  return `Role ${name}: ${r.hidden} ${r.hidden === 1 ? 'node' : 'nodes'} of this view hidden${r.followedOutside ? '; the followed note is outside the role' : ''}`;
}

/** What the view says about its role over a table, whose rows may count notes the role hides. */
// @tg: implements:: [[openspec:graph-view#Role with other filters]]
export const roleTableNotice = (name: string): string => `Role ${name} does not apply to tables: this one covers every note.`;

/** What the Graph view lends the controls panel so it can offer the roles. */
export interface RoleHost {
  roles: ViewRoles;
  choose(name: string | null): void;
  /** The controls were opened: evaluate the roles whose numbers are missing or old. */
  opened(): void;
  /** Call `fn` when the rows changed; `isOpen` says whether anyone can see them. */
  onRows(fn: () => void, isOpen: () => boolean): void;
}

/** The "Role" section of the controls panel; hidden while the project declares no role. */
// @tg: implements:: [[openspec:graph-view#Role picker]]
export function renderRoles(section: HTMLElement, host: HTMLElement, roleHost: RoleHost): void {
  const { roles } = roleHost;
  const rows = roles.rows();
  const error = roles.error();
  section.toggleClass('obsigraph-hidden', rows.length === 0 && error === null);
  host.empty();
  if (error !== null) host.createDiv({ cls: 'obsigraph-controls-hint', text: error });
  const option = (name: string | null, text: string, count: string, disabled = false) => {
    const row = host.createDiv({ cls: 'obsigraph-controls-row' });
    const label = row.createEl('label', { cls: `obsigraph-controls-type${disabled ? ' obsigraph-muted' : ''}` });
    const input = label.createEl('input', { type: 'radio' });
    input.checked = roles.chosen === name;
    input.disabled = disabled;
    label.createSpan({ text });
    row.createSpan({ cls: 'obsigraph-controls-value', text: count });
    input.addEventListener('change', () => roleHost.choose(name));
  };
  if (rows.length) option(null, 'Everything', '');
  for (const r of rows) {
    option(r.name, r.name, r.reason !== null ? 'unavailable' : r.notes === null ? '…' : String(r.notes), r.reason !== null);
    const hint = r.reason ?? r.purpose;
    if (hint) host.createDiv({ cls: 'obsigraph-controls-hint', text: hint });
  }
}
