import { FINGERPRINT, formatProps, scanFile, sha256Hex, symbolFingerprint, type Annotation, type AnnotationEdge, type Graph } from '@typedgraph/core';
import { z } from 'zod';
import { blameFile, diffSince, GitError, isWorkTree, shallowCommits, WORKING_TREE, type Diff, type FileChange, type LineOrigin, type LineRange } from './git.mjs';
import { annotationSymbol, intentGraph, isSection, resolveAnnotationTarget } from './intent.mjs';
import type { Project } from './project.mjs';

// ---- output schema ------------------------------------------------------------------------------------------------

export const DRIFT_CODES = ['stale-intent', 'stale-doc', 'reviewed-invalid', 'contradiction-expired', 'until-unreadable', 'implements-superseded'] as const;
export type DriftCode = (typeof DRIFT_CODES)[number];

/** Short descriptions for SARIF rules. */
export const DRIFT_RULES: Record<DriftCode, string> = {
  'stale-intent': 'Code changed after the requirement or decision it implements; re-read both, then replace the @tg line with the one printed',
  'stale-doc': 'A code symbol changed after the docs section that describes it; update the section',
  'reviewed-invalid': 'A reviewed marker is not of the form fp: and 12 hex digits; use the one printed',
  'contradiction-expired': 'A known contradiction is past its until deadline',
  'until-unreadable': 'An until deadline is not a date, month or quarter',
  'implements-superseded': 'Code implements a decision another decision supersedes',
};

const finding = z.object({
  code: z.enum(DRIFT_CODES),
  severity: z.enum(['error', 'warning']),
  message: z.string(),
  /** Where to act: the annotation line for code edges, the edge line for doc edges. */
  file: z.string().nullable(),
  line: z.number().nullable(),
  source: z.string(),
  target: z.string(),
  /** The newest commit on the source and target side, or `working tree`; null for checks without history. */
  sourceCommit: z.string().nullable(),
  targetCommit: z.string().nullable(),
  /** The declaration's current fingerprint and the annotation that records a review of it (`stale-intent`). */
  fingerprint: z.string().nullable(),
  suggestion: z.string().nullable(),
  ticket: z.string().nullable(),
  until: z.string().nullable(),
  supersededBy: z.array(z.string()),
});

/** The `--json` output of `tg drift`, version 1; the MCP tool publishes it as `outputSchema`. */
export const driftShape = {
  version: z.literal(1),
  asOf: z.string(),
  base: z.string().nullable(),
  /** `full`, `shallow` (history checks skip edges at the cut) or `none` (no git work tree: no history checks). */
  history: z.enum(['full', 'shallow', 'none']),
  /** Edges a shallow history could not judge. */
  skipped: z.number(),
  checked: z.object({ implements: z.number(), docLinks: z.number(), contradictions: z.number() }),
  counts: z.object({ error: z.number(), warning: z.number() }),
  findings: z.array(finding),
};
export const driftSchema = z.object(driftShape);
export type Drift = z.infer<typeof driftSchema>;
export type DriftFinding = z.infer<typeof finding>;

export class DriftInputError extends Error {}

// ---- deadlines --------------------------------------------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The last day an `until` covers, as `YYYY-MM-DD`: a date, the end of a month or of a quarter; null when unreadable. */
// @tg: implements:: [[openspec:tg-drift#Expired contradictions]]
export function untilEnd(until: string): string | null {
  const s = until.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return mo >= 1 && mo <= 12 && d >= 1 && d <= lastDay(y, mo) ? s : null;
  }
  m = /^(\d{4})-(\d{2})$/.exec(s);
  if (m) {
    const [y, mo] = [Number(m[1]), Number(m[2])];
    return mo >= 1 && mo <= 12 ? `${y}-${pad(mo)}-${pad(lastDay(y, mo))}` : null;
  }
  m = /^(\d{4})-Q([1-4])$/i.exec(s);
  if (m) {
    const [y, q] = [Number(m[1]), Number(m[2])];
    return `${y}-${pad(q * 3)}-${pad(lastDay(y, q * 3))}`;
  }
  return null;
}

/** Today in UTC, the default `--as-of`. */
export const todayUtc = (): string => new Date().toISOString().slice(0, 10);

// ---- ranges -------------------------------------------------------------------------------------------------------

interface Side {
  id: string;
  file: string;
  /** The lines the side's age is read from, 1-based, annotation comments left out. */
  lines: number[];
}

const span = ([a, b]: LineRange): number[] => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);

/** Reads files and symbol scans once per run. */
class Sources {
  private scans = new Map<string, ReturnType<typeof scanFile>>();
  private annotationLines = new Map<string, Set<number>>();
  private lineCache = new Map<string, string[]>();
  private declarations = new Map<string, Side>();
  private fingerprints = new Map<string, string>();
  constructor(private project: Project, annotations: Annotation[]) {
    for (const a of annotations) {
      const set = this.annotationLines.get(a.file) ?? new Set<number>();
      set.add(a.line);
      this.annotationLines.set(a.file, set);
    }
  }
  text(path: string): string | null {
    return this.project.text(path);
  }
  /** The lines of a file, split once: many edges end in the same few spec files. */
  lines(path: string): string[] {
    let l = this.lineCache.get(path);
    if (!l) this.lineCache.set(path, (l = (this.text(path) ?? '').split('\n')));
    return l;
  }
  /** Lines of a range without annotation comments, so recording a review does not change what it reviewed. */
  codeLines(path: string, range: LineRange): number[] {
    const skip = this.annotationLines.get(path) ?? new Set<number>();
    return span(range).filter((l) => !skip.has(l));
  }
  /** A declaration's range: the symbol an annotation is attached to, or the whole file for a file-level one. */
  declaration(a: Annotation): Side {
    const symbol = annotationSymbol(a);
    const id = symbol ? `${a.file}#${symbol}` : a.file;
    let side = this.declarations.get(id);
    if (!side) this.declarations.set(id, (side = this.declare(a, id, symbol)));
    return side;
  }
  private declare(a: Annotation, id: string, symbol: string | null): Side {
    const whole: LineRange = [1, this.lines(a.file).length];
    if (!symbol) return { id, file: a.file, lines: this.codeLines(a.file, whole) };
    if (!this.scans.has(a.file)) this.scans.set(a.file, scanFile(a.file, this.text(a.file)));
    const s = this.scans.get(a.file)?.symbols.find((x) => (x.parent ? `${x.parent}#${x.name}` : x.name) === symbol);
    return { id, file: a.file, lines: this.codeLines(a.file, s ? [s.startLine, s.endLine] : whole) };
  }
  /** The fingerprint of a declaration this class returned. */
  fingerprint(side: Side): string {
    let fp = this.fingerprints.get(side.id);
    if (fp === undefined) {
      const all = this.lines(side.file);
      this.fingerprints.set(side.id, (fp = symbolFingerprint(side.lines.map((l) => all[l - 1] ?? ''))));
    }
    return fp;
  }
}

/** The lines of every requirement's block, by id: up to the line before the next requirement of its file. */
function requirementSpans(project: Project, sources: Sources): Map<string, { file: string; range: LineRange }> {
  const byFile = new Map<string, { id: string; line: number }[]>();
  for (const r of project.specIndex()?.requirements() ?? []) {
    const list = byFile.get(r.file);
    if (list) list.push(r);
    else byFile.set(r.file, [r]);
  }
  const out = new Map<string, { file: string; range: LineRange }>();
  for (const [file, reqs] of byFile) {
    reqs.sort((a, b) => a.line - b.line);
    for (const [i, r] of reqs.entries()) {
      const next = reqs.slice(i + 1).find((q) => q.line > r.line);
      if (!out.has(r.id)) out.set(r.id, { file, range: [r.line, next ? next.line - 1 : sources.lines(file).length] });
    }
  }
  return out;
}

/** The lines of an intent: a section's span, an element's, or a requirement up to the next one in its file. */
function intentSide(sources: Sources, spans: ReturnType<typeof requirementSpans>, graph: Graph, id: string): Side | null {
  // Blank lines carry no intent: appending a section after this one adds a blank line inside its range.
  const written = (file: string, lines: number[]): number[] => {
    const text = sources.lines(file);
    return lines.filter((l) => (text[l - 1] ?? '').trim() !== '');
  };
  // Requirement nodes carry their heading line only; their block runs to the next requirement of the file.
  const r = spans.get(id);
  if (r) return { id, file: r.file, lines: written(r.file, span(r.range)) };
  const p = (graph.node(id)?.props ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' ? v : null);
  const start = num(p.startLine) ?? num(p.line);
  const end = num(p.endLine) ?? start;
  return typeof p.file === 'string' && start !== null && end !== null ? { id, file: p.file, lines: written(p.file, span([start, end])) } : null;
}

/** The newest origin over some lines; a working-tree line is newest of all. */
function newest(blame: LineOrigin[] | null | undefined, lines: number[]): LineOrigin | null {
  if (!blame) return null;
  let best: LineOrigin | null = null;
  for (const l of lines) {
    const o = blame[l - 1];
    if (o && (!best || o.time > best.time)) best = o;
  }
  return best;
}

// ---- the run ------------------------------------------------------------------------------------------------------

interface HistoryPair {
  code: 'stale-intent' | 'stale-doc';
  source: Side;
  target: Side;
  file: string;
  line: number;
  fingerprint: string | null;
  suggestion: string | null;
}

const BLAME_CONCURRENCY = 8;

async function blameAll(root: string, files: string[], shallow: ReadonlySet<string>): Promise<Map<string, LineOrigin[] | null>> {
  const out = new Map<string, LineOrigin[] | null>();
  const queue = [...files];
  const worker = async () => {
    for (let f = queue.shift(); f !== undefined; f = queue.shift()) out.set(f, await blameFile(root, f, shallow));
  };
  await Promise.all(Array.from({ length: Math.min(BLAME_CONCURRENCY, files.length) }, worker));
  return out;
}

const severity = (code: DriftCode): 'error' | 'warning' => (code === 'contradiction-expired' ? 'error' : 'warning');
const short = (c: string) => (c === WORKING_TREE ? c : c.slice(0, 7));

function blank(code: DriftCode, rest: Partial<DriftFinding> & Pick<DriftFinding, 'message' | 'source' | 'target'>): DriftFinding {
  return { code, severity: severity(code), file: null, line: null, sourceCommit: null, targetCommit: null, fingerprint: null, suggestion: null, ticket: null, until: null, supersededBy: [], ...rest };
}

/** Built from parts so the annotation scanner never reads this file's own source as an annotation. */
const TG = '@' + 'tg:';

/** The annotation text that records a review: the same edge with `reviewed` set to the current fingerprint. */
function reviewedAnnotation(e: AnnotationEdge, fp: string): string {
  const props = formatProps({ ...e.props, reviewed: fp });
  return `${TG} ${e.sign < 0 ? '-' : ''}${e.type}:: [[${e.target}]] ${props}`;
}

/**
 * Typed relations that may no longer hold: code newer than its intent, symbols newer than their docs, contradictions
 * past their deadline, code on a superseded decision. Reads git history, never writes.
 */
// @tg: implements:: [[openspec:tg-drift#Drift command]] {reviewed: "fp:6d0b53e7888b"}
// @tg: implements:: [[openspec:tg-drift#Stale intent]] {reviewed: "fp:6d0b53e7888b"}
// @tg: implements:: [[openspec:tg-drift#Stale docs]] {reviewed: "fp:6d0b53e7888b"}
// @tg: implements:: [[openspec:tg-drift#Reviewed marker]] {reviewed: "fp:6d0b53e7888b"}
// @tg: implements:: [[openspec:tg-drift#Implements a superseded decision]] {reviewed: "fp:6d0b53e7888b"}
// @tg: implements:: [[openspec:tg-drift#Shallow history]] {reviewed: "fp:6d0b53e7888b"}
export async function computeDrift(project: Project, opts: { since?: string; asOf?: string; diff?: Diff } = {}, graph: Graph = intentGraph(project)): Promise<Drift> {
  const asOf = opts.asOf ?? todayUtc();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || untilEnd(asOf) === null) throw new DriftInputError(`--as-of needs a date as YYYY-MM-DD, not "${asOf}"`);
  const root = project.root;
  const git = isWorkTree(root);
  const shallow = git ? shallowCommits(root) : new Set<string>();
  const history: Drift['history'] = !git ? 'none' : shallow.size ? 'shallow' : 'full';

  let base: string | null = null;
  let changes: FileChange[] | null = null;
  if (opts.since !== undefined) {
    if (!git) throw new DriftInputError('--since needs a git work tree');
    try {
      ({ base, changes } = opts.diff ?? diffSince(root, opts.since));
    } catch (e) {
      if (e instanceof GitError) throw new DriftInputError(e.message);
      throw e;
    }
  }
  /** Whether a side changed since the base; always true without `--since`. */
  const touched = (side: { file: string; lines: number[] }): boolean => {
    if (!changes) return true;
    const c = changes.find((x) => x.path === side.file);
    if (!c) return false;
    if (c.status === 'added') return true;
    return c.newRanges.some(([a, b]) => side.lines.some((l) => l >= a && l <= b));
  };

  const annotations = project.annotations().annotations.filter((a) => a.kind === 'tg');
  const sources = new Sources(project, project.annotations().annotations);
  const spans = requirementSpans(project, sources);
  const sides = new Map<string, Side | null>();
  const intent = (id: string): Side | null => {
    let side = sides.get(id);
    if (side === undefined) sides.set(id, (side = intentSide(sources, spans, graph, id)));
    return side;
  };
  const findings: DriftFinding[] = [];
  const pairs: HistoryPair[] = [];
  const checked = { implements: 0, docLinks: 0, contradictions: 0 };

  // Decisions another decision supersedes, with who supersedes them.
  const supersededBy = new Map<string, string[]>();
  for (const e of graph.edges()) if (e.type === 'supersedes' && e.sign > 0) supersededBy.set(e.target, [...(supersededBy.get(e.target) ?? []), e.source]);

  // 1. implements edges: reviewed markers, superseded decisions and the pairs history must judge.
  const seen = new Set<string>();
  for (const a of annotations) {
    for (const e of a.edges) {
      if (e.type !== 'implements' || e.sign <= 0) continue;
      const decl = sources.declaration(a);
      const targetId = resolveAnnotationTarget(project, e.target);
      const key = `${decl.id}|${targetId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const target = intent(targetId);
      if (!target) continue;
      checked.implements++;
      const inScope = touched(decl) || touched(target);
      const at = { file: a.file, line: a.line, source: decl.id, target: targetId };

      const by = supersededBy.get(targetId);
      if (by && inScope) {
        const names = by.map((id) => String((graph.node(id)?.props as Record<string, unknown> | undefined)?.title ?? id));
        findings.push(blank('implements-superseded', { ...at, supersededBy: [...by].sort(), message: `${decl.id} implements ${targetId}, which ${names.join(' and ')} supersede${by.length === 1 ? 's' : ''}` }));
      }

      const reviewed = e.props.reviewed;
      if (!inScope) continue;
      const fp = sources.fingerprint(decl);
      if (reviewed !== undefined) {
        if (typeof reviewed === 'string' && FINGERPRINT.test(reviewed)) {
          if (reviewed === fp) continue; // re-read against its intent and unchanged since: no history needed
        } else {
          findings.push(blank('reviewed-invalid', { ...at, fingerprint: fp, suggestion: reviewedAnnotation(e, fp), message: `reviewed: ${JSON.stringify(reviewed)} is not a fingerprint (fp: and 12 hex digits); the current one is ${fp}` }));
        }
      }
      pairs.push({ code: 'stale-intent', source: decl, target, file: a.file, line: a.line, fingerprint: fp, suggestion: reviewedAnnotation(e, fp) });
    }
  }

  // 2. lat.md sections that link a code symbol.
  const docSeen = new Set<string>();
  for (const e of graph.edges()) {
    if (!isSection(graph, e.source) || !(graph.node(e.target)?.labels ?? []).includes('CodeSymbol')) continue;
    if (docSeen.has(`${e.source}|${e.target}`)) continue;
    docSeen.add(`${e.source}|${e.target}`);
    const section = intent(e.source);
    const p = (graph.node(e.target)?.props ?? {}) as Record<string, unknown>;
    if (!section || typeof p.path !== 'string' || typeof p.startLine !== 'number' || typeof p.endLine !== 'number') continue;
    checked.docLinks++;
    const symbol: Side = { id: e.target, file: p.path, lines: sources.codeLines(p.path, [p.startLine, p.endLine]) };
    if (touched(section) || touched(symbol)) pairs.push({ code: 'stale-doc', source: symbol, target: section, file: section.file, line: e.line, fingerprint: null, suggestion: null });
  }

  // 3. History: one blame per file, then compare the newest line of each side.
  let skipped = 0;
  if (history !== 'none' && pairs.length) {
    const files = [...new Set(pairs.flatMap((p) => [p.source.file, p.target.file]))].sort();
    const blames = await blameAll(root, files, shallow);
    for (const p of pairs) {
      const s = newest(blames.get(p.source.file), p.source.lines);
      const t = newest(blames.get(p.target.file), p.target.lines);
      if (!s || !t) continue;
      if (s.boundary || t.boundary) {
        skipped++;
        continue;
      }
      if (s.time <= t.time) continue;
      // An implements line written with or after the code's last change was written by someone who had just read the
      // intent: new code and its link arrive together, and that is not drift.
      if (p.code === 'stale-intent') {
        const link = blames.get(p.file)?.[p.line - 1];
        if (link && !link.boundary && link.time >= s.time) continue;
      }
      const message =
        p.code === 'stale-intent'
          ? `${p.source.id} changed in ${short(s.commit)} after ${p.target.id} (${short(t.commit)}); re-read the intent, then record the review`
          : `${p.source.id} changed in ${short(s.commit)} after ${p.target.id} described it (${short(t.commit)})`;
      findings.push(
        blank(p.code, {
          file: p.file,
          line: p.line,
          source: p.code === 'stale-doc' ? p.target.id : p.source.id,
          target: p.code === 'stale-doc' ? p.source.id : p.target.id,
          sourceCommit: s.commit,
          targetCommit: t.commit,
          fingerprint: p.fingerprint,
          suggestion: p.suggestion,
          message,
        }),
      );
    }
  }

  // 4. Contradictions with a deadline, from docs and from code. Expired debt is an error, so `--since` keeps it.
  const contradictions: { file: string; line: number; source: string; target: string; props: Record<string, unknown> }[] = [];
  for (const e of graph.edges()) {
    if (e.type !== 'contradicts' || (graph.node(e.source)?.labels ?? []).some((l) => l === 'CodeFile' || l === 'CodeSymbol')) continue;
    const p = (graph.node(e.source)?.props ?? {}) as Record<string, unknown>;
    contradictions.push({ file: typeof p.file === 'string' ? p.file : e.source.split('#')[0]!, line: e.line, source: e.source, target: e.target, props: e.props });
  }
  for (const a of annotations)
    for (const e of a.edges)
      if (e.type === 'contradicts') contradictions.push({ file: a.file, line: a.line, source: sources.declaration(a).id, target: resolveAnnotationTarget(project, e.target), props: e.props });
  for (const c of contradictions) {
    if (c.props.until === undefined) continue;
    checked.contradictions++;
    const until = String(c.props.until);
    const ticket = c.props.ticket === undefined ? null : String(c.props.ticket);
    const end = untilEnd(until);
    const at = { file: c.file, line: c.line, source: c.source, target: c.target, until, ticket };
    if (end === null) {
      if (touched({ file: c.file, lines: [c.line] })) findings.push(blank('until-unreadable', { ...at, message: `until: ${JSON.stringify(until)} is not a date (YYYY-MM-DD), month (YYYY-MM) or quarter (YYYY-Qn)` }));
    } else if (end < asOf) {
      findings.push(blank('contradiction-expired', { ...at, message: `the contradiction with ${c.target}${ticket ? ` (${ticket})` : ''} was due to be gone by ${until}, which ended ${end}` }));
    }
  }

  findings.sort((x, y) => (x.severity === y.severity ? 0 : x.severity === 'error' ? -1 : 1) || (x.file ?? '').localeCompare(y.file ?? '') || (x.line ?? 0) - (y.line ?? 0) || x.code.localeCompare(y.code) || x.target.localeCompare(y.target));
  const counts = { error: findings.filter((f) => f.severity === 'error').length, warning: findings.filter((f) => f.severity === 'warning').length };
  return { version: 1, asOf, base, history, skipped, checked, counts, findings };
}

/** A stable identity for a finding across runs and line moves: its code, source and target. */
export const findingFingerprint = (f: DriftFinding): string => sha256Hex(`${f.code}|${f.source}|${f.target}`).slice(0, 32);
