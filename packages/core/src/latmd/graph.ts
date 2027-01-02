import { parseEdges, type ParsedEdge } from '../edges/parse.js';
import { latElementNodes, specElementNodes, type ElementNode } from '../elements/nodes.js';
import type { SchemaSet } from '../schema/schema.js';
import { annotationKey, buildCodeLayer, upsertCodeNode, type CodeLayer, type CodeMode, type CodeSource } from '../code/layer.js';
import { noteFrontmatter, parseAsciidoc } from '../asciidoc/parse.js';
import { noteFormat } from '../notes.js';
import type { YamlParser } from '../asciidoc/meta.js';
import { Graph } from '../graph/graph.js';
import { pathResolver } from '../graph/resolve.js';
import { isSourceTarget, splitTarget } from './links.js';
import { isSpecTarget, type SpecIndex } from '../openspec/index.js';
import { isSessionTarget, resolveAnchor, parseAnchor } from '../sessions/anchor.js';
import type { Episode, SessionMeta } from '../sessions/model.js';
import type { LatIndex } from './index.js';
import { specEntries, type Section } from './markdown.js';

export interface LatGraphOptions {
  /** Code to bring into the graph; default `off`. */
  code?: { mode: CodeMode; files: CodeSource[] };
  /** OpenSpec requirements to add as `Requirement` and `Scenario` nodes. */
  specs?: SpecIndex | null;
  /** Markdown, MDX and AsciiDoc notes (project-relative path and text): one node each with its properties, typed edges and links. */
  notes?: { path: string; text: string }[];
  /** YAML parser for the notes' property blocks. */
  parseYaml?: YamlParser;
  /** The project ontology: element declarations decide which untagged elements become nodes and what labels they get. */
  schemas?: SchemaSet | null;
  /**
   * Cached agent sessions (`tg cypher --sessions`): `Session` and `Episode` nodes join the graph, and evidence edges
   * end at them. Without it, an evidence edge ends at a `SessionRef` placeholder carrying its anchor.
   */
  sessions?: readonly GraphSession[] | null;
}

/** A cached session as the graph reads it: its meta and its episodes. */
export interface GraphSession extends SessionMeta {
  turns: number;
  /** The numbers of its turns that lie between two whole ones; none when left out. */
  between?: readonly number[];
  episodes: readonly Episode[];
}

function edge(type: string, target: string, line: number): ParsedEdge {
  return { type, sign: 1, target, subpath: null, alias: null, props: {}, line, heading: null };
}

/**
 * The lattice as a property graph the Cypher engine can query: one `Section`
 * node per section with properties `section` (the lat id), `title`, `file`,
 * `depth`, `startLine`, `endLine` and `summary`; `contains` edges from parent to
 * child section and `references` edges for every wiki link that resolves to a
 * section or, when the code layer is on, to a code node. With code enabled,
 * `CodeFile` and `CodeSymbol` nodes and the `@lat:` and `@tg:` edges join in.
 * With specs, `Requirement` and `Scenario` nodes join too: `@tg:` edges to
 * `openspec:` ids end at them, and a file's `openspec:` frontmatter becomes
 * `references` edges from its root section. A typed edge line in a section
 * (`motivated_by:: [[decisions#Why]] {since: 2}`) becomes an edge of that type,
 * sign and properties from the section, instead of a plain `references`.
 */
// @tg: implements:: [[cli#Agent integration]] {since: "2026-10-04"}
// @lat: [[cli#Agent integration]]
// @tg: implements:: [[openspec:code-layer#Link and node identity agree]]
// @tg: implements:: [[openspec:code-layer#MDX pages in the code layer]]
// @tg: implements:: [[openspec:tg-trace#Requirement nodes]]
// @tg: implements:: [[openspec:tg-trace#Docs frontmatter]]
// @tg: implements:: [[openspec:tg-cli#Typed edges in docs]]
// @tg: implements:: [[openspec:spec-frameworks#Framework nodes in the graph]]
// @tg: implements:: [[openspec:tg-sessions#Session nodes in the graph]]
// @tg: implements:: [[openspec:tg-cli#Markdown notes outside the docs folder]] {confidence: partial}
export function buildLatGraph(index: LatIndex, options: LatGraphOptions = {}): { graph: Graph; code: CodeLayer } {
  const known = new Set<string>(index.sections().map((s) => s.id));
  const specs = options.specs ?? null;
  const resolveSpec = (target: string): string | null => {
    const r = specs?.resolve(target);
    return r?.kind === 'requirement' ? r.requirement.id : r?.kind === 'scenario' ? r.scenario.id : null;
  };
  // Element nodes: elements with an id, and those the ontology declares as nodes.
  const elementNodes: ElementNode[] = [...latElementNodes(index, options.schemas), ...(specs ? specElementNodes(specs, options.schemas) : [])];
  const elementIds = new Map(elementNodes.map((n) => [n.id.toLowerCase(), n.id]));
  const resolveElement = (target: string): string | null => {
    if (isSpecTarget(target)) {
      const e = specs?.element(target);
      return e?.id ? (elementIds.get(e.id.toLowerCase()) ?? null) : null;
    }
    const r = index.resolve(target);
    return r.kind === 'element' ? (elementIds.get(r.id.toLowerCase()) ?? null) : null;
  };
  const notes = options.notes ?? [];
  const notePaths = new Set(notes.map((n) => n.path));
  // A note is one node, so a section of it stands for the note.
  const nodeOf = (s: Section): string => (notePaths.has(s.filePath) ? s.filePath : s.id);
  // So does every other part of an MDX page that is a note, and its path.
  const mdxNotes = new Set([...notePaths].filter((p) => noteFormat(p) === 'mdx'));
  const mdxPage = (target: string): string | null => {
    const { file } = splitTarget(target);
    return mdxNotes.has(file) ? file : null;
  };
  const resolveSection = (target: string): string | null => {
    const page = mdxPage(target);
    if (page) return page;
    if (target.includes('#^')) return resolveElement(target);
    if (isSpecTarget(target)) return resolveSpec(target);
    const r = index.resolve(target);
    return r.kind === 'section' ? nodeOf(r.section) : null;
  };
  /** A link written in a note that names no note: a docs section by its full or short id, a requirement or an element. */
  const resolveFromNote = (target: string): string | null => {
    if (target.includes('#^') || isSpecTarget(target)) return resolveSection(target);
    // Not `resolve`, whose spelling suggestion for a missing target compares it with every section.
    const s = index.section(index.resolveRef(target).resolved);
    return s ? nodeOf(s) : null;
  };
  const parsedNotes = notes
    .filter((n) => noteFormat(n.path) === 'adoc')
    .map((n) => ({ ...n, parsed: parseAsciidoc(n.text, n.path, { parseYaml: options.parseYaml, linkEdges: true }) }));
  // Source files a note includes or links get code nodes, so an include ends at the file it names.
  const noteCodeTargets = parsedNotes.flatMap((n) => n.parsed.edges.filter((e) => isSourceTarget(e.target) && !mdxNotes.has(e.target)).map((e) => (e.subpath ? `${e.target}#${e.subpath}` : e.target)));
  const code = options.code ? buildCodeLayer(options.code.files, options.code.mode, resolveSection, noteCodeTargets, mdxNotes) : { nodes: [], unresolved: [], resolved: new Set<string>() };
  for (const n of code.nodes) known.add(n.path);
  // A note is reached by its path or its name, as in a vault.
  for (const n of notes) known.add(n.path);
  const resolveNote = pathResolver(() => notePaths);
  for (const r of specs?.requirements() ?? []) {
    known.add(r.id);
    for (const sc of r.scenarios) known.add(sc.id);
  }
  for (const n of elementNodes) known.add(n.id);
  // Session nodes when cached sessions are given; otherwise one `SessionRef` placeholder per anchor cited.
  const sessions = options.sessions ?? null;
  const sessionId = (s: { agent: string; id: string }) => `session:${s.agent}/${s.id}`;
  for (const s of sessions ?? []) {
    known.add(sessionId(s));
    for (const e of s.episodes) known.add(`${sessionId(s)}#e${e.n}`);
  }
  const sessionRefs = new Set<string>();
  /** The node an evidence anchor ends at, and the turn it names, or null when it names nothing cached. */
  const resolveSession = (anchor: string): { id: string; turn: number | null } | null => {
    if (!sessions) {
      if (!parseAnchor(anchor)) return null;
      sessionRefs.add(anchor);
      known.add(anchor);
      return { id: anchor, turn: null };
    }
    const r = resolveAnchor(anchor, sessions);
    if (r.kind !== 'ok') return null;
    const base = sessionId(r.session);
    if (r.episode !== null) return { id: `${base}#e${r.episode}`, turn: parseAnchor(anchor)?.turns ? r.from : null };
    return { id: base, turn: null };
  };
  // The innermost element node around a line of a file, which owns the edges and links written there.
  const elementsByFile = new Map<string, ElementNode[]>();
  for (const n of elementNodes) elementsByFile.set(n.file, [...(elementsByFile.get(n.file) ?? []), n]);
  const elementAt = (filePath: string, line: number): ElementNode | null =>
    (elementsByFile.get(filePath) ?? []).filter((n) => n.line <= line && line <= n.endLine).sort((a, b) => b.line - a.line || a.endLine - b.endLine)[0] ?? null;

  const graph = new Graph(
    (link, source) => (known.has(link) ? link : notePaths.size ? (resolveNote(link, source) ?? resolveFromNote(link)) : null),
    (link, sub) => (known.has(`${link}#${sub}`) && !mdxNotes.has(link) ? `${link}#${sub}` : notePaths.size && !resolveNote(link, '') ? resolveFromNote(`${link}#${sub}`) : null),
    // A file typed with an alias gets the primary type's label.
    { linkEdges: true, parseYaml: options.parseYaml, typeAliases: options.schemas?.aliases },
  );

  /** A link target written in a doc: a section, an OpenSpec requirement or scenario, or a code node in the graph. */
  const resolveTarget = (target: string): string | null => {
    const sec = resolveSection(target);
    if (sec) return sec;
    const res = index.resolve(target);
    if (res.kind !== 'code') return null;
    const id = res.symbol ? `${res.file}#${res.symbol}` : res.file;
    return known.has(id) ? id : null;
  };

  // Section links, including links from prose to code nodes and elements; a link inside an element node starts at that element.
  const linksBySection = new Map<string, Map<string, number>>();
  for (const ref of index.refs()) {
    // A drawing's links are checked, not turned into edges.
    if (!ref.fromSection || index.files.get(`${ref.file}.md`)?.frontmatter.drawing) continue;
    const res = index.resolve(ref.target);
    let target: string | null = null;
    // A plain link to a spec requirement, scenario or element is a `references` edge to that node, as a typed edge line is.
    if (isSpecTarget(ref.target)) target = resolveSection(ref.target);
    else if (res.kind === 'section') target = nodeOf(res.section);
    else if (res.kind === 'element') target = elementIds.get(res.id.toLowerCase()) ?? null;
    else if (res.kind === 'code') target = known.has(res.symbol ? `${res.file}#${res.symbol}` : res.file) ? (res.symbol ? `${res.file}#${res.symbol}` : res.file) : null;
    if (!target) continue;
    const from = elementAt(`${ref.file}.md`, ref.line)?.id ?? ref.fromSection;
    const m = linksBySection.get(from) ?? new Map<string, number>();
    if (!m.has(target)) m.set(target, ref.line);
    linksBySection.set(from, m);
  }

  // Typed edge lines in a section's own text become typed edges from that section, or from the element node they are written in.
  const typedBySection = new Map<string, ParsedEdge[]>();
  const addTyped = (owner: string, e: ParsedEdge, line: number) => {
    const written = e.subpath ? `${e.target}#${e.subpath}` : e.target;
    if (isSessionTarget(written)) {
      // Session anchors count only inside an evidence block; `tg check` reports them elsewhere.
      const to = e.evidence ? resolveSession(written) : null;
      if (!to) return;
      const list = typedBySection.get(owner) ?? [];
      list.push({ type: e.type, sign: e.sign, target: to.id, subpath: null, alias: null, props: { ...e.props, ...(to.turn !== null ? { turn: to.turn } : {}) }, line, heading: null });
      typedBySection.set(owner, list);
      return;
    }
    const target = resolveTarget(written);
    if (!target || target === owner) return;
    const list = typedBySection.get(owner) ?? [];
    list.push({ type: e.type, sign: e.sign, target, subpath: null, alias: null, props: e.props, line, heading: null });
    typedBySection.set(owner, list);
  };
  for (const [filePath, file] of index.files) {
    for (const e of file.edges) {
      const line = e.line + 1;
      const owner = elementAt(filePath, line)?.id ?? file.flat.filter((s) => s.startLine <= line && line <= s.endLine).sort((a, b) => b.depth - a.depth)[0]?.id;
      if (owner) addTyped(owner, e, line);
    }
  }
  // In spec files only the typed edge lines inside element nodes count; the rest of a spec is read by its framework.
  for (const path of new Set(elementNodes.filter((n) => specs?.fileText(n.file)).map((n) => n.file))) {
    for (const e of parseEdges(specs!.fileText(path)!, path).edges) {
      const owner = elementAt(path, e.line + 1);
      if (owner) addTyped(owner.id, e, e.line + 1);
    }
  }

  // An element node hangs off its owner with a `contains` edge.
  const containsByOwner = new Map<string, ParsedEdge[]>();
  for (const n of elementNodes) containsByOwner.set(n.owner, [...(containsByOwner.get(n.owner) ?? []), edge('contains', n.id, n.line)]);

  for (const s of index.sections()) {
    const edges: ParsedEdge[] = [...s.children.map((c) => edge('contains', c.id, c.startLine)), ...(containsByOwner.get(s.id) ?? [])];
    const typed = typedBySection.get(s.id) ?? [];
    edges.push(...typed);
    const typedTargets = new Set(typed.map((e) => e.target));
    const fm = index.files.get(s.filePath)?.frontmatter;
    if (specs && s.depth === 1) {
      for (const { entry } of specEntries(fm)) {
        const reqs = entry.includes('#') ? [resolveSpec(entry)].filter((x): x is string => x !== null) : specs.entries(entry).map((r) => r.id);
        for (const id of reqs) edges.push(edge('references', id, s.startLine));
      }
    }
    // A link written as a typed edge is that edge, not also a plain reference.
    for (const [target, line] of linksBySection.get(s.id) ?? []) if (target !== s.id && !typedTargets.has(target)) edges.push(edge('references', target, line));
    graph.upsertNote({
      path: s.id,
      text: '',
      edges,
      frontmatter: { type: ['Section', ...(s.depth > 1 || fm?.drawing ? (fm?.types ?? []) : [])], section: s.id, file: s.filePath, depth: s.depth, startLine: s.startLine, endLine: s.endLine, summary: s.firstParagraph },
    });
    // Node titles default to the last path segment, which for a section id is not the heading.
    graph.node(s.id)!.props.title = s.heading;
  }

  // Spec nodes keep the base label the code ontology's edges allow (Requirement, Scenario, Decision) and add the framework's own (UserStory, ADR, ...).
  for (const r of specs?.requirements() ?? []) {
    const relations = (r.relations ?? []).map((x) => ({ ...edge(x.type, resolveSpec(x.target) ?? x.target, r.line) }));
    const base = r.kind === 'decision' ? 'Decision' : 'Requirement';
    graph.upsertNote({
      path: r.id,
      text: '',
      edges: [...r.scenarios.map((sc) => edge('contains', sc.id, sc.line)), ...relations, ...(containsByOwner.get(r.id) ?? [])],
      frontmatter: { ...(r.props ?? {}), type: [base, ...(r.labels ?? [])], requirement: r.id, framework: r.framework ?? 'openspec', capability: r.capability, name: r.name, text: r.text, file: r.file, line: r.line, status: r.status, change: r.change, removedBy: r.removedBy },
    });
    // A user story or decision record shows its own title; OpenSpec requirements have only their name.
    graph.node(r.id)!.props.title = r.props?.title || r.name;
    for (const sc of r.scenarios) {
      graph.upsertNote({ path: sc.id, text: '', edges: containsByOwner.get(sc.id) ?? [], frontmatter: { ...(sc.props ?? {}), type: ['Scenario', ...(sc.labels ?? [])], scenario: sc.id, requirement: r.id, name: sc.name, file: sc.file, line: sc.line } });
      graph.node(sc.id)!.props.title = sc.name;
    }
  }

  for (const n of elementNodes) {
    const typed = typedBySection.get(n.id) ?? [];
    const typedTargets = new Set(typed.map((e) => e.target));
    const links = [...(linksBySection.get(n.id) ?? [])].filter(([t]) => t !== n.id && !typedTargets.has(t)).map(([t, line]) => edge('references', t, line));
    graph.upsertNote({ path: n.id, text: '', edges: [...(containsByOwner.get(n.id) ?? []), ...typed, ...links], frontmatter: { ...n.props, type: n.labels } });
    graph.node(n.id)!.props.title = n.props.title;
  }

  // A page that is a note too is one node, joined below.
  const pageNodes = new Map(code.nodes.filter((n) => mdxNotes.has(n.path)).map((n) => [n.path, n]));
  for (const n of code.nodes) if (!pageNodes.has(n.path)) upsertCodeNode(graph, n);
  for (const s of sessions ?? []) {
    const id = sessionId(s);
    graph.upsertNote({ path: id, text: '', edges: [], frontmatter: { type: ['Session'], agent: s.agent, id: s.id, started: s.started, ended: s.ended, model: s.model ?? null, branch: s.branch ?? null, title: s.title ?? null } });
    graph.node(id)!.props.title = s.title || `${s.agent}/${s.id.slice(0, 8)}`;
    for (const e of s.episodes) {
      const eid = `${id}#e${e.n}`;
      const touched = e.files.filter((f) => known.has(f)).map((f) => edge('touched', f, e.from));
      graph.upsertNote({ path: eid, text: '', edges: [edge('episode_of', id, e.from), ...touched], frontmatter: { type: ['Episode'], session: id, n: e.n, prompt: e.prompt, started: e.started, turns: Math.floor(e.to) - e.from + 1 + (s.between ?? []).filter((n) => n > e.from && n <= e.to).length } });
      graph.node(eid)!.props.title = e.prompt.slice(0, 80) || `episode ${e.n}`;
    }
  }
  for (const ref of sessionRefs) {
    graph.upsertNote({ path: ref, text: '', edges: [], frontmatter: { type: ['SessionRef'], anchor: ref } });
    graph.node(ref)!.props.title = ref;
  }
  // Notes last, so their includes and links end at the code and section nodes already there.
  for (const n of notes) {
    const { frontmatter, error } = noteFrontmatter(n.path, n.text, options.parseYaml);
    // An `@tg:` comment of an MDX page is an annotation where the page is read as code, and an edge of the note where it is not.
    const skipEdge = (e: ParsedEdge) => !!e.hidden && code.resolved.has(annotationKey(n.path, e.line + 1, e.type, e.subpath ? `${e.target}#${e.subpath}` : e.target));
    const page = pageNodes.get(n.path);
    graph.upsertNote({ path: n.path, text: n.text, skipEdge, frontmatter, ...(error ? { frontmatterError: error } : {}), ...(page ? { edges: page.edges.map((e) => ({ ...e, code: true as const })), extraLabels: ['CodeFile'] } : {}) });
  }
  // A section of a `Person` file also matches `(:LegalEntity)` when the ontology says `Person is LegalEntity`.
  if (options.schemas) graph.setTypeHierarchy(options.schemas.supertypes);
  return { graph, code };
}
