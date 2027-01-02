import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  cutElements, CypherError, DEFAULT_ROLE_BUDGET, DEFAULT_ROLE_OUTSIDE, edgeNames, ELEMENT_LABEL, GRAPH_EDGE_TYPES, GRAPH_LABELS, hiddenLabel, isCodeOnly, isSessionTarget, isSpecTarget, limitGraph, linkDefinitions, markdownTarget, markerOf, nodeTypeOf,
  parseQuery, queryNames, redactLinks, RoleError, roleVisibility, TG_CONFIG_PATH, type Appearance, type Graph, type GraphNode, type GraphView, type LinkRedaction, type RoleConfig, type SchemaSet, type SourceLine,
} from '@typedgraph/core';
import { fence, HEADER } from './context.mjs';
import { intentGraph, locOf } from './intent.mjs';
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
  if (n.stub || isCodeOnly(graph, n) || n.labels.includes('CodeSymbol') || n.labels.some((l) => NOT_INTENT.includes(l))) return null;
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
  /** The visible sections, requirements, scenarios and Markdown notes with their text; AsciiDoc notes have none here. */
  items: RoleItem[];
  /** Estimated tokens of the text `--content` prints for the role. */
  tokens: number;
}

const slug = (s: string): string => s.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');

/** The graph node of a node or section id: a section of a note outside the docs folder stands for the note, which is one node. */
function nodeIdOf(project: Project, graph: Graph, id: string): string {
  if (graph.node(id)) return id;
  const file = project.index().section(id)?.filePath;
  return file !== undefined && graph.node(file) ? file : id.split('#')[0]!;
}

/** The roles of a project over its intent graph, evaluated on demand; nothing is stored. */
export class ProjectRoles {
  readonly graph: Graph;
  private readonly links = new Map<string, string[]>();
  private readonly noteSet: ReadonlySet<string>;

  constructor(private readonly project: Project) {
    this.graph = intentGraph(project);
    this.noteSet = new Set(project.noteFiles());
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

  /** How a role reads this graph. Throws when one of its queries cannot be used. */
  lens(name: string, role: RoleConfig): RoleLens {
    try {
      return new RoleLens(this.project, this.graph, name, role, roleVisibility(this.graph, role, this.project.schemas()), (target, kind, file) => this.linked(target, kind, file));
    } catch (e) {
      if (e instanceof RoleError) throw new RoleInputError(`role "${name}" cannot be used: ${e.message}`);
      throw e;
    }
  }

  /** What a role sees; `without` leaves out the pending text of a change that is shown as the review subject. */
  view(name: string, role: RoleConfig, without?: string): RoleView {
    const lens = this.lens(name, role);
    const visible: RoleNode[] = [];
    const hidden: Record<string, number> = {};
    for (const n of this.graph.nodes()) {
      const kind = kindOf(this.graph, n);
      if (!kind) continue;
      const type = nodeTypeOf(this.graph, n.id);
      const { file, line } = locOf(this.graph, n.id);
      if (without !== undefined && file?.startsWith(`${CHANGES_DIR}/${without}/`)) continue;
      if (lens.sees(n.id)) visible.push({ id: n.id, type, kind, file: file ?? (kind === 'note' ? n.id : null), line });
      else hidden[type] = (hidden[type] ?? 0) + 1;
    }
    const items = visible.flatMap((v): RoleItem[] => {
      const text = lens.text(v.id);
      return text === null ? [] : [{ ...v, text }];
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
      if (n.stub || isCodeOnly(this.graph, n) || markerOf(role, n.id) !== marker) continue;
      const { file, line } = locOf(this.graph, n.id);
      out.push({ id: n.id, type: nodeTypeOf(this.graph, n.id), kind: kindOf(this.graph, n) ?? 'section', file, line });
    }
    return out;
  }

  /** The graph nodes a written link names. */
  private linked(target: string, kind: 'wiki' | 'markdown', file: string | null): string[] {
    // A link written in a note names a note before a docs file of the same name.
    const inNote = kind === 'wiki' && file !== null && this.noteSet.has(file);
    const key = `${kind}\0${kind === 'markdown' ? file : inNote}\0${target}`;
    let ids = this.links.get(key);
    if (!ids) {
      const found = kind === 'markdown' ? this.markdownLink(target, file) : [...(inNote ? this.notesNamed(target.split('#')[0]!.trim()) : []), ...this.wikiTarget(target)];
      this.links.set(key, (ids = found.filter((id) => this.graph.node(id))));
    }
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
    const nodeOf = (id: string) => nodeIdOf(this.project, this.graph, id);
    if (r.kind === 'section' || r.kind === 'element') return [nodeOf(r.id)];
    if (r.kind === 'ambiguous') return r.candidates.flatMap((c) => { const s = index.resolve(c); return s.kind === 'section' || s.kind === 'element' ? [nodeOf(s.id)] : []; });
    // A part of an MDX page stands for the page.
    if (r.kind === 'code') return this.notesNamed(r.file);
    if (r.kind !== 'missing') return [];
    return target.includes('#') ? above() : this.notesNamed(target);
  }

  /** The notes of this name: the index knows a note by its sections only, and one may have none. */
  private notesNamed(name: string): string[] {
    if (!name) return [];
    const end = `/${name.toLowerCase()}`;
    return this.project.noteFiles().filter((f) => [end, `${end}.md`, `${end}.mdx`, `${end}.adoc`].some((e) => `/${f.toLowerCase()}`.endsWith(e)));
  }

  private markdownLink(dest: string, file: string | null): string[] {
    const raw = dest.replace(/^<|>$/g, '').trim();
    const at = raw.startsWith('#') ? { target: file ?? '', subpath: raw.slice(1) } : markdownTarget(raw, file);
    if (!at) return [];
    // As the link resolver does: a `.md` target finds the MDX page when there is no such Markdown file.
    if (!this.noteSet.has(at.target) && this.noteSet.has(`${at.target}x`)) at.target += 'x';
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

/** One line of what a role says about hidden matches: a type and title, or how many of a type there are. */
export type HiddenMatch = { hidden: true; type: string; title: string } | { hidden: true; type: string; count: number };

/** One hidden node a role may know of: its marker and type, and its title where the role shows titles. */
export interface HiddenNode {
  hidden: true;
  id: string;
  type: string;
  title?: string;
}

/** What a role says about hidden matches, one line each. */
export const hiddenLines = (matches: readonly HiddenMatch[]): string[] =>
  matches.map((m) => ('title' in m ? `Hidden ${m.type}: ${m.title}` : `${m.count} ${m.type}${m.count === 1 ? '' : 's'} matched and ${m.count === 1 ? 'is' : 'are'} hidden`));

const NO_DEFINITIONS: ReadonlyMap<string, string> = new Map();

/** A project's graph read through one role: what each node looks like, and visible text with the hidden parts taken out. */
export class RoleLens {
  private cuts: Map<string, { line: number; endLine: number; label: string | null }[]> | null = null;
  private limitedGraph: GraphView | null = null;
  private readonly definitions = new Map<string, ReadonlyMap<string, string>>();

  constructor(
    private readonly project: Project,
    readonly graph: Graph,
    readonly name: string,
    readonly role: RoleConfig,
    private readonly seen: ReadonlyMap<string, Appearance>,
    private readonly linked: (target: string, kind: 'wiki' | 'markdown', file: string | null) => string[],
  ) {}

  get budget(): number {
    return this.role.budget ?? DEFAULT_ROLE_BUDGET;
  }

  private nodeId(id: string): string {
    return nodeIdOf(this.project, this.graph, id);
  }

  /** How the role sees a node or section; one the graph does not have is treated as silently hidden. */
  appearance(id: string): Appearance {
    return this.seen.get(this.nodeId(id)) ?? 'silent';
  }

  sees(id: string): boolean {
    return this.appearance(id) === 'visible';
  }

  /** Whether the role may know of a source file: every one, but an MDX page that is a note only when it sees that note. */
  seesFile(file: string): boolean {
    return !this.project.noteFiles().includes(file) || this.sees(file);
  }

  /** What stands in place of a hidden node, or null when the role hides it silently. */
  label(id: string): string | null {
    const appearance = this.appearance(id);
    if (appearance === 'visible') return id;
    return appearance === 'silent' ? null : hiddenLabel(this.graph, this.name, this.nodeId(id), appearance);
  }

  /** The id a node is cited by: its own, its marker, or null when the role hides it silently. */
  publicId(id: string): string | null {
    const appearance = this.appearance(id);
    return appearance === 'visible' ? id : appearance === 'silent' ? null : markerOf(this.name, this.nodeId(id));
  }

  /** What the role may know about one hidden node, for JSON; null for a visible or silently hidden one. */
  hidden(id: string): HiddenNode | null {
    const appearance = this.appearance(id);
    if (appearance === 'visible' || appearance === 'silent') return null;
    const type = nodeTypeOf(this.graph, this.nodeId(id));
    return { hidden: true, id: this.publicId(id)!, type, ...(appearance === 'title' ? { title: String(this.graph.node(this.nodeId(id))?.props.title ?? '') } : {}) };
  }

  /** Whether a line of a file is inside an element the role hides. */
  isCut(file: string, line: number): boolean {
    return this.cutsOf(file).some((c) => c.line <= line && line <= c.endLine);
  }

  /** Text written in `file`, with every link to a hidden node redacted. */
  redact(text: string, file: string | null): string {
    const r: LinkRedaction = {
      resolve: (target, kind) => this.linked(target, kind, file),
      definition: (label) => this.definitionsOf(file).get(label),
      appearance: (id) => this.seen.get(id) ?? 'visible',
      marker: (id) => hiddenLabel(this.graph, this.name, id, 'marker')!,
    };
    return redactLinks(text, r);
  }

  private definitionsOf(file: string | null): ReadonlyMap<string, string> {
    let found = file === null ? NO_DEFINITIONS : this.definitions.get(file);
    if (!found) this.definitions.set(file!, (found = linkDefinitions(this.project.text(file!) ?? '')));
    return found;
  }

  /** The whole text of a visible section, requirement, scenario or Markdown note; null for an AsciiDoc note, whose cross references are not redacted. */
  // @tg: implements:: [[openspec:tg-roles#Role content]]
  text(id: string): string | null {
    const s = this.source(id);
    return s && this.redact(this.cut(s).map((l) => l.text).join('\n').trim(), s.file);
  }

  /** The leading paragraph of a visible node, given as written; empty for an AsciiDoc note. */
  lead(id: string, written: string): string {
    const s = this.source(id);
    if (!s) return '';
    const lines = this.cut(s);
    // Taken from the text again when an element was cut, since the paragraph as written may hold it.
    if (lines.length === s.lines.length && lines.every((l, i) => l.text === s.lines[i]!.text)) return this.redact(written, s.file);
    const body = lines.slice(1).map((l) => l.text.trim());
    const from = body.findIndex((l) => l !== '');
    const to = body.findIndex((l, i) => i > from && l === '');
    return from === -1 ? '' : this.redact(body.slice(from, to === -1 ? undefined : to).join('\n'), s.file);
  }

  /** Hidden nodes that matched something: each title the role shows, and the number of the others by type; nothing for silent ones. */
  matches(ids: Iterable<string>): HiddenMatch[] {
    const titles: HiddenMatch[] = [];
    const counts = new Map<string, number>();
    for (const id of new Set([...ids].map((x) => this.nodeId(x)))) {
      const appearance = this.appearance(id);
      const type = nodeTypeOf(this.graph, id);
      if (appearance === 'title') titles.push({ hidden: true, type, title: String(this.graph.node(id)?.props.title ?? '') });
      else if (appearance === 'marker') counts.set(type, (counts.get(type) ?? 0) + 1);
    }
    return [...titles, ...[...counts].sort(([a], [b]) => a.localeCompare(b)).map(([type, count]): HiddenMatch => ({ hidden: true, type, count }))];
  }

  /** The graph as the role sees it, for queries. */
  limited(): GraphView {
    return (this.limitedGraph ??= limitGraph(this.graph, this.seen, this.name, (text, node, property) => {
      if (property === 'summary' || (property === 'text' && node.labels.includes('Requirement'))) return this.lead(node.id, text);
      const file = typeof node.props.file === 'string' ? node.props.file : typeof node.props.path === 'string' ? node.props.path : node.id;
      return this.redact(text, file);
    }));
  }

  private source(id: string): { file: string; lines: readonly SourceLine[] } | null {
    if (isSpecTarget(id)) return this.project.specIndex()?.source(id) ?? null;
    if (/\.mdx?$/i.test(id) && this.graph.node(id)) {
      const note = this.project.text(id);
      return note === null ? null : { file: id, lines: note.split(/\r?\n/).map((t, i) => ({ line: i + 1, text: t })) };
    }
    const s = this.project.index().section(id);
    if (!s || s.filePath.toLowerCase().endsWith('.adoc')) return null;
    const text = this.project.text(s.filePath);
    return typeof text === 'string' ? { file: s.filePath, lines: text.split(/\r?\n/).slice(s.startLine - 1, s.endLine).map((t, i) => ({ line: s.startLine + i, text: t })) } : null;
  }

  /** The lines without the elements the role hides, each replaced by its label. */
  private cut(s: { file: string; lines: readonly SourceLine[] }): SourceLine[] {
    return cutElements(s.lines, this.cutsOf(s.file));
  }

  private cutsOf(file: string): { line: number; endLine: number; label: string | null }[] {
    if (!this.cuts) {
      this.cuts = new Map();
      for (const n of this.graph.nodes()) {
        const appearance = this.seen.get(n.id);
        if (!n.labels.includes(ELEMENT_LABEL) || !appearance || appearance === 'visible') continue;
        const { file: at, line, endLine } = n.props as { file: string; line: number; endLine: number };
        this.cuts.set(at, [...(this.cuts.get(at) ?? []), { line, endLine, label: hiddenLabel(this.graph, this.name, n.id, appearance) }]);
      }
    }
    return this.cuts.get(file) ?? [];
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
  const notes = v.visible.filter((n) => n.kind === 'note' && !v.items.some((i) => i.id === n.id));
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
  const nodes = [...roles.graph.nodes()];
  for (const [name, role] of declared.roles) {
    const used = { types: new Set(role.exclude?.types ?? []), edgeTypes: new Set<string>() };
    const selected: string[][] = [];
    for (const q of role.select ?? []) {
      try {
        const names = queryNames(parseQuery(q));
        selected.push(names.labels);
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
      // A query for a type the project has nothing of yet explains an empty role, as in a project `tg init` just set up.
      const waiting = selected.some((labels) => labels.length > 0 && !nodes.some((n) => labels.some((l) => n.labels.includes(l))));
      if (!roles.view(name, role).visible.length && !waiting) out.push({ kind: 'role-empty', message: `role "${name}" sees no section, requirement or scenario; check its select and exclude` });
    } catch (e) {
      if (!(e instanceof RoleInputError)) throw e;
      out.push({ kind: 'role-invalid', message: e.message });
    }
  }
  return out;
}
