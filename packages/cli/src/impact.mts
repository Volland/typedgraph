import { lookupSymbol, scanAnnotations, type Annotation, type Graph, type GraphEdge } from '@typedgraph/core';
import { z } from 'zod';
import { diffChanges, diffSince, isWorkTree, showFile, unstagedFiles, type Diff, type FileChange, type LineRange } from './git.mjs';
import { annotationSymbol, byId, codeLoc, inFolder, intentGraph, intentOfTarget, isCode, isSection, locOf, parseTarget, resolveAnnotationTarget, symbolRanges, uniqBy } from './intent.mjs';
import { Project } from './project.mjs';

// ---- output schema ------------------------------------------------------------------------------------------------

const ref = z.object({ id: z.string(), title: z.string(), file: z.string().nullable(), line: z.number().nullable() });
const codeRef = z.object({ file: z.string(), symbol: z.string().nullable(), line: z.number(), test: z.string().nullable() });
const props = z.record(z.string(), z.unknown());

const intentItem = ref.extend({
  edge: z.string(),
  kind: z.string(),
  scenarios: z.array(ref.extend({ tests: z.array(codeRef) })),
  tests: z.array(codeRef),
  docs: z.array(ref),
});

const unit = z.object({
  id: z.string(),
  file: z.string(),
  symbol: z.string().nullable(),
  status: z.enum(['changed', 'added', 'removed']),
  wholeFile: z.boolean(),
  intents: z.array(intentItem),
  constraints: z.array(ref.extend({ via: z.string(), props })),
  contradictions: z.array(ref.extend({ sign: z.number(), direction: z.enum(['out', 'in']), props })),
});

const changedIntent = ref.extend({
  kind: z.enum(['section', 'requirement']),
  /** Gone from the docs, though code still points at it; `file` and `line` are then those of the base. */
  removed: z.boolean(),
  implementedBy: z.array(codeRef),
  verifiedBy: z.array(codeRef),
});

const lost = z.object({
  file: z.string(),
  symbol: z.string().nullable(),
  line: z.number(),
  type: z.enum(['implements', 'verifies']),
  target: z.string(),
  test: z.string().nullable(),
  nowUncovered: z.boolean(),
});

/** The `--json` output of `tg impact`, version 1; the MCP tool publishes it as `outputSchema`. */
export const impactShape = {
  version: z.literal(1),
  base: z.string().nullable(),
  mode: z.enum(['targets', 'since', 'staged']),
  units: z.array(unit),
  changedIntent: z.array(changedIntent),
  lost: z.array(lost),
  tests: z.array(z.string()),
};
export const impactSchema = z.object(impactShape);
export type Impact = z.infer<typeof impactSchema>;
type Unit = z.infer<typeof unit>;

export class ImpactInputError extends Error {}

// ---- what changed ---------------------------------------------------------------------------------------------------

interface UnitSeed {
  file: string;
  symbol: string | null;
  status: Unit['status'];
  wholeFile: boolean;
  /** For removed units: the annotations they carried at the base. */
  removedAnnotations?: Annotation[];
}

const LINE_CAP = 20_000;

/** Units touched by line ranges of one file's current text. */
// @tg: implements:: [[openspec:tg-impact#Changed symbols from a diff]]
// @tg: implements:: [[openspec:tg-impact#Files without reliable symbols]]
function unitsOfRanges(project: Project, path: string, ranges: LineRange[], status: 'changed' | 'added'): UnitSeed[] {
  const text = project.text(path);
  if (text === null) return [];
  const symbols = symbolRanges(path, text, project.annotations().annotations);
  if (!symbols || !symbols.reliable) return [{ file: path, symbol: null, status, wholeFile: true }];
  const hit = new Set<string>();
  let fileLevel = false;
  for (const [a, b] of ranges) {
    const end = Math.min(b, a + LINE_CAP);
    for (let line = a; line <= end; line++) {
      // Innermost: the smallest range containing the line.
      let best: { path: string; start: number; end: number } | null = null;
      for (const s of symbols.symbols) if (s.start <= line && line <= s.end && (!best || s.end - s.start < best.end - best.start)) best = s;
      if (best) hit.add(best.path);
      else fileLevel = true;
    }
  }
  const out: UnitSeed[] = [...hit].sort().map((symbol) => ({ file: path, symbol, status, wholeFile: false }));
  if (fileLevel) out.unshift({ file: path, symbol: null, status, wholeFile: false });
  return out;
}

/** Symbols present at the base and gone now, with the annotations they carried. */
function removedUnits(change: FileChange, baseText: string, project: Project): UnitSeed[] {
  const base = scanAnnotations(change.oldPath, baseText).annotations;
  const before = symbolRanges(change.oldPath, baseText, base);
  if (!before) return [];
  const nowText = change.status === 'deleted' ? null : project.text(change.path);
  const now = nowText === null ? null : symbolRanges(change.path, nowText, []);
  const present = new Set(now?.symbols.map((s) => s.path) ?? []);
  const gone = uniqBy(before.symbols.filter((s) => !present.has(s.path)), (s) => s.path);
  return gone.map((s) => ({ file: change.path, symbol: s.path, status: 'removed' as const, wholeFile: false, removedAnnotations: base.filter((a) => annotationSymbol(a) === s.path) }));
}

/** Innermost lat.md sections and the spec requirements whose lines a change touches. */
function changedIntentIds(project: Project, change: FileChange): string[] {
  if (change.status === 'deleted') return [];
  const ids = new Set<string>();
  const sections = project.index().sections().filter((s) => s.filePath === change.path);
  const reqs = (project.specIndex()?.requirements() ?? []).filter((r) => r.file === change.path).sort((a, b) => a.line - b.line);
  const lineCount = (project.text(change.path) ?? '').split('\n').length;
  for (const [a, b] of change.newRanges) {
    for (let line = a; line <= Math.min(b, lineCount); line++) {
      let best: (typeof sections)[number] | null = null;
      for (const s of sections) if (s.startLine <= line && line <= s.endLine && (!best || s.endLine - s.startLine < best.endLine - best.startLine)) best = s;
      if (best) ids.add(best.id);
      const r = reqs.filter((q) => q.line <= line).pop();
      if (r) ids.add(r.id);
    }
  }
  return [...ids];
}

// ---- what depends on it ---------------------------------------------------------------------------------------------

/**
 * A unit's outgoing edges come from its annotations, resolved like the graph resolves them, so a file in a language
 * the code layer does not read (and a declaration the change removed) still has them. Incoming edges (constraints and
 * contradictions written in docs) come from the graph nodes that exist for the unit.
 */
function unitEdges(graph: Graph, project: Project, seed: UnitSeed): { out: GraphEdge[]; nodes: string[] } {
  const own = seed.removedAnnotations ?? project.annotations().annotations.filter((a) => a.file === seed.file && (seed.wholeFile || annotationSymbol(a) === seed.symbol));
  const source = seed.symbol ? `${seed.file}#${seed.symbol}` : seed.file;
  const out = own.flatMap((a) =>
    a.edges.map((e, i) => ({ id: `${source}#${a.line}#${i}`, type: e.type, sign: e.sign, source: annotationSymbol(a) ? `${a.file}#${annotationSymbol(a)}` : a.file, target: resolveAnnotationTarget(project, e.target), props: e.props, heading: null, line: a.line }) as GraphEdge),
  );
  if (seed.removedAnnotations) return { out, nodes: [] };
  const nodes = seed.wholeFile ? [seed.file, ...own.map((a) => (annotationSymbol(a) ? `${a.file}#${annotationSymbol(a)}` : a.file))] : [source];
  return { out, nodes: [...new Set(nodes)].filter((n) => graph.node(n)) };
}

function testsOf(graph: Graph, id: string) {
  return graph.inEdges(id).filter((e) => e.type === 'verifies' && e.sign > 0 && isCode(graph, e.source)).map((e) => codeLoc(graph, e));
}

const sortCode = <T extends { file: string; line: number }>(xs: T[]): T[] => xs.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
const plainRef = (graph: Graph, id: string) => {
  const l = locOf(graph, id);
  return { id: l.id, title: l.title, file: l.file, line: l.line };
};

// @tg: implements:: [[openspec:tg-impact#Code to intent]]
function describeUnit(graph: Graph, project: Project, seed: UnitSeed): Unit {
  const { out, nodes } = unitEdges(graph, project, seed);
  const intents = uniqBy(
    out.filter((e) => (e.type === 'implements' || e.type === 'verifies') && e.sign > 0),
    (e) => `${e.type}|${e.target}`,
  ).map((e) => {
    const l = locOf(graph, e.target);
    const scenarioIds = graph.outEdges(e.target).filter((c) => c.type === 'contains' && (graph.node(c.target)?.labels ?? []).includes('Scenario')).map((c) => c.target);
    return {
      ...plainRef(graph, e.target),
      edge: e.type,
      kind: l.labels.find((x) => x !== 'Section') ?? l.labels[0] ?? 'Unknown',
      scenarios: scenarioIds.map((s) => ({ ...plainRef(graph, s), tests: sortCode(testsOf(graph, s)) })).sort(byId),
      tests: sortCode(testsOf(graph, e.target)),
      docs: uniqBy(
        graph.inEdges(e.target).filter((d) => isSection(graph, d.source) && d.type !== 'constrains' && d.type !== 'contains'),
        (d) => d.source,
      ).map((d) => plainRef(graph, d.source)).sort(byId),
    };
  }).sort((a, b) => byId(a, b) || (a.edge < b.edge ? -1 : 1));

  const constrainedIds = [...nodes, ...intents.map((i) => i.id)];
  const constraints = uniqBy(
    constrainedIds.flatMap((id) => graph.inEdges(id).filter((e) => e.type === 'constrains' && e.sign > 0).map((e) => ({ e, via: nodes.includes(id) ? 'code' : id }))),
    (x) => `${x.e.source}|${x.via}`,
  ).map(({ e, via }) => ({ ...plainRef(graph, e.source), via, props: { ...e.props } })).sort((a, b) => byId(a, b) || (a.via < b.via ? -1 : 1));

  const contraOut = out.filter((e) => e.type === 'contradicts').map((e) => ({ ...plainRef(graph, e.target), sign: e.sign, direction: 'out' as const, props: { ...e.props } }));
  const contraIn = nodes.flatMap((n) => graph.inEdges(n)).filter((e) => e.type === 'contradicts').map((e) => ({ ...plainRef(graph, e.source), sign: e.sign, direction: 'in' as const, props: { ...e.props } }));
  const contradictions = uniqBy([...contraOut, ...contraIn], (c) => `${c.direction}|${c.id}`).sort(byId);

  return {
    id: seed.symbol ? `${seed.file}#${seed.symbol}` : seed.file,
    file: seed.file,
    symbol: seed.symbol,
    status: seed.status,
    wholeFile: seed.wholeFile,
    intents,
    constraints,
    contradictions,
  };
}

// @tg: implements:: [[openspec:tg-impact#Intent to code]]
function describeIntent(graph: Graph, id: string): z.infer<typeof changedIntent> {
  const node = graph.node(id);
  const reqLike = (node?.labels ?? []).includes('Requirement') || id.includes(':');
  const scenarios = graph.outEdges(id).filter((c) => c.type === 'contains' && (graph.node(c.target)?.labels ?? []).includes('Scenario')).map((c) => c.target);
  const implementedBy = graph.inEdges(id).filter((e) => e.type === 'implements' && e.sign > 0 && isCode(graph, e.source)).map((e) => codeLoc(graph, e));
  const verifiedBy = [id, ...scenarios].flatMap((x) => testsOf(graph, x));
  return {
    ...plainRef(graph, id),
    kind: reqLike ? 'requirement' : 'section',
    removed: false,
    implementedBy: sortCode(uniqBy(implementedBy, (c) => `${c.file}|${c.symbol}|${c.line}`)),
    verifiedBy: sortCode(uniqBy(verifiedBy, (c) => `${c.file}|${c.line}|${c.test}`)),
  };
}

/**
 * Sections and requirements the change removed that code still points at. `before` is a project of its own, whose
 * changed docs are laid back to the base here, so the current annotations resolve against the old docs.
 */
// @tg: implements:: [[openspec:tg-impact#Intent to code]]
function removedIntents(project: Project, before: Project, base: string, changes: FileChange[]): z.infer<typeof changedIntent>[] {
  const docs = changes.filter((c) => c.status !== 'added' && c.oldPath.endsWith('.md'));
  for (const c of docs) before.overlay(c.oldPath, showFile(project.root, base, c.oldPath) ?? '');
  const files = new Set(docs.map((c) => c.oldPath));
  const now = new Set([...project.index().sections(), ...(project.specIndex()?.requirements() ?? [])].map((x) => x.id));
  const gone = [
    ...before.index().sections().filter((s) => files.has(s.filePath)),
    ...(before.specIndex()?.requirements() ?? []).filter((r) => files.has(r.file)),
  ].filter((x) => !now.has(x.id));
  if (!gone.length) return [];
  const graph = intentGraph(before);
  return gone.filter((x) => graph.node(x.id)).map((x) => ({ ...describeIntent(graph, x.id), removed: true })).filter((c) => c.implementedBy.length || c.verifiedBy.length);
}

/** Coverage edges removed by the change, read from the changed files only. */
// @tg: implements:: [[openspec:tg-impact#Lost coverage]]
function lostCoverage(graph: Graph, project: Project, base: string, changes: FileChange[]): z.infer<typeof lost>[] {
  const key = (type: string, target: string, file: string, symbol: string | null, test: unknown) => `${type}|${target}|${file}|${symbol ?? ''}|${typeof test === 'string' ? test : ''}`;
  const out: z.infer<typeof lost>[] = [];
  for (const c of changes) {
    // Docs are not code: an annotation quoted in markdown prose is an example, not an edge.
    if (c.status === 'added' || /\.(md|adoc)$/i.test(c.oldPath)) continue;
    const baseText = showFile(project.root, base, c.oldPath);
    if (baseText === null || (!baseText.includes('@tg:') && !baseText.includes('@lat:'))) continue;
    const before = scanAnnotations(c.oldPath, baseText).annotations;
    const now = c.status === 'deleted' ? [] : project.annotations().annotations.filter((a) => a.file === c.path);
    const nowKeys = new Set(now.flatMap((a) => a.edges.map((e) => key(e.type, resolveAnnotationTarget(project, e.target), c.path, annotationSymbol(a), e.props.test))));
    for (const a of before) {
      for (const e of a.edges) {
        if ((e.type !== 'implements' && e.type !== 'verifies') || e.sign < 0) continue;
        const target = resolveAnnotationTarget(project, e.target);
        if (nowKeys.has(key(e.type, target, c.path, annotationSymbol(a), e.props.test))) continue;
        const remaining = graph.inEdges(target).filter((x) => x.type === e.type && x.sign > 0 && isCode(graph, x.source));
        out.push({ file: c.oldPath, symbol: annotationSymbol(a), line: a.line, type: e.type, target, test: typeof e.props.test === 'string' ? e.props.test : null, nowUncovered: remaining.length === 0 });
      }
    }
  }
  return uniqBy(out, (l) => `${l.type}|${l.target}|${l.file}|${l.symbol}|${l.test}`).sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || (a.target < b.target ? -1 : 1)));
}

/** The project as staged: every file whose working text differs from the index reads as the index has it. */
// @tg: implements:: [[openspec:tg-impact#Changed symbols from a diff]]
function stagedProject(project: Project): Project {
  const staged = new Project(project.root, { schemaFolder: project.schemaFolder() });
  for (const f of unstagedFiles(project.root)) staged.overlay(f, showFile(project.root, '', f) ?? '');
  return staged;
}

// ---- entry point ----------------------------------------------------------------------------------------------------

export interface ImpactOptions {
  targets: string[];
  /** The folder target paths may also be relative to (default: the project root). */
  cwd?: string;
  since?: string;
  staged?: boolean;
  /** The diff `since` stands for, when the caller has it already. */
  diff?: Diff;
}

/**
 * Compute the impact of named targets or of a diff. Throws `ImpactInputError` for a bad target or ref. `workingGraph`
 * is the graph of `working`, when the caller has it; `--staged` reads the index and builds its own.
 */
// @tg: implements:: [[openspec:tg-impact#Impact without git]] {reviewed: "fp:f3a9cf6d7018"}
// @tg: implements:: [[openspec:tg-impact#Test selection]] {reviewed: "fp:f3a9cf6d7018"}
export function computeImpact(working: Project, opts: ImpactOptions, workingGraph?: Graph): Impact {
  const seeds: UnitSeed[] = [];
  const intentIds = new Set<string>();
  let base: string | null = null;
  let changes: FileChange[] = [];
  const mode: Impact['mode'] = opts.since !== undefined ? 'since' : opts.staged ? 'staged' : 'targets';

  if (mode !== 'targets' && !isWorkTree(working.root)) throw new ImpactInputError(`--${mode} needs git: ${working.root} is not inside a git work tree`);
  const project = mode === 'staged' ? stagedProject(working) : working;
  const graph = (mode === 'staged' ? undefined : workingGraph) ?? intentGraph(project);

  if (mode !== 'targets') {
    try {
      if (mode === 'since') {
        ({ base, changes } = opts.diff ?? diffSince(project.root, opts.since!));
      } else {
        base = 'HEAD';
        changes = diffChanges(project.root, { staged: true });
      }
    } catch (e) {
      throw new ImpactInputError((e as Error).message);
    }
    const docs = new Set(project.index().sections().map((s) => s.filePath));
    const specFiles = new Set((project.specIndex()?.requirements() ?? []).map((r) => r.file));
    for (const c of changes) {
      if (docs.has(c.path) || specFiles.has(c.path)) {
        for (const id of changedIntentIds(project, c)) intentIds.add(id);
        continue;
      }
      if (c.path.endsWith('.md') || c.path.toLowerCase().endsWith('.adoc')) continue;
      if (c.status !== 'deleted') seeds.push(...unitsOfRanges(project, c.path, c.newRanges, c.status === 'added' ? 'added' : 'changed'));
      if (c.status !== 'added' && base) {
        const baseText = showFile(project.root, base, c.oldPath);
        if (baseText !== null) seeds.push(...removedUnits(c, baseText, project));
      }
    }
  }

  for (const t of opts.targets) {
    const target = parseTarget(project, t, opts.cwd);
    const { file, fragment: symbol, folder } = target;
    if (file === null || (symbol !== null && file.endsWith('.md'))) {
      const id = intentOfTarget(project, graph, target);
      if (id === null) throw new ImpactInputError(file === null ? `"${t}" not found: give a file, path#symbol, lat.md section or spec requirement` : `section "${symbol}" not found in "${file}"`);
      intentIds.add(id);
      continue;
    }
    const named = (f: string) => (folder ? inFolder(file, f) : f === file);
    const docSections = project.index().sections().filter((s) => named(s.filePath));
    const reqs = (project.specIndex()?.requirements() ?? []).filter((r) => named(r.file));
    if (!symbol && (docSections.length || reqs.length)) {
      for (const s of docSections) intentIds.add(s.id);
      for (const r of reqs) intentIds.add(r.id);
      if (!folder) continue;
    }
    if (folder) {
      // The annotated files of a folder; the others have no typed intent to list.
      for (const f of new Set(project.annotations().annotations.map((a) => a.file).filter(named))) seeds.push({ file: f, symbol: null, status: 'changed', wholeFile: true });
      continue;
    }
    if (symbol) {
      const r = lookupSymbol(file, project.text(file), symbol);
      if (r.status === 'absent') throw new ImpactInputError(`symbol "${symbol}" not found in "${file}"`);
      seeds.push({ file, symbol, status: 'changed', wholeFile: false });
    } else {
      seeds.push({ file, symbol: null, status: 'changed', wholeFile: true });
    }
  }

  const units = uniqBy(seeds, (s) => `${s.file}#${s.symbol ?? ''}|${s.status}|${s.wholeFile}`).map((s) => describeUnit(graph, project, s)).sort((a, b) => byId(a, b) || (a.status < b.status ? -1 : 1));
  const removed = base && changes.length ? removedIntents(project, mode === 'staged' ? stagedProject(working) : new Project(working.root, { schemaFolder: working.schemaFolder() }), base, changes) : [];
  const changedIntents = [...[...intentIds].filter((id) => graph.node(id)).map((id) => describeIntent(graph, id)), ...removed].sort(byId);
  const lostEdges = base && mode !== 'targets' ? lostCoverage(graph, project, base, changes) : [];
  const tests = [...new Set([
    ...units.flatMap((u) => u.intents.flatMap((i) => [...i.tests, ...i.scenarios.flatMap((s) => s.tests)])),
    ...changedIntents.flatMap((c) => c.verifiedBy),
  ].map((t) => t.file))].sort();
  return { version: 1, base, mode, units, changedIntent: changedIntents, lost: lostEdges, tests };
}
