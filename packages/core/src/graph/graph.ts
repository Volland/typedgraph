import { frontmatterEdges, markdownTarget, parseEdges, type Diagnostic, type ParsedEdge, type ParseOptions, type Sign } from '../edges/parse.js';
import type { Props } from '../edges/props.js';
import { parseAsciidoc, type AsciidocSection } from '../asciidoc/parse.js';
import { mdxPropsDiagnostics, noteMarkdown } from '../mdx.js';
import { noteFormat } from '../notes.js';
import { st, styledMessage } from '../styling.js';
import type { YamlParser } from '../asciidoc/meta.js';
import { scanElements, scanHeadings, type ElementOccurrence } from '../elements/scan.js';

export interface GraphNode {
  /** Note path for real nodes, link text for stubs. */
  id: string;
  labels: string[];
  props: Record<string, unknown>;
  stub: boolean;
}

export interface GraphEdge {
  id: string;
  type: string;
  sign: Sign;
  source: string;
  target: string;
  props: Props;
  heading: string | null;
  line: number;
  /** Path of the edge note that declares this edge; absent when `source` wrote it. */
  file?: string;
  /** True for an edge from a code annotation in a page that is a note too; its line counts from 1, as in code. */
  code?: true;
  /**
   * Read exactly as written: the ontology's inverse and symmetric names do not apply. Set on the edges of the
   * ontology's own graph, whose names are fixed by the schema ontology and may repeat a name the ontology declares.
   */
  literal?: boolean;
  /**
   * Set only on edges of a canonical view (see `canonicalView`) whose type or direction differs from
   * what was written: the written type, and whether source and target were swapped.
   */
  written?: { type: string; reversed: boolean };
  /** Set only on edges of a canonical view: ids of the other written edges merged into this one (its inverse side). */
  merged?: string[];
}

/** The read side of a graph: what queries, validation and displays need. A `Graph` is one; so is a canonical view of it. */
export interface GraphView {
  readonly size: { nodes: number; edges: number };
  nodes(): IterableIterator<GraphNode>;
  edges(): IterableIterator<GraphEdge>;
  node(id: string): GraphNode | undefined;
  edge(id: string): GraphEdge | undefined;
  outEdges(nodeId: string): GraphEdge[];
  inEdges(nodeId: string): GraphEdge[];
}

/** The parts of a Markdown note a type can declare: its heading texts and its block-level XML elements. */
export interface NoteOutline {
  headings: string[];
  elements: ElementOccurrence[];
}

export interface NoteInput {
  path: string;
  text: string;
  frontmatter?: Record<string, unknown> | null;
  /**
   * One-line message when the host could not read the frontmatter as a YAML mapping; null or absent when it
   * could. The graph reports it as `frontmatter-yaml` unless the AsciiDoc parser already reported the note's block.
   */
  frontmatterError?: string | null;
  /** Pre-parsed edges added to those parsed from `text`; their targets are resolved like written links. */
  edges?: ParsedEdge[];
  /** Labels tg adds to those the note's `type` gives; its properties stay as written. */
  extraLabels?: readonly string[];
  /** True for an edge in the text that the graph already holds from elsewhere, such as from an `@tg:` comment read as code. */
  skipEdge?: (edge: ParsedEdge) => boolean;
}

export interface GraphOptions extends ParseOptions {
  /** YAML parser for AsciiDoc property blocks and `:tg-*:` values; without one a small flat reader is used. */
  parseYaml?: YamlParser;
  /** Type alias -> primary type name; labels and `type` properties use the primary name. See {@link Graph.setTypeAliases}. */
  typeAliases?: ReadonlyMap<string, string>;
}

/** Resolve link text written in `sourcePath` to an existing note path, or null. */
export type LinkResolver = ((link: string, sourcePath: string) => string | null) & {
  /** The note paths a link matches when it matches more than one format (`X.md` and `X.adoc`); such a link resolves to nothing. */
  ambiguous?: (link: string, sourcePath: string) => string[] | null;
};

/** Resolve a link with a `#subpath` (e.g. `src/a.ts#login`) to a node id, or null to fall back to the plain resolver. */
export type SubpathResolver = (link: string, subpath: string, sourcePath: string) => string | null;

interface FileState {
  parsed: ParsedEdge[];
  diagnostics: Diagnostic[];
  edgeIds: string[];
  /** Source link of an edge note; its one parsed edge starts here instead of at the file. */
  from?: { target: string; subpath: string | null };
  /** Targets that resolved to edge notes, kept so the links re-resolve when those change. */
  skipped: string[];
}

/**
 * In-memory property graph: one node per note, stub nodes for unresolved
 * links, typed edges with derived or pinned IDs. Updates are per file.
 */
// @lat: [[graph-model]]
// @tg: implements:: [[openspec:graph-model#Plain link edges]] {reviewed: "fp:25b83f9bc9e1"}
export class Graph implements GraphView {
  /** Bumped on every change, so derived views know when to rebuild. */
  private changes = 0;
  private readonly nodeMap = new Map<string, GraphNode>();
  private readonly edgeMap = new Map<string, GraphEdge>();
  private readonly files = new Map<string, FileState>();
  private readonly out = new Map<string, Set<string>>();
  private readonly in = new Map<string, Set<string>>();
  /** Target node id -> source paths with at least one edge to it. */
  private readonly incoming = new Map<string, Set<string>>();
  private readonly stubRefs = new Map<string, number>();
  /** Stub ids by the file name a note needs to satisfy them, so a new note re-resolves only links that can reach it. */
  private readonly stubsByName = new Map<string, Set<string>>();
  private readonly listeners = new Set<(paths: string[]) => void>();
  /** Edge notes missing a field: no edge, no node, but still not a link target. */
  private readonly incompleteEdgeNotes = new Set<string>();
  /** AsciiDoc notes' sections, for resolving `#id` fragments of cross references. */
  private readonly adocSections = new Map<string, AsciidocSection[]>();
  /** Headings and XML elements of Markdown notes, for checking documents against their type. */
  private readonly outlines = new Map<string, NoteOutline>();
  /** Labels as written in each note, before aliases are resolved and supertypes added. */
  private readonly written = new Map<string, string[]>();
  /** Type name -> its supertypes, nearest first (TGS 0.7 `is`). */
  private supertypes: ReadonlyMap<string, readonly string[]> = new Map();
  /** `type` and `types` as written, for nodes that have them, so labels can be recomputed when the aliases change. */
  private readonly writtenTypes = new Map<string, Record<string, unknown>>();
  private typeAliases: ReadonlyMap<string, string> = new Map();

  constructor(
    private readonly resolve: LinkResolver,
    private readonly resolveSub?: SubpathResolver,
    /** `linkEdges` also turns plain links in prose into `links_to` edges; `frontmatterEdges` turns links in frontmatter properties into edges. */
    private readonly options: GraphOptions = {},
  ) {
    if (options.typeAliases) this.typeAliases = new Map(options.typeAliases);
  }

  /**
   * Use these type aliases (alias -> primary name, TGS 0.8) from now on: every
   * node's labels and its `type` and `types` properties name the primary type,
   * and supertypes are added to the primary names. Nodes whose labels or types
   * change are reported to listeners; an unchanged map is a no-op.
   */
  // @tg: implements:: [[openspec:graph-model#Type aliases resolve to the primary name]]
  // @tg: implements:: [[architecture#^canonical-labels]] {since: "0.33.0"}
  setTypeAliases(aliases: ReadonlyMap<string, string> | null): void {
    const next = aliases ?? new Map<string, string>();
    if (sameMap(next, this.typeAliases)) return;
    this.typeAliases = new Map(next);
    const touched = new Set<string>();
    for (const [id, written] of this.written) {
      const node = this.nodeMap.get(id);
      if (!node) continue;
      const labels = this.expandLabels(this.canonicalLabels(written));
      const types = this.writtenTypes.get(id);
      const props = types ? { ...node.props, ...canonicalTypeProps(types, this.typeAliases) } : node.props;
      if (JSON.stringify([labels, props.type, props.types]) === JSON.stringify([node.labels, node.props.type, node.props.types])) continue;
      node.labels = labels;
      node.props = props;
      touched.add(id);
    }
    if (touched.size) this.emit(touched);
  }

  /** The type aliases in use (alias -> primary name). */
  aliases(): ReadonlyMap<string, string> {
    return this.typeAliases;
  }

  // ---- queries -----------------------------------------------------------

  /** Headings and XML elements of a Markdown note, or undefined for AsciiDoc notes, edge notes and nodes built without text. */
  outline(path: string): NoteOutline | undefined {
    return this.outlines.get(path);
  }

  /** The labels a note was written with, aliases replaced by primary names, without the supertypes inferred from `is` declarations. */
  writtenLabels(id: string): string[] {
    const written = this.written.get(id);
    return written ? this.canonicalLabels(written) : (this.nodeMap.get(id)?.labels ?? []);
  }

  /**
   * Set the type hierarchy: every node then also carries the supertypes of its
   * written labels, so a match on a base type finds notes of every derived type.
   * Nodes whose labels change are reported to change listeners.
   */
  // @tg: implements:: [[openspec:schema-notes#Base type queries]]
  setTypeHierarchy(supertypes: ReadonlyMap<string, readonly string[]> | null): void {
    const next = supertypes ?? new Map<string, readonly string[]>();
    if (sameHierarchy(this.supertypes, next)) return;
    this.supertypes = next;
    const touched = new Set<string>();
    for (const [id, labels] of this.written) {
      const node = this.nodeMap.get(id);
      if (!node) continue;
      const expanded = this.expandLabels(this.canonicalLabels(labels));
      if (expanded.length === node.labels.length && expanded.every((l, i) => l === node.labels[i])) continue;
      node.labels = expanded;
      touched.add(id);
    }
    if (touched.size) this.emit(touched);
  }

  /** Labels with each alias replaced by its primary name, without repeats. */
  private canonicalLabels(labels: string[]): string[] {
    if (this.typeAliases.size === 0) return labels;
    return [...new Set(labels.map((l) => this.typeAliases.get(l) ?? l))];
  }

  private expandLabels(labels: string[]): string[] {
    if (this.supertypes.size === 0) return labels;
    const out = [...labels];
    for (const l of labels) for (const s of this.supertypes.get(l) ?? []) if (!out.includes(s)) out.push(s);
    return out;
  }

  /** A counter that changes whenever the graph does. */
  get version(): number {
    return this.changes;
  }

  get size(): { nodes: number; edges: number } {
    return { nodes: this.nodeMap.size, edges: this.edgeMap.size };
  }
  nodes(): IterableIterator<GraphNode> {
    return this.nodeMap.values();
  }
  edges(): IterableIterator<GraphEdge> {
    return this.edgeMap.values();
  }
  node(id: string): GraphNode | undefined {
    return this.nodeMap.get(id);
  }
  edge(id: string): GraphEdge | undefined {
    return this.edgeMap.get(id);
  }
  outEdges(nodeId: string): GraphEdge[] {
    return [...(this.out.get(nodeId) ?? [])].map((id) => this.edgeMap.get(id)!);
  }
  inEdges(nodeId: string): GraphEdge[] {
    return [...(this.in.get(nodeId) ?? [])].map((id) => this.edgeMap.get(id)!);
  }
  /** The YAML parser the host gave this graph, if any; edits to frontmatter read entries with it. */
  get yamlParser(): YamlParser | undefined {
    return this.options.parseYaml;
  }
  /** Resolve link text written in `sourcePath` to a node id (real note or existing stub). */
  resolveLink(link: string, sourcePath: string): string | null {
    const target = link.trim();
    const resolved = this.resolve(target, sourcePath);
    if (resolved && this.nodeMap.has(resolved)) return resolved;
    const stub = stubId(target);
    return this.nodeMap.get(stub)?.stub ? stub : null;
  }

  /**
   * The section of an AsciiDoc note that an id or heading path names: an explicit or generated id
   * (`_typed_links`), a heading path (`Metagraphs#Definition`) or a lone heading. Returns its canonical
   * id (`book/ch03.adoc#Metagraphs`), or null.
   */
  // @tg: implements:: [[openspec:asciidoc-notes#Sections and id aliases]] {confidence: partial}
  resolveSection(path: string, fragment: string): string | null {
    const sections = this.adocSections.get(path);
    if (!sections) return null;
    const f = fragment.trim();
    const byAlias = sections.find((s) => s.aliases.includes(f));
    if (byAlias) return byAlias.id;
    const lower = f.toLowerCase();
    const byPath = sections.find((s) => s.headingPath.join('#').toLowerCase() === lower);
    if (byPath) return byPath.id;
    const byHeading = sections.filter((s) => s.heading.toLowerCase() === lower);
    return byHeading.length === 1 ? byHeading[0]!.id : null;
  }

  /** Edges written in the note at `path`, including the one an edge note declares. */
  declaredEdges(path: string): GraphEdge[] {
    return (this.files.get(path)?.edgeIds ?? []).map((id) => this.edgeMap.get(id)!);
  }

  diagnostics(): Diagnostic[] {
    return [...this.files.values()].flatMap((f) => f.diagnostics);
  }

  /** Subscribe to change notifications; returns an unsubscribe function. */
  onChange(fn: (paths: string[]) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  // ---- updates -----------------------------------------------------------

  /** Add or replace a note and its outgoing edges. */
  // @lat: [[graph-model#Nodes]]
  // @tg: implements:: [[openspec:graph-model#Frontmatter title]] {reviewed: "fp:05cb3c92cf10"}
  // @tg: implements:: [[openspec:graph-model#Incremental updates]] {reviewed: "fp:05cb3c92cf10"}
  // @tg: implements:: [[openspec:graph-model#Node properties]] {reviewed: "fp:05cb3c92cf10"}
  // @tg: implements:: [[openspec:graph-model#One note is one node]] {reviewed: "fp:05cb3c92cf10"}
  upsertNote(note: NoteInput): void {
    const isNew = !this.files.has(note.path);
    const wasEdgeNote = this.files.get(note.path)?.from !== undefined || this.isIncompleteEdgeNote(note.path);
    this.dropEdges(note.path);
    if (isEdgeNote(note.frontmatter)) {
      this.upsertEdgeNote(note, isNew, wasEdgeNote);
      return;
    }
    this.incompleteEdgeNotes.delete(note.path);
    const adoc = noteFormat(note.path) === 'adoc' ? parseAsciidoc(note.text, note.path, { parseYaml: this.options.parseYaml, linkEdges: this.options.linkEdges }) : null;
    if (adoc) this.adocSections.set(note.path, adoc.sections);
    else this.adocSections.delete(note.path);
    const text = adoc ? note.text : noteMarkdown(note.path, note.text);
    // An MDX page writes the elements of its type as JSX, which is in the text as written.
    if (!adoc && note.text) this.outlines.set(note.path, { headings: scanHeadings(text).map((h) => h.text), elements: /^ {0,3}</m.test(note.text) ? scanElements(note.text) : [] });
    else this.outlines.delete(note.path);
    // A host that cannot read AsciiDoc metadata hands none; the parsed properties stand in.
    const frontmatter = note.frontmatter ?? adoc?.meta ?? null;
    const written = [...new Set([...labelsOf(frontmatter), ...(note.extraLabels ?? [])])];
    this.written.set(note.path, written);
    const types = writtenTypesOf(frontmatter);
    if (types) this.writtenTypes.set(note.path, types);
    else this.writtenTypes.delete(note.path);
    this.nodeMap.set(note.path, {
      id: note.path,
      labels: this.expandLabels(this.canonicalLabels(written)),
      // A frontmatter `title` (OKF's display name) wins over the document title and the file name.
      props: { ...(frontmatter ?? {}), ...canonicalTypeProps(types, this.typeAliases), path: note.path, title: frontmatterTitle(frontmatter) ?? adoc?.title ?? titleOf(note.path) },
      stub: false,
    });
    const { edges: inText, diagnostics: bodyDiagnostics } = adoc ? { edges: adoc.edges, diagnostics: adoc.warnings } : parseEdges(text, note.path, this.options);
    const parsed = note.skipEdge ? inText.filter((e) => !note.skipEdge!(e)) : inText;
    if (text !== note.text) bodyDiagnostics.push(...mdxPropsDiagnostics(note.path, note.text, text, parsed));
    if (!adoc) numberIncludes(parsed);
    const diagnostics = note.frontmatterError && !adoc?.metaError ? [frontmatterYaml(note.path, note.frontmatterError), ...bodyDiagnostics] : bodyDiagnostics;
    const fromFrontmatter = this.options.frontmatterEdges ? frontmatterEdges(frontmatter, note.path, diagnostics) : [];
    const edges = fromFrontmatter.length || note.edges?.length ? [...parsed, ...fromFrontmatter, ...(note.edges ?? [])] : parsed;
    this.files.set(note.path, { parsed: edges, diagnostics, edgeIds: [], skipped: [] });
    this.addEdges(note.path);

    const touched = new Set([note.path]);
    // A new note may satisfy links that were stubs before; a former edge note, links that were refused.
    if (isNew) this.reresolve(this.sourcesOfStubs(note.path), touched);
    if (wasEdgeNote) this.reresolve(new Set(this.incoming.get(note.path) ?? []), touched);
    this.emit(touched);
  }

  /** An edge note contributes one edge from `from` to `to` and no node. */
  // @lat: [[edge-syntax#Edge notes]]
  // @tg: implements:: [[openspec:graph-model#Edge notes]]
  private upsertEdgeNote(note: NoteInput, isNew: boolean, wasEdgeNote: boolean): void {
    this.outlines.delete(note.path);
    const fm = note.frontmatter ?? {};
    const wasNode = this.nodeMap.has(note.path);
    this.nodeMap.delete(note.path);
    this.written.delete(note.path);
    this.writtenTypes.delete(note.path);
    const from = endpointLink(fm.from, note.path);
    const to = endpointLink(fm.to, note.path);
    const rawType = typeof fm.edgeType === 'string' ? fm.edgeType.trim() : '';
    const sign: Sign = rawType.startsWith('-') ? -1 : 1;
    const type = rawType.replace(/^[+-]/, '').trim();
    const missing = [!from && 'from', !to && 'to', !type && 'edgeType'].filter((x): x is string => !!x);
    const diagnostics: Diagnostic[] = [];
    const parsed: ParsedEdge[] = [];
    if (missing.length) {
      diagnostics.push({ path: note.path, line: 0, column: 0, ...styledMessage(st`Edge note is missing ${st.join(missing.map(st.prop))}; it declares no edge`), code: 'edge-note' });
      this.incompleteEdgeNotes.add(note.path);
    } else {
      this.incompleteEdgeNotes.delete(note.path);
      const props: Props = {};
      for (const [k, v] of Object.entries(fm)) if (!EDGE_NOTE_KEYS.has(k)) props[k] = v as Props[string];
      parsed.push({ type, sign, target: to!.target, subpath: to!.subpath, alias: null, props, line: 0, heading: null });
    }
    this.files.set(note.path, { parsed, diagnostics, edgeIds: [], from: from && !missing.length ? from : undefined, skipped: [] });
    this.addEdges(note.path);

    const touched = new Set([note.path]);
    if (isNew) this.reresolve(this.sourcesOfStubs(note.path), touched);
    // Links to a former node now refuse it.
    if (wasNode && !wasEdgeNote) this.reresolve(new Set(this.incoming.get(note.path) ?? []), touched);
    this.emit(touched);
  }

  private isIncompleteEdgeNote(path: string): boolean {
    return this.incompleteEdgeNotes.has(path);
  }

  // @tg: implements:: [[openspec:graph-model#Incremental updates]]
  removeNote(path: string): void {
    if (!this.files.has(path)) return;
    this.dropEdges(path);
    this.files.delete(path);
    this.outlines.delete(path);
    this.nodeMap.delete(path);
    this.written.delete(path);
    this.writtenTypes.delete(path);
    this.incompleteEdgeNotes.delete(path);
    this.adocSections.delete(path);
    const touched = new Set([path]);
    // Edges that pointed at the removed note now resolve to stubs.
    this.reresolve(new Set(this.incoming.get(path) ?? []), touched);
    this.emit(touched);
  }

  renameNote(oldPath: string, note: NoteInput): void {
    this.removeNote(oldPath);
    this.upsertNote(note);
  }

  // ---- internals ---------------------------------------------------------

  /**
   * Notes with a link to a stub that a new note at `path` may now satisfy. A link resolves only to a note
   * whose file name matches its last segment, so only stubs with that name qualify; scanning every stub
   * made each new note cost the whole vault and indexing quadratic.
   */
  // @tg: implements:: [[openspec:graph-model#Incremental updates]]
  private sourcesOfStubs(path: string): Set<string> {
    const out = new Set<string>();
    for (const stub of this.stubsByName.get(nameKey(path)) ?? []) for (const s of this.incoming.get(stub) ?? []) out.add(s);
    return out;
  }

  private reresolve(sources: Set<string>, touched: Set<string>): void {
    for (const src of sources) {
      if (!this.files.has(src)) continue;
      this.dropEdges(src);
      this.addEdges(src);
      touched.add(src);
    }
  }

  // @lat: [[edge-syntax#Edge identity]]
  // @tg: implements:: [[openspec:edge-parsing#Source heading is recorded]]
  // @tg: implements:: [[openspec:graph-model#Derived edge IDs]]
  private addEdges(path: string): void {
    const file = this.files.get(path)!;
    const ordinals = new Map<string, number>();
    let source = path;
    if (file.from) {
      const src = this.endpoint(file.from.target, file.from.subpath, path, 0, file);
      if (src === null) return;
      source = src;
    }
    for (const p of file.parsed) {
      const target = this.endpoint(p.target, p.subpath, path, p.line, file);
      if (target === null) {
        if (file.from) this.releaseEndpoint(source);
        continue;
      }
      const key = `${source}#${p.type}#${target}`;
      const n = ordinals.get(key) ?? 0;
      ordinals.set(key, n + 1);
      const pinned = p.props.id;
      // An edge note's path is a stable id that no derived id can take.
      const id = typeof pinned === 'string' || typeof pinned === 'number' ? String(pinned) : file.from ? path : `${key}#${n}`;
      const edge: GraphEdge = {
        id,
        type: p.type,
        sign: p.sign,
        source,
        target,
        props: p.props,
        heading: p.heading,
        line: p.line,
      };
      if (file.from) edge.file = path;
      if (p.code) edge.code = true;
      if (this.edgeMap.has(id)) {
        file.diagnostics.push({ path, line: p.line, column: 0, ...styledMessage(st`Duplicate edge id '${st.propValue(id)}' ignored`), code: 'edge-syntax' });
        this.releaseEndpoint(target);
        if (file.from) this.releaseEndpoint(source);
        continue;
      }
      this.edgeMap.set(id, edge);
      file.edgeIds.push(id);
      setAdd(this.out, source, id);
      setAdd(this.in, target, id);
      setAdd(this.incoming, target, path);
      if (file.from) setAdd(this.incoming, source, path);
    }
  }

  /**
   * Resolve one endpoint written in `path` to a node id, creating a stub when
   * it matches no note. Returns null, with a diagnostic, for an edge note.
   */
  // @tg: implements:: [[openspec:graph-model#Links to edge notes]]
  private endpoint(link: string, subpath: string | null, path: string, line: number, file: FileState): string | null {
    const sub = subpath ? this.resolveSub?.(link, subpath, path) : null;
    const resolved = sub && this.nodeMap.has(sub) ? sub : this.resolve(link, path);
    const ambiguous = resolved ? null : this.resolve.ambiguous?.(link, path);
    if (ambiguous) {
      file.diagnostics.push({ path, line, column: 0, ...styledMessage(st`Ambiguous link '${st.loc(link)}' matches ${st.join(ambiguous.map(st.loc), ' and ')}; write the extension, e.g. ${st.link(`[[${ambiguous[0]}]]`)}`), code: 'ambiguous-link' });
    }
    if (resolved && (this.files.get(resolved)?.from !== undefined || this.incompleteEdgeNotes.has(resolved))) {
      file.diagnostics.push({ path, line, column: 0, ...styledMessage(st`'${st.loc(link)}' is an edge note, not a node; no edge is created`), code: 'edge-note' });
      file.skipped.push(resolved);
      setAdd(this.incoming, resolved, path);
      return null;
    }
    return resolved ?? this.ensureStub(link);
  }

  /** Undo the stub reference `endpoint` took, if it made one. */
  private releaseEndpoint(id: string): void {
    if (this.stubRefs.has(id)) this.releaseStub(id);
  }

  private dropEdges(path: string): void {
    const file = this.files.get(path);
    if (!file) return;
    // Diagnostics added during edge building (duplicate ids, refused links) are rebuilt with the edges.
    file.diagnostics = file.diagnostics.filter((d) => !d.message.startsWith('Duplicate edge id') && !(d.code === 'edge-note' && d.message.includes('is an edge note')) && d.code !== 'ambiguous-link');
    for (const t of file.skipped) setDel(this.incoming, t, path);
    file.skipped = [];
    for (const id of file.edgeIds) {
      const e = this.edgeMap.get(id);
      if (!e) continue;
      this.edgeMap.delete(id);
      setDel(this.out, e.source, id);
      setDel(this.in, e.target, id);
      setDel(this.incoming, e.target, path);
      if (this.stubRefs.has(e.target)) this.releaseStub(e.target);
      if (e.file) {
        setDel(this.incoming, e.source, path);
        if (this.stubRefs.has(e.source)) this.releaseStub(e.source);
      }
    }
    file.edgeIds = [];
  }

  // @lat: [[graph-model#Nodes]]
  // @tg: implements:: [[openspec:graph-model#Stub nodes for unresolved links]]
  private ensureStub(link: string): string {
    const id = stubId(link);
    if (!this.stubRefs.has(id)) setAdd(this.stubsByName, nameKey(id), id);
    this.stubRefs.set(id, (this.stubRefs.get(id) ?? 0) + 1);
    if (!this.nodeMap.has(id)) {
      this.nodeMap.set(id, { id, labels: [], props: { title: titleOf(id), path: null }, stub: true });
    }
    return id;
  }

  // @tg: implements:: [[openspec:graph-model#Stub nodes for unresolved links]]
  private releaseStub(id: string): void {
    const n = (this.stubRefs.get(id) ?? 0) - 1;
    if (n > 0) {
      this.stubRefs.set(id, n);
      return;
    }
    this.stubRefs.delete(id);
    setDel(this.stubsByName, nameKey(id), id);
    if (this.nodeMap.get(id)?.stub) this.nodeMap.delete(id);
  }

  private emit(paths: Set<string>): void {
    this.changes++;
    const list = [...paths];
    for (const fn of this.listeners) fn(list);
  }
}

function sameHierarchy(a: ReadonlyMap<string, readonly string[]>, b: ReadonlyMap<string, readonly string[]>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) {
    const w = b.get(k);
    if (!w || w.length !== v.length || v.some((x, i) => x !== w[i])) return false;
  }
  return true;
}

// @lat: [[graph-model#Node types]]
// @tg: implements:: [[openspec:graph-model#Frontmatter title]]
// @tg: implements:: [[openspec:graph-model#Node labels from frontmatter]]
// @tg: implements:: [[openspec:graph-model#Type aliases resolve to the primary name]]
export function labelsOf(frontmatter: Record<string, unknown> | null | undefined, aliases?: ReadonlyMap<string, string> | null): string[] {
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
  // `types` is where an OKF export keeps the full list, since OKF's `type` is a single string.
  const raw = [...list(frontmatter?.type), ...list(frontmatter?.types)];
  const names = raw.filter((x): x is string | number => typeof x === 'string' || typeof x === 'number').map(String).map((s) => s.trim()).filter(Boolean);
  return [...new Set(aliases?.size ? names.map((n) => aliases.get(n) ?? n) : names)];
}

/** `type` and `types` as written, or null when the frontmatter has neither. */
function writtenTypesOf(frontmatter: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!frontmatter || (frontmatter.type === undefined && frontmatter.types === undefined)) return null;
  const out: Record<string, unknown> = {};
  if (frontmatter.type !== undefined) out.type = frontmatter.type;
  if (frontmatter.types !== undefined) out.types = frontmatter.types;
  return out;
}

/**
 * `type` and `types` with each alias replaced by its primary name, keeping the
 * shape as written: a string stays a string, a list stays a list (without the
 * repeats an alias and its primary name would make).
 */
function canonicalTypeProps(written: Record<string, unknown> | null, aliases: ReadonlyMap<string, string>): Record<string, unknown> {
  if (!written) return {};
  const one = (v: unknown) => (typeof v === 'string' ? (aliases.get(v.trim()) ?? v) : v);
  const fix = (v: unknown): unknown => (Array.isArray(v) ? [...new Set(v.map(one))] : one(v));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(written)) out[k] = aliases.size ? fix(v) : v;
  return out;
}

function sameMap(a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}

/** Frontmatter keys an edge note uses itself; all others become edge properties. */
const EDGE_NOTE_KEYS = new Set(['type', 'types', 'from', 'to', 'edgeType']);

/** A note whose frontmatter `type` is `edge`, or a list containing it. */
// @tg: implements:: [[openspec:graph-model#Edge notes]]
export function isEdgeNote(frontmatter: Record<string, unknown> | null | undefined): boolean {
  const t = frontmatter?.type;
  return (Array.isArray(t) ? t : [t]).some((x) => typeof x === 'string' && x.trim().toLowerCase() === 'edge');
}

const WIKILINK = /^\[\[([^\]|#]*)(?:#([^\]|]*))?(?:\|[^\]]*)?\]\]$/;
const MDLINK = /^\[[^\]]*\]\((.*)\)$/;

/**
 * Endpoint of an edge note from a frontmatter value: `[[X]]`, `[t](x.md)` or
 * bare link text. Unquoted `[[X]]` in YAML arrives as `[["X"]]` and is accepted.
 */
function endpointLink(v: unknown, sourcePath: string): { target: string; subpath: string | null } | null {
  while (Array.isArray(v) && v.length === 1) v = v[0];
  if (typeof v !== 'string' || !v.trim()) return null;
  const raw = v.trim();
  const wiki = WIKILINK.exec(raw);
  if (wiki) return wiki[1]!.trim() ? { target: wiki[1]!.trim(), subpath: wiki[2]?.trim() || null } : null;
  const md = MDLINK.exec(raw);
  if (md) return markdownTarget(md[1]!, sourcePath);
  return { target: raw, subpath: null };
}

function frontmatterTitle(frontmatter: Record<string, unknown> | null | undefined): string | null {
  const t = frontmatter?.title;
  return typeof t === 'string' && t.trim() ? t.trim() : null;
}

export function titleOf(path: string): string {
  const base = path.split('/').pop() ?? path;
  return base.replace(/\.(?:mdx?|adoc)$/, '');
}

/** Node id of a stub: the link text without a note extension. */
function stubId(link: string): string {
  return link.replace(/\.(?:mdx?|adoc)$/, '');
}

/**
 * The file name a link or note path is matched by: last path segment, without a `#` fragment or note
 * extension, case-folded. A link and the note it resolves to always share it (resolution is by name or
 * by path suffix, case-insensitively); unrelated names may share it too, which only costs a re-resolve.
 */
function nameKey(id: string): string {
  const path = id.split('#')[0]!.trim();
  return path.slice(path.lastIndexOf('/') + 1).replace(/\.(?:mdx?|adoc)$/i, '').normalize('NFC').toLowerCase();
}

function setAdd<K, V>(m: Map<K, Set<V>>, k: K, v: V): void {
  let s = m.get(k);
  if (!s) m.set(k, (s = new Set()));
  s.add(v);
}
function setDel<K, V>(m: Map<K, Set<V>>, k: K, v: V): void {
  const s = m.get(k);
  if (!s) return;
  s.delete(v);
  if (s.size === 0) m.delete(k);
}

/**
 * The `frontmatter-yaml` diagnostic for a host's frontmatter error. The AsciiDoc parser reports its own
 * leading block, so the graph adds this only when that parser found nothing: each error is reported once.
 */
// @tg: implements:: [[openspec:graph-model#Invalid frontmatter reported]]
function frontmatterYaml(path: string, error: string): Diagnostic {
  return { path, line: 0, column: 0, message: `${error.charAt(0).toUpperCase()}${error.slice(1)}; the note is read without properties.`, code: 'frontmatter-yaml' };
}

/**
 * Give each `includes` edge written in a Markdown note an `order`: its position among the note's
 * `includes` edges, counted from 1 in line order. AsciiDoc gets the same property from its
 * `include::` lines; Markdown has no such directive, so the order of the lines is the reading order.
 * An `order` written on the line wins, and the next unnumbered line continues from the highest order so far.
 */
// @tg: implements:: [[openspec:asciidoc-notes#Includes become ordered edges]] {confidence: partial}
export function numberIncludes(edges: ParsedEdge[]): void {
  let order = 0;
  for (const e of edges) {
    if (e.type !== 'includes') continue;
    const written = e.props.order;
    if (typeof written === 'number') order = Math.max(order, written);
    else e.props = { ...e.props, order: ++order };
  }
}
