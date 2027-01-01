import { statSync } from 'node:fs';
import { join } from 'node:path';
import { buildLatGraph, isSpecTarget, scanFile, type Annotation, type Graph, type GraphEdge, type GraphNode } from '@typedgraph/core';
import { parseYaml } from '@typedgraph/node-vault';
import type { Project } from './project.mjs';

/**
 * The intent graph of a project, shared by `tg impact`, `tg context` and `tg drift`: lat.md sections, spec
 * requirements and scenarios, and the annotated code, with every typed edge from docs and `@tg:` comments. It is the
 * graph `tg cypher --code annotated` queries.
 */
export function intentGraph(project: Project): Graph {
  return buildLatGraph(project.index(), {
    code: { mode: 'annotated', files: project.codeSources() },
    specs: project.specIndex(),
    schemas: project.schemas(),
    notes: project.noteInputs(),
    parseYaml,
  }).graph;
}

/** A link target as written in an annotation, resolved to its graph node id (section, requirement or scenario). */
export function resolveAnnotationTarget(project: Project, target: string): string {
  if (!isSpecTarget(target)) {
    // `resolve` gives the section's id as written; `resolveRef` a lower-cased form that is not a graph node id.
    const r = project.index().resolve(target);
    return r.kind === 'section' || r.kind === 'element' ? r.id : project.index().resolveRef(target).resolved;
  }
  const r = project.specIndex()?.resolve(target);
  return r?.kind === 'requirement' ? r.requirement.id : r?.kind === 'scenario' ? r.scenario.id : target;
}

/** A target given to `tg impact` or `tg context`, with its file as the graph names it. */
export interface Target {
  /** What was typed, for messages. */
  given: string;
  /** The target with its path made project-relative; as typed when it names no file (a section id, a requirement). */
  text: string;
  /** The project-relative file or folder, null when the target names none that exists. */
  file: string | null;
  /** What follows the first `#`: a symbol or a heading. */
  fragment: string | null;
  /** Whether `file` is a folder; it then has no fragment. */
  folder: boolean;
}

/**
 * Read a target whose path may be written relative to `cwd`, with `./` or `..`, or absolute. A section id keeps its
 * meaning when only a path below `cwd` is spelled the same, and a folder has no fragment.
 */
export function parseTarget(project: Project, given: string, cwd?: string): Target {
  if (isSpecTarget(given)) return { given, text: given, file: null, fragment: null, folder: false };
  const hash = given.indexOf('#');
  const fragment = hash === -1 ? null : given.slice(hash + 1);
  const path = hash === -1 ? given : given.slice(0, hash);
  let file = project.relativePath(path, cwd);
  if (file !== null && project.relativePath(path) === null && project.index().resolve(given).kind === 'section') file = null;
  const folder = file !== null && statSync(join(project.root, file)).isDirectory();
  if (folder && fragment !== null) file = null;
  return { given, text: file === null ? given : hash === -1 ? file : `${file}#${fragment}`, file, fragment, folder: folder && file !== null };
}

/**
 * The graph node a target names in docs: a spec requirement or scenario, or a lat.md section by id, short id or
 * `lat.md/file.md#Heading`. A section of a note stands for the note, which is one node. Null when it names none.
 */
export function intentOfTarget(project: Project, graph: Graph, target: Target): string | null {
  if (isSpecTarget(target.text)) {
    const id = resolveAnnotationTarget(project, target.text);
    return graph.node(id) ? id : null;
  }
  const index = project.index();
  let r = index.resolve(target.text);
  // Section ids leave the extension out.
  if (r.kind !== 'section' && target.file?.endsWith('.md')) r = index.resolve(`${target.file.slice(0, -'.md'.length)}${target.fragment === null ? '' : `#${target.fragment}`}`);
  if (r.kind !== 'section') return null;
  return [r.id, r.section.filePath].find((id) => graph.node(id)) ?? null;
}

/** Whether a project file lies in a target folder, `.` being the whole project. */
export const inFolder = (folder: string, file: string): boolean => folder === '.' || file.startsWith(`${folder}/`);

/** Symbol path of an annotation's source (`Class#method`), or null for a file-level annotation. */
export const annotationSymbol = (a: Annotation): string | null => (a.source.kind === 'symbol' ? a.source.symbolPath : null);

/** Where a node lives, for citing it: its file and 1-based line. */
export interface Loc {
  id: string;
  title: string;
  labels: string[];
  file: string | null;
  line: number | null;
}

export function locOf(graph: Graph, id: string): Loc {
  const n: GraphNode | undefined = graph.node(id);
  const p = (n?.props ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' ? v : null);
  const file = typeof p.file === 'string' ? p.file : typeof p.path === 'string' && !String(p.path).includes(':') ? (String(p.path).split('#')[0] ?? null) : null;
  return {
    id,
    title: String(p.title ?? p.name ?? id),
    labels: [...(n?.labels ?? [])].sort(),
    file,
    line: num(p.startLine) ?? num(p.line),
  };
}

export const isCode = (graph: Graph, id: string): boolean => {
  const l = graph.node(id)?.labels ?? [];
  return l.includes('CodeSymbol') || l.includes('CodeFile');
};

export const isSection = (graph: Graph, id: string): boolean => (graph.node(id)?.labels ?? []).includes('Section');

/** Code location of an edge's source: the file, the symbol path when it is a symbol node, and the edge's line. */
export function codeLoc(graph: Graph, e: GraphEdge): { file: string; symbol: string | null; line: number; test: string | null } {
  const p = (graph.node(e.source)?.props ?? {}) as Record<string, unknown>;
  const file = typeof p.path === 'string' ? p.path : e.source.split('#')[0]!;
  const symbol = typeof p.symbol === 'string' ? p.symbol : null;
  return { file, symbol, line: e.line, test: typeof e.props.test === 'string' ? e.props.test : null };
}

/** Symbols of a file with their ranges widened up to the first annotation comment attached to them. */
export function symbolRanges(path: string, text: string, annotations: Annotation[]): { reliable: boolean; symbols: { path: string; start: number; end: number }[] } | null {
  const scan = scanFile(path, text);
  if (!scan) return null;
  const first = new Map<string, number>();
  for (const a of annotations) {
    const s = annotationSymbol(a);
    if (s && a.file === path) first.set(s, Math.min(first.get(s) ?? a.line, a.line));
  }
  return {
    reliable: scan.reliable,
    symbols: scan.symbols.map((s) => {
      const sp = s.parent ? `${s.parent}#${s.name}` : s.name;
      return { path: sp, start: Math.min(s.startLine, first.get(sp) ?? s.startLine), end: s.endLine };
    }),
  };
}

export const byId = <T extends { id: string }>(a: T, b: T): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export const uniqBy = <T,>(xs: T[], key: (x: T) => string): T[] => {
  const seen = new Set<string>();
  return xs.filter((x) => (seen.has(key(x)) ? false : (seen.add(key(x)), true)));
};
