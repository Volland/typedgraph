import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  cutElements, CypherError, DEFAULT_ROLE_BUDGET, DEFAULT_ROLE_OUTSIDE, edgeNames, ELEMENT_LABEL, GRAPH_EDGE_TYPES, GRAPH_LABELS, hiddenLabel, isSessionTarget, isSpecTarget, markdownTarget, markerOf, nodeTypeOf,
  parseQuery, queryNames, redactLinks, RoleError, roleVisibility, TG_CONFIG_PATH, type Appearance, type Graph, type GraphNode, type LinkRedaction, type RoleConfig, type SchemaSet, type SourceLine,
} from '@typedgraph/core';
import { fence, HEADER } from './context.mjs';
import { intentGraph, isCode, locOf } from './intent.mjs';
import type { Project } from './project.mjs';
import { suggestName } from './suggest-name.mjs';

/** A role that cannot be shown, or a wrong name, marker or change: exit 2 with the message. */
export class RoleInputError extends Error {}

const CHARS_PER_TOKEN = 4;
const tokensOf = (text: string): number => Math.ceil(text.length / CHARS_PER_TOKEN);

/** Nodes a role is not about: they stand for sessions, or for a link that reaches nothing. */
const NOT_INTENT = ['Session', 'Episode', 'SessionRef', ELEMENT_LABEL];

type Kind = 'section' | 'requirement' | 'scenario' | 'note';

/** What a node counts as, or null when it is no intent of its own: code, an element inside a section, a session or a stub. */
function kindOf(graph: Graph, n: GraphNode): Kind | null {
  if (n.stub || isCode(graph, n.id) || n.labels.some((l) => NOT_INTENT.includes(l))) return null;
  if (n.labels.includes('Section')) return 'section';
  if (typeof n.props.scenario === 'string' && n.props.scenario === n.id) return 'scenario';
  if (typeof n.props.requirement === 'string' && n.props.requirement === n.id) return 'requirement';
  return 'note';
}

/** A visible section, requirement, scenario or note. */
export interface RoleNode {
  id: string;
  type: string;
  kind: Kind;
  file: string | null;
  line: number | null;
}

export interface RoleItem extends RoleNode {
  /** Its whole text, with links to hidden nodes redacted. */
  text: string;
}

/** What a role sees of a project, ready to print. */
export interface RoleView {
  name: string;
  purpose: string;
  outside: string;
  budget: number;
  visible: RoleNode[];
  /** Hidden nodes per type. */
  hidden: Record<string, number>;
  /** The visible sections, requirements and scenarios with their text; AsciiDoc notes have none here. */
  items: RoleItem[];
  /** Estimated tokens of the text `--content` prints for the role. */
  tokens: number;
}

const slug = (s: string): string => s.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');

/** The roles of a project over its intent graph, evaluated on demand; nothing is stored. */
export class ProjectRoles {
  readonly graph: Graph;
  private readonly links = new Map<string, string[]>();

  constructor(private readonly project: Project) {
    this.graph = intentGraph(project);
  }

  /** The usable role with this name. Never falls back to showing everything: a broken or unknown one throws. */
  // @tg: implements:: [[openspec:tg-roles#Broken role is unusable]]
  static find(project: Project, name: string): RoleConfig {
    const { names, roles, errors } = declaredRoles(project);
    const error = errors.get(name);
    if (error !== undefined) throw new RoleInputError(`role "${name}" cannot be used: ${error} (${TG_CONFIG_PATH})`);
    const role = roles.get(name);
    if (role) return role;
    if (!names.length) throw new RoleInputError(`no role "${name}": no roles are declared in ${TG_CONFIG_PATH}`);
    const near = suggestName(name, names);
    throw new RoleInputError(`no role "${name}"${near ? `; did you mean "${near}"?` : '.'} Declared roles: ${names.join(', ')}`);
  }

  /** What a role sees; `without` leaves out the pending text of a change that is shown as the review subject. */
  view(name: string, role: RoleConfig, without?: string): RoleView {
    let seen: Map<string, Appearance>;
    try {
      seen = roleVisibility(this.graph, role, this.project.schemas());
    } catch (e) {
      if (e instanceof RoleError) throw new RoleInputError(`role "${name}" cannot be used: ${e.message}`);
      throw e;
    }
    const visible: RoleNode[] = [];
    const hidden: Record<string, number> = {};
    for (const n of this.graph.nodes()) {
      const kind = kindOf(this.graph, n);
      if (!kind) continue;
      const type = nodeTypeOf(this.graph, n.id);
      const { file, line } = locOf(this.graph, n.id);
      if (without !== undefined && file?.startsWith(`${CHANGES_DIR}/${without}/`)) continue;
      if (seen.get(n.id) === 'visible') visible.push({ id: n.id, type, kind, file: file ?? (kind === 'note' ? n.id : null), line });
      else hidden[type] = (hidden[type] ?? 0) + 1;
    }
    const cuts = this.hiddenElements(name, seen);
    const items = visible.flatMap((v): RoleItem[] => {
      const lines = this.sourceOf(v);
      if (!lines) return [];
      const text = cutElements(lines, cuts.get(v.file ?? '') ?? []).map((l) => l.text).join('\n').trim();
      return [{ ...v, text: redactLinks(text, this.redaction(name, seen, v.file)) }];
    });
    const view: RoleView = { name, purpose: role.purpose, outside: role.outside ?? DEFAULT_ROLE_OUTSIDE, budget: role.budget ?? DEFAULT_ROLE_BUDGET, visible, hidden, items, tokens: 0 };
    view.tokens = tokensOf(itemsMarkdown(view));
    return view;
  }

  /** The nodes a marker stands for now: usually one, several when their digits collide. */
  // @tg: implements:: [[openspec:tg-roles#Marker resolution]]
  marked(role: string, marker: string): RoleNode[] {
    const out: RoleNode[] = [];
    for (const n of this.graph.nodes()) {
      if (n.stub || isCode(this.graph, n.id) || markerOf(role, n.id) !== marker) continue;
      const { file, line } = locOf(this.graph, n.id);
      out.push({ id: n.id, type: nodeTypeOf(this.graph, n.id), kind: kindOf(this.graph, n) ?? 'section', file, line });
    }
    return out;
  }

  /** The full source of a visible node; null for an AsciiDoc note, whose cross references are not redacted. */
  // @tg: implements:: [[openspec:tg-roles#Role content]]
  private sourceOf(v: RoleNode): readonly SourceLine[] | null {
    if (v.kind === 'note') return null;
    if (v.kind !== 'section') return this.project.specIndex()?.source(v.id)?.lines ?? null;
    const s = this.project.index().section(v.id);
    const text = s && this.project.text(s.filePath);
    return s && typeof text === 'string' ? text.split(/\r?\n/).slice(s.startLine - 1, s.endLine).map((t, i) => ({ line: s.startLine + i, text: t })) : null;
  }

  /** The hidden element nodes of each file, with what stands in their place. */
  private hiddenElements(role: string, seen: ReadonlyMap<string, Appearance>): Map<string, { line: number; endLine: number; label: string | null }[]> {
    const out = new Map<string, { line: number; endLine: number; label: string | null }[]>();
    for (const n of this.graph.nodes()) {
      const appearance = seen.get(n.id);
      if (!n.labels.includes(ELEMENT_LABEL) || !appearance || appearance === 'visible') continue;
      const { file, line, endLine } = n.props as { file: string; line: number; endLine: number };
      out.set(file, [...(out.get(file) ?? []), { line, endLine, label: hiddenLabel(this.graph, role, n.id, appearance) }]);
    }
    return out;
  }

  private redaction(role: string, seen: ReadonlyMap<string, Appearance>, file: string | null): LinkRedaction {
    return {
      resolve: (target, kind) => this.linked(target, kind, file),
      appearance: (id) => seen.get(id) ?? 'visible',
      marker: (id) => hiddenLabel(this.graph, role, id, 'marker')!,
    };
  }

  /** The graph nodes a written link names. */
  private linked(target: string, kind: 'wiki' | 'markdown', file: string | null): string[] {
    const key = `${kind}\0${kind === 'markdown' ? file : ''}\0${target}`;
    let ids = this.links.get(key);
    if (!ids) this.links.set(key, (ids = (kind === 'wiki' ? this.wikiTarget(target) : this.markdownLink(target, file)).filter((id) => this.graph.node(id))));
    return ids;
  }

  private wikiTarget(target: string): string[] {
    if (!target || isSessionTarget(target)) return [];
    // A link that reaches nothing may still name a hidden node above it, so its shorter forms are tried too.
    const above = () => (target.includes('#') ? this.wikiTarget(target.slice(0, target.lastIndexOf('#')).trim()) : []);
    if (isSpecTarget(target)) {
      const specs = this.project.specIndex();
      const element = specs?.element(target)?.id;
      if (element) return [element];
      const r = specs?.resolve(target);
      return r?.kind === 'requirement' ? [r.requirement.id] : r?.kind === 'scenario' ? [r.scenario.id] : above();
    }
    const index = this.project.index();
    const r = index.resolve(target);
    // A section of an AsciiDoc note stands for the note, which is the node.
    const nodeOf = (id: string) => (this.graph.node(id) ? id : id.split('#')[0]!);
    if (r.kind === 'section' || r.kind === 'element') return [nodeOf(r.id)];
    if (r.kind === 'ambiguous') return r.candidates.flatMap((c) => { const s = index.resolve(c); return s.kind === 'section' || s.kind === 'element' ? [nodeOf(s.id)] : []; });
    return r.kind === 'missing' ? above() : [];
  }

  private markdownLink(dest: string, file: string | null): string[] {
    const raw = dest.replace(/^<|>$/g, '').trim();
    const at = raw.startsWith('#') ? { target: file ?? '', subpath: raw.slice(1) } : markdownTarget(raw, file);
    if (!at) return [];
    const parsed = this.project.index().files.get(at.target);
    if (parsed) {
      const s = at.subpath ? parsed.flat.find((x) => slug(x.heading) === slug(at.subpath!)) : undefined;
      return [s?.id ?? parsed.flat[0]?.id ?? ''];
    }
    const reqs = this.project.specIndex()?.requirements().filter((r) => r.file === at.target) ?? [];
    if (at.subpath) {
      const names = new Set([slug(at.subpath), slug(at.subpath).replace(/^(?:requirement|scenario)-+/, '')]);
      const hits = reqs.flatMap((r) => [r, ...r.scenarios]).filter((x) => names.has(slug(x.name)));
      if (hits.length) return hits.map((h) => h.id);
    }
    // A decision record is one node, so a link to its file names it; other spec files hold many.
    return reqs.length === 1 ? [reqs[0]!.id] : reqs.length ? [] : [at.target];
  }
}

/** The roles of the config, usable and broken, in the order they are written. Throws when none can be read. */
// @tg: implements:: [[openspec:tg-roles#Broken role is unusable]]
export function declaredRoles(project: Project): { names: string[]; roles: Map<string, RoleConfig>; errors: ReadonlyMap<string, string> } {
  const { config, roleErrors, rolesError } = project.config();
  if (rolesError !== undefined) throw new RoleInputError(rolesError);
  const roles = new Map(Object.entries(config.roles ?? {}));
  const errors = roleErrors ?? new Map<string, string>();
  return { names: [...roles.keys(), ...errors.keys()], roles, errors };
}

// ---- the text a role reads ----------------------------------------------------------------------------------------

const quoted = (text: string, lang: string): string => {
  const f = fence(text);
  return `${f}${lang}\n${text}\n${f}\n`;
};

const itemMarkdown = (i: RoleItem): string => `\n- ${i.type}: ${i.id}${i.file ? ` — ${i.file}${i.line ? `:${i.line}` : ''}` : ''}\n${quoted(i.text, 'text')}`;

function itemsMarkdown(v: RoleView): string {
  const notes = v.visible.filter((n) => n.kind === 'note');
  return `${HEADER}\nRole ${v.name}: ${v.purpose}\n${v.items.map(itemMarkdown).join('')}${notes.length ? `\nAsciiDoc notes, named only: ${notes.map((n) => n.id).join(', ')}\n` : ''}${v.items.length || notes.length ? '' : '\nThis role sees nothing.\n'}`;
}

/** The draft an agent behind a role is asked to judge: one active OpenSpec change, as written. */
export interface ReviewSubject {
  change: string;
  files: { path: string; text: string }[];
  tokens: number;
}

const CHANGES_DIR = 'openspec/changes';
const FIRST_FILES = ['proposal.md', 'design.md', 'tasks.md'];

/** Every Markdown file of an active change: proposal, design and tasks first, then the rest by path. */
// @tg: implements:: [[openspec:tg-roles#Review subject]]
export function reviewSubject(project: Project, change: string): ReviewSubject {
  const dir = join(project.root, CHANGES_DIR);
  let active: string[] = [];
  try {
    active = readdirSync(dir).filter((d) => d !== 'archive' && statSync(join(dir, d)).isDirectory()).sort();
  } catch {
    // No OpenSpec changes.
  }
  if (!active.includes(change)) throw new RoleInputError(`no active OpenSpec change "${change}". ${active.length ? `Active changes: ${active.join(', ')}` : `${CHANGES_DIR}/ has none`}`);
  const rank = (f: string) => (FIRST_FILES.includes(f) ? FIRST_FILES.indexOf(f) : FIRST_FILES.length);
  const names = readdirSync(join(dir, change), { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.toLowerCase().endsWith('.md'));
  const files = names.sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1)).flatMap((f) => {
    const path = `${CHANGES_DIR}/${change}/${f}`;
    const text = project.text(path);
    return text === null ? [] : [{ path, text }];
  });
  const subject: ReviewSubject = { change, files, tokens: 0 };
  subject.tokens = tokensOf(subjectMarkdown(subject));
  return subject;
}

const subjectMarkdown = (s: ReviewSubject): string => `Draft under review: the change ${s.change}, whole and as written.\n${s.files.map((f) => `\n- ${f.path}\n${quoted(f.text.replace(/\n$/, ''), 'markdown')}`).join('')}`;

/** What `tg role show --content` prints: the role's text, its size, then the draft with its own size. */
// @tg: implements:: [[openspec:tg-roles#Role content]]
export function contentMarkdown(v: RoleView, subject: ReviewSubject | null): string {
  const over = v.tokens > v.budget ? `, larger than its budget of ${v.budget}` : ` of a budget of ${v.budget}`;
  const size = `\nEstimated size of the role's text: ${v.tokens} tokens${over}.\n`;
  return `${itemsMarkdown(v)}${size}${subject ? `\n---\n\n${subjectMarkdown(subject)}\nEstimated size of the draft: ${subject.tokens} tokens.\n` : ''}`;
}

// ---- checks against the ontology ----------------------------------------------------------------------------------

export type RoleFindingKind = 'role-invalid' | 'role-unknown-name' | 'role-empty';
export interface RoleFinding {
  kind: RoleFindingKind;
  message: string;
}

/** What is wrong with the declared roles: broken, naming what does not exist, or seeing no intent. */
// @tg: implements:: [[openspec:tg-roles#Roles checked against the ontology]]
export function roleFindings(project: Project, set: SchemaSet): RoleFinding[] {
  let declared: ReturnType<typeof declaredRoles>;
  try {
    declared = declaredRoles(project);
  } catch (e) {
    if (e instanceof RoleInputError) return [{ kind: 'role-invalid', message: `no role can be read: ${e.message}` }];
    throw e;
  }
  const out: RoleFinding[] = [...declared.errors].map(([name, error]) => ({ kind: 'role-invalid', message: `role "${name}" cannot be used: ${error}` }));
  if (!declared.roles.size) return out;
  const types = new Set([...GRAPH_LABELS, ...set.declared.keys(), ...set.schemas.keys(), ...(set.aliases?.keys() ?? [])]);
  const edgeTypes = new Set([...GRAPH_EDGE_TYPES, ...set.edgeTypes.keys(), ...[...set.edgeTypes.values()].flatMap((e) => (e.inverseEdge ? [e.inverseEdge.name] : [])), ...[...set.schemas.values()].flatMap((t) => edgeNames(t) ?? [])]);
  // Without an ontology no name can be judged; `missing-ontology` already says so.
  const judged = set.schemas.size + set.edgeTypes.size > 0;
  const roles = new ProjectRoles(project);
  for (const [name, role] of declared.roles) {
    const used = { types: new Set(role.exclude?.types ?? []), edgeTypes: new Set<string>() };
    for (const q of role.select ?? []) {
      try {
        const names = queryNames(parseQuery(q));
        names.labels.forEach((l) => used.types.add(l));
        names.edgeTypes.forEach((t) => used.edgeTypes.add(t));
      } catch (e) {
        // Evaluating the role below reports the syntax error.
        if (!(e instanceof CypherError)) throw e;
      }
    }
    const unknown = (what: string, names: Iterable<string>, known: ReadonlySet<string>) => {
      if (judged) for (const n of names) if (!known.has(n)) {
        const near = suggestName(n, known);
        out.push({ kind: 'role-unknown-name', message: `role "${name}" names the ${what} '${n}', which neither the ontology nor tg's graph has${near ? `; did you mean '${near}'?` : ''}` });
      }
    };
    unknown('type', used.types, types);
    unknown('edge type', used.edgeTypes, edgeTypes);
    try {
      if (!roles.view(name, role).visible.length) out.push({ kind: 'role-empty', message: `role "${name}" sees no section, requirement or scenario; check its select and exclude` });
    } catch (e) {
      if (!(e instanceof RoleInputError)) throw e;
      out.push({ kind: 'role-invalid', message: e.message });
    }
  }
  return out;
}
