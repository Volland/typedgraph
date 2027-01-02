import { specEntries, traceRequirements, type Graph, type RequirementTrace } from '@typedgraph/core';
import { z } from 'zod';
import { computeDrift, DRIFT_CODES, type Drift } from './drift.mjs';
import { diffSince, GitError, isWorkTree, resolveRef, showFile, type Diff, type FileChange } from './git.mjs';
import { computeImpact, type Impact } from './impact.mjs';
import { intentGraph, locOf } from './intent.mjs';
import { Project } from './project.mjs';
import { docGraph, edgeDifference, type DocEdge } from './write.mjs';

// ---- output schema ------------------------------------------------------------------------------------------------

export const REVIEW_CODES = [...DRIFT_CODES, 'decided-by-unapproved', 'decided-by-no-handle', 'coverage-lost'] as const;
export type ReviewCode = (typeof REVIEW_CODES)[number];

const finding = z.object({
  code: z.enum(REVIEW_CODES),
  severity: z.enum(['error', 'warning']),
  message: z.string(),
  file: z.string().nullable(),
  line: z.number().nullable(),
  source: z.string(),
  target: z.string(),
});
const place = { file: z.string().nullable(), line: z.number().nullable() };
const edge = z.object({ type: z.string(), sign: z.number(), source: z.string(), target: z.string(), props: z.record(z.string(), z.unknown()), file: z.string(), line: z.number() });

/** The `--json` output of `tg review`, version 1; the MCP tool publishes it as `outputSchema`. */
export const reviewShape = {
  version: z.literal(1),
  base: z.string(),
  head: z.string().nullable(),
  asOf: z.string(),
  /** The logins given with `--approvers`, lower-cased; null when none were given. */
  approvers: z.array(z.string()).nullable(),
  /** Whether the report has an error, the thing that fails the check. */
  blocking: z.boolean(),
  counts: z.object({ error: z.number(), warning: z.number() }),
  findings: z.array(finding),
  /** Requirements, decisions and other sections the diff touches: through code that points at them, or in their own text. */
  touched: z.array(z.object({ id: z.string(), title: z.string(), kind: z.string(), via: z.enum(['code', 'doc']), ...place, tests: z.array(z.string()) })),
  constraints: z.array(z.object({ id: z.string(), title: z.string(), ...place, binds: z.array(z.string()) })),
  lost: z.array(z.object({ file: z.string(), symbol: z.string().nullable(), line: z.number(), type: z.enum(['implements', 'verifies']), target: z.string(), nowUncovered: z.boolean() })),
  tests: z.array(z.string()),
  docEdges: z.object({ added: z.array(edge), removed: z.array(edge) }),
  /** Sections the diff gives a `proposed_by` and that no `decided_by` decides. */
  proposed: z.array(z.object({ id: z.string(), title: z.string(), ...place, proposedBy: z.array(z.string()) })),
  traceGaps: z.array(z.object({ id: z.string(), name: z.string(), ...place, gaps: z.array(z.string()), scenarios: z.array(z.string()) })),
  /** Requirements with a gap in the whole project, the ones listed above included. */
  projectGaps: z.number(),
  /** Drift edges a shallow clone could not judge. */
  skipped: z.number(),
};
export const reviewSchema = z.object(reviewShape);
export type Review = z.infer<typeof reviewSchema>;
export type ReviewFinding = z.infer<typeof finding>;

export class ReviewInputError extends Error {}

export interface ReviewOptions {
  since: string;
  approvers?: string[];
  asOf?: string;
  head?: string;
}

// ---- doc edges ------------------------------------------------------------------------------------------------------

/** Typed edges the diff adds to and removes from docs and spec files: the base and the working text, each parsed. */
// @tg: implements:: [[openspec:tg-review#Doc edges in the diff]]
function docEdges(project: Project, base: string, changes: FileChange[], current: Graph): { added: DocEdge[]; removed: DocEdge[] } {
  const docs = changes.filter((c) => c.path.endsWith('.md') || c.oldPath.endsWith('.md'));
  if (!docs.length) return { added: [], removed: [] };
  const before = new Project(project.root);
  for (const c of docs) {
    // The base project reads every changed file as it was: empty when the diff adds it.
    before.overlay(c.oldPath, c.status === 'added' ? '' : (showFile(project.root, base, c.oldPath) ?? ''));
    if (c.path !== c.oldPath) before.overlay(c.path, '');
  }
  const paths = new Set(docs.flatMap((c) => [c.path, c.oldPath]));
  const r = edgeDifference(docGraph(before), current, paths);
  const order = (a: DocEdge, b: DocEdge) => a.file.localeCompare(b.file) || a.line - b.line || a.type.localeCompare(b.type) || a.target.localeCompare(b.target);
  return { added: r.added.sort(order), removed: r.removed.sort(order) };
}

// ---- people ---------------------------------------------------------------------------------------------------------

const HANDLE = /(?:^|[^\w@/.])@([a-z\d](?:[a-z\d-]{0,38}))(?![\w-])/i;

/** A person's handle: the first `@login` in their section's leading paragraph, lower-cased; null when there is none. */
export function handleOf(firstParagraph: string): string | null {
  const m = HANDLE.exec(firstParagraph.replace(/\[\[[^\]]*\]\]/g, ' ').replace(/`[^`]*`/g, ' '));
  return m ? m[1]!.toLowerCase() : null;
}

/** A `decided_by` the diff adds must name a person who approved the pull request. */
// @tg: implements:: [[openspec:tg-review#Decisions need an approver]]
function approvals(project: Project, graph: Graph, added: DocEdge[], approvers: string[] | null): { findings: ReviewFinding[]; proposed: Review['proposed'] } {
  const findings: ReviewFinding[] = [];
  for (const e of added) {
    if (e.type !== 'decided_by' || e.sign < 0) continue;
    const who = locOf(graph, e.target).title;
    const handle = handleOf(project.index().section(e.target)?.firstParagraph ?? '');
    const at = { file: e.file, line: e.line, source: e.source, target: e.target };
    if (handle === null) {
      findings.push({ code: 'decided-by-no-handle', severity: 'warning', message: `${who} decides ${e.source}, but their section names no @login in its first sentence, so no approval can be checked`, ...at });
    } else if (!approvers || !approvers.includes(handle)) {
      const message = approvers
        ? `${e.source} is decided by ${who} (@${handle}), who has not approved this change${approvers.length ? ` (approved by ${approvers.map((a) => `@${a}`).join(', ')})` : ''}`
        : `${e.source} is decided by ${who} (@${handle}); pass --approvers to check that they approved this change`;
      findings.push({ code: 'decided-by-unapproved', severity: approvers ? 'error' : 'warning', message, ...at });
    }
  }
  const decided = new Set([...graph.edges()].filter((e) => e.type === 'decided_by' && e.sign > 0).map((e) => e.source));
  const by = new Map<string, string[]>();
  for (const e of added) if (e.type === 'proposed_by' && e.sign > 0 && !decided.has(e.source)) by.set(e.source, [...(by.get(e.source) ?? []), e.target]);
  const proposed = [...by].sort(([a], [b]) => a.localeCompare(b)).map(([id, agents]) => {
    const l = locOf(graph, id);
    return { id, title: l.title, file: l.file, line: l.line, proposedBy: [...new Set(agents)].sort() };
  });
  return { findings, proposed };
}

// ---- trace ----------------------------------------------------------------------------------------------------------

const gapsOf = (r: RequirementTrace): string[] => (r.requirement.status === 'retired' ? [] : [...(r.implemented ? [] : ['unimplemented']), ...(r.verified ? [] : ['unverified'])]);

/** Gaps of the requirements the diff adds, changes or leaves uncovered, and the project-wide count. */
function traceGaps(project: Project, ids: Set<string>): { gaps: Review['traceGaps']; total: number } {
  const specs = project.specIndex();
  if (!specs) return { gaps: [], total: 0 };
  const docs = [...project.index().files].flatMap(([file, p]) => {
    const entries = specEntries(p.frontmatter).map((e) => e.entry);
    return entries.length ? [{ file, openspec: entries }] : [];
  });
  const all = traceRequirements(specs, project.annotations().annotations, docs);
  const total = all.filter((r) => gapsOf(r).length).length;
  const gaps = all
    .filter((r) => ids.has(r.requirement.id))
    .map((r) => ({ r, unverified: r.scenarios.filter((s) => !s.verifiedBy.length).map((s) => s.scenario.name) }))
    .filter(({ r, unverified }) => r.requirement.status !== 'retired' && (gapsOf(r).length || unverified.length))
    .map(({ r, unverified }) => ({ id: r.requirement.id, name: r.requirement.name, file: r.requirement.file, line: r.requirement.line, gaps: gapsOf(r), scenarios: unverified }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return { gaps, total };
}

// ---- entry point ----------------------------------------------------------------------------------------------------

const KIND_ORDER = ['Requirement', 'Decision', 'Constraint'];
const kindRank = (k: string): number => (KIND_ORDER.includes(k) ? KIND_ORDER.indexOf(k) : KIND_ORDER.length);
const kindOf = (labels: string[]): string => KIND_ORDER.find((k) => labels.includes(k)) ?? labels.find((l) => l !== 'Section') ?? 'Section';

/**
 * The pull request summary for the diff from the merge base of `since` and HEAD to the working tree: impact, drift and
 * trace on one graph, the doc edges the diff adds and removes, and the approval check on decisions. Reads only.
 */
// @tg: implements:: [[openspec:tg-review#Review parts]] {reviewed: "fp:aa97352ad555"}
export async function computeReview(project: Project, opts: ReviewOptions): Promise<Review> {
  const root = project.root;
  if (!isWorkTree(root)) throw new ReviewInputError(`tg review needs git: ${root} is not inside a git work tree`);
  let diff: Diff;
  try {
    diff = diffSince(root, opts.since);
  } catch (e) {
    if (e instanceof GitError) throw new ReviewInputError(e.message);
    throw e;
  }
  const { base, changes } = diff;
  const approvers = opts.approvers ? [...new Set(opts.approvers.map((a) => a.trim().replace(/^@/, '').toLowerCase()).filter(Boolean))].sort() : null;
  let head: string | null = opts.head ?? null;
  if (head === null) {
    try {
      head = resolveRef(root, 'HEAD');
    } catch {
      head = null;
    }
  }

  const graph = intentGraph(project);
  const impact: Impact = computeImpact(project, { targets: [], since: opts.since, diff }, graph);
  const drift: Drift = await computeDrift(project, { since: opts.since, asOf: opts.asOf, diff }, graph);
  const edges = docEdges(project, base, changes, docGraph(project));
  const people = approvals(project, graph, edges.added, approvers);

  const findings: ReviewFinding[] = [
    ...drift.findings.map((f) => ({ code: f.code, severity: f.severity, message: f.message, file: f.file, line: f.line, source: f.source, target: f.target })),
    ...people.findings,
    // Only a requirement left without code blocks; a decision or section left without it is worth a look.
    ...impact.lost
      .filter((l) => l.type === 'implements' && l.nowUncovered)
      .map((l) => {
        const t = locOf(graph, l.target);
        const requirement = t.labels.includes('Requirement');
        return { code: 'coverage-lost' as const, severity: requirement ? ('error' as const) : ('warning' as const), message: `${t.title} is no longer implemented by any code: the diff removed the implements edge of ${l.symbol ?? l.file}`, file: l.file, line: l.line, source: l.symbol ? `${l.file}#${l.symbol}` : l.file, target: l.target };
      }),
  ];
  findings.sort((x, y) => (x.severity === y.severity ? 0 : x.severity === 'error' ? -1 : 1) || (x.file ?? '').localeCompare(y.file ?? '') || (x.line ?? 0) - (y.line ?? 0) || x.code.localeCompare(y.code) || x.target.localeCompare(y.target));
  const counts = { error: findings.filter((f) => f.severity === 'error').length, warning: findings.filter((f) => f.severity === 'warning').length };

  const touched = new Map<string, Review['touched'][number]>();
  for (const u of impact.units)
    for (const i of u.intents) {
      const t = touched.get(i.id);
      const tests = [...i.tests, ...i.scenarios.flatMap((s) => s.tests)].map((x) => x.file);
      if (t) t.tests = [...new Set([...t.tests, ...tests])].sort();
      else touched.set(i.id, { id: i.id, title: i.title, kind: kindOf(locOf(graph, i.id).labels), via: 'code', file: i.file, line: i.line, tests: [...new Set(tests)].sort() });
    }
  for (const c of impact.changedIntent)
    if (!c.removed && !touched.has(c.id)) touched.set(c.id, { id: c.id, title: c.title, kind: kindOf(locOf(graph, c.id).labels), via: 'doc', file: c.file, line: c.line, tests: [...new Set(c.verifiedBy.map((x) => x.file))].sort() });

  const constraints = new Map<string, Review['constraints'][number]>();
  for (const u of impact.units)
    for (const c of u.constraints) {
      const k = constraints.get(c.id);
      if (k) k.binds = [...new Set([...k.binds, u.id])].sort();
      else constraints.set(c.id, { id: c.id, title: c.title, file: c.file, line: c.line, binds: [u.id] });
    }

  const reqIds = new Set<string>([
    ...impact.changedIntent.filter((c) => c.kind === 'requirement').map((c) => c.id),
    ...impact.lost.filter((l) => l.nowUncovered).map((l) => l.target),
  ]);
  const trace = traceGaps(project, reqIds);

  return {
    version: 1,
    base,
    head,
    asOf: drift.asOf,
    approvers,
    blocking: counts.error > 0,
    counts,
    findings,
    touched: [...touched.values()].sort((a, b) => kindRank(a.kind) - kindRank(b.kind) || a.id.localeCompare(b.id)),
    constraints: [...constraints.values()].sort((a, b) => a.id.localeCompare(b.id)),
    lost: impact.lost.map(({ file, symbol, line, type, target, nowUncovered }) => ({ file, symbol, line, type, target, nowUncovered })),
    tests: impact.tests,
    docEdges: edges,
    proposed: people.proposed,
    traceGaps: trace.gaps,
    projectGaps: trace.total,
    skipped: drift.skipped,
  };
}
