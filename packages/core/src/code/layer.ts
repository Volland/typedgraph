import type { ParsedEdge } from '../edges/parse.js';
import type { Graph } from '../graph/graph.js';
import { isSourceTarget, splitTarget } from '../latmd/links.js';
import { scanAnnotations, type Annotation } from './annotations.js';
import { langOfFile, scanFile, type CodeSymbol } from './symbols.js';

/** How much code enters the graph: nothing, only annotated symbols (and what they point at), or every symbol. */
export type CodeMode = 'off' | 'annotated' | 'all';

export interface CodeSource {
  /** Project-relative posix path. */
  path: string;
  text: string;
}

/** One derived node, ready for `Graph.upsertNote` (empty text, pre-parsed edges). */
export interface CodeNode {
  path: string;
  frontmatter: Record<string, unknown>;
  edges: ParsedEdge[];
}

export interface CodeLayer {
  nodes: CodeNode[];
  /** Annotation targets that resolved to nothing, with where they were written. */
  unresolved: { file: string; line: number; target: string }[];
  /** Annotation edges the layer holds, by file, line, type and the target as written. */
  resolved: ReadonlySet<string>;
}

/** Key of an annotation edge in {@link CodeLayer.resolved}; `line` is 1-based. */
export const annotationKey = (file: string, line: number, type: string, target: string): string => JSON.stringify([file, line, type, target]);

/** Node key of a symbol: `path#Class#method`, the same text a `[[path#symbol]]` link carries. */
// @tg: implements:: [[openspec:code-layer#Link and node identity agree]]
export function symbolKey(file: string, symbolPath: string): string {
  return `${file}#${symbolPath}`;
}

const pathOf = (s: CodeSymbol): string => (s.parent ? `${s.parent}#${s.name}` : s.name);

function edge(type: string, sign: 1 | -1, target: string, props: ParsedEdge['props'], line: number): ParsedEdge {
  return { type, sign, target, subpath: null, alias: null, props, line, heading: null };
}

/**
 * Derive `CodeFile` and `CodeSymbol` nodes with `contains` edges and the
 * annotation edges written in comments. `resolveTarget` maps a non-code link
 * target (e.g. `auth#Login`) to the node key it should point at, or null.
 */
// @tg: implements:: [[cli#Code layer]] {since: "2026-10-04"}
// @lat: [[cli#Code layer]]
// @tg: implements:: [[openspec:code-layer#Code mode setting]]
// @tg: implements:: [[openspec:code-layer#Derived code nodes]]
// @tg: implements:: [[openspec:code-layer#Queryable code nodes]]
// @tg: implements:: [[openspec:code-layer#Contains edges]]
export function buildCodeLayer(
  files: CodeSource[],
  mode: CodeMode,
  resolveTarget: (target: string, sourceFile: string) => string | null,
  /** Links written outside source files (`src/a.ts`, `src/a.ts#login`), such as an AsciiDoc include; their files and symbols get nodes too. */
  extraTargets: readonly string[] = [],
  /** MDX pages among `files` that are notes too; the caller joins their `CodeFile` node with the note. */
  pages: ReadonlySet<string> = new Set(),
): CodeLayer {
  if (mode === 'off') return { nodes: [], unresolved: [], resolved: new Set() };
  interface Scanned {
    file: CodeSource;
    /** Scanned on first use: in `annotated` mode most files carry no annotation and are never asked for symbols. */
    readonly symbols: CodeSymbol[];
    annotations: Annotation[];
  }
  const scanned = new Map<string, Scanned>();
  for (const f of files) {
    if (!langOfFile(f.path)) continue;
    let symbols: CodeSymbol[] | null = null;
    scanned.set(f.path, {
      file: f,
      get symbols() {
        return (symbols ??= scanFile(f.path, f.text)?.symbols ?? []);
      },
      annotations: scanAnnotations(f.path, f.text).annotations,
    });
  }

  // Which symbols and files get nodes.
  const wantFile = new Set<string>();
  const wantSymbol = new Set<string>(); // symbolKey
  const codeTarget = (target: string): { file: string; symbol: string } | null => {
    if (!isSourceTarget(target)) return null;
    const { file, rest } = splitTarget(target);
    // An MDX page that is a note is one node, and a link to a part of it ends there.
    if (pages.has(file)) return null;
    return rest && scanned.has(file) ? { file, symbol: rest } : null;
  };
  for (const [path, sc] of scanned) {
    if (mode === 'all') {
      wantFile.add(path);
      for (const s of sc.symbols) wantSymbol.add(symbolKey(path, pathOf(s)));
      continue;
    }
    for (const a of sc.annotations) {
      wantFile.add(path);
      if (a.source.kind === 'symbol') wantSymbol.add(symbolKey(path, a.source.symbolPath));
      for (const e of a.edges) {
        const ct = codeTarget(e.target);
        if (ct) {
          wantFile.add(ct.file);
          wantSymbol.add(symbolKey(ct.file, ct.symbol));
        }
      }
    }
  }

  if (mode === 'annotated') {
    for (const t of extraTargets) {
      const { file, rest } = splitTarget(t);
      if (!scanned.has(file)) continue;
      wantFile.add(file);
      if (rest && codeTarget(t)) wantSymbol.add(symbolKey(file, rest));
    }
  }

  // A wanted member brings its class or section along, so `contains` edges always have a source. A Set visits what is
  // added while it is walked, so this reaches every level.
  for (const key of wantSymbol) {
    const { file, rest } = splitTarget(key);
    const sym = scanned.get(file)?.symbols.find((s) => pathOf(s) === rest);
    if (sym?.parent) wantSymbol.add(symbolKey(file, sym.parent));
  }

  const nodes = new Map<string, CodeNode>();
  const unresolved: CodeLayer['unresolved'] = [];
  for (const path of wantFile) {
    const sc = scanned.get(path);
    if (!sc) continue;
    nodes.set(path, { path, frontmatter: { type: 'CodeFile', lang: langOfFile(path), lines: sc.file.text.split('\n').length }, edges: [] });
  }
  for (const key of wantSymbol) {
    const { file, rest } = splitTarget(key);
    const sc = scanned.get(file);
    const sym = sc?.symbols.find((s) => pathOf(s) === rest);
    if (!sc || !sym) continue;
    nodes.set(key, {
      path: key,
      frontmatter: { type: 'CodeSymbol', name: sym.name, kind: sym.kind, lang: langOfFile(file), path: file, symbol: rest, lines: `${sym.startLine}-${sym.endLine}`, startLine: sym.startLine, endLine: sym.endLine, signature: sym.signature },
      edges: [],
    });
  }
  // The file contains top-level symbols, a class its members and a section its subsections. A parent may come after its member above.
  for (const { path: key, frontmatter: f } of nodes.values()) {
    if (f.type !== 'CodeSymbol') continue;
    const file = String(f.path);
    const parent = scanned.get(file)?.symbols.find((s) => pathOf(s) === f.symbol)?.parent;
    nodes.get(parent ? symbolKey(file, parent) : file)?.edges.push(edge('contains', 1, key, {}, Number(f.startLine)));
  }

  // Annotation edges.
  const resolved = new Set<string>();
  for (const sc of scanned.values()) {
    for (const a of sc.annotations) {
      const from = a.source.kind === 'symbol' ? symbolKey(a.file, a.source.symbolPath) : a.file;
      const node = nodes.get(from);
      if (!node) continue;
      for (const e of a.edges) {
        const ct = codeTarget(e.target);
        const target = ct ? (nodes.has(symbolKey(ct.file, ct.symbol)) ? symbolKey(ct.file, ct.symbol) : null) : resolveTarget(e.target, a.file);
        if (!target) {
          unresolved.push({ file: a.file, line: a.line, target: e.target });
          continue;
        }
        node.edges.push(edge(e.type, e.sign, target, e.props, a.line));
        resolved.add(annotationKey(a.file, a.line, e.type, e.target));
      }
    }
  }
  return { nodes: [...nodes.values()], unresolved, resolved };
}

/** Add one derived node to a graph; node `path` is the code file (the graph key is the node id) and `title` the symbol or file name. */
// @tg: implements:: [[openspec:code-layer#Derived code nodes]]
// @tg: implements:: [[openspec:code-layer#Queryable code nodes]]
export function upsertCodeNode(graph: Graph, n: CodeNode): void {
  graph.upsertNote({ path: n.path, text: '', frontmatter: n.frontmatter, edges: n.edges });
  const node = graph.node(n.path);
  if (!node) return;
  node.props.path = typeof n.frontmatter.path === 'string' ? n.frontmatter.path : n.path;
  node.props.title = typeof n.frontmatter.name === 'string' ? n.frontmatter.name : n.path.slice(n.path.lastIndexOf('/') + 1);
}
