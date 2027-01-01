import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { anchorCovers, DETECTORS, detectCandidates, formatAnchor, isSessionTarget, MIN_ID_PREFIX, resolveAnchor, sha256Hex, type AgentId, type Detection } from '@typedgraph/core';
import { z } from 'zod';
import { readConfig } from './config.mjs';
import { computeContext, fence } from './context.mjs';
import type { Project } from './project.mjs';
import { anchorSessions, ignoreCache, readManifest, readTurns, SESSIONS_DIR, type ManifestEntry } from './sessions-cache.mjs';
import { SESSION_HEADER } from './sessions-view.mjs';

export const HARVEST_STATE = `${SESSIONS_DIR}/harvest.json`;
const DAY_MS = 86_400_000;

const candidate = z.object({
  id: z.string(),
  detector: z.enum(DETECTORS),
  kind: z.string(),
  title: z.string(),
  anchor: z.string(),
  turns: z.array(z.string()),
  quote: z.string(),
  at: z.string(),
  files: z.array(z.string()),
  outcome: z.enum(['kept', 'changed', 'gone']).nullable(),
  binds: z.array(z.string()),
  similar: z.array(z.string()),
  possibleDuplicate: z.boolean(),
  dismissed: z.boolean(),
  suggestion: z.string(),
});
export type Candidate = z.infer<typeof candidate>;

/** `tg harvest --format json`; the MCP tool publishes it as `outputSchema`. */
export const harvestShape = {
  version: z.literal(1),
  episodes: z.number(),
  total: z.number().describe('candidates found, of which `candidates` holds the first `limit`'),
  candidates: z.array(candidate),
};
export type Harvest = { version: 1; episodes: number; total: number; candidates: Candidate[] };

export interface HarvestOptions {
  since?: string;
  session?: string;
  file?: string;
  kind?: string;
  includeDismissed?: boolean;
  limit?: number;
  proposedBy?: string;
  now?: number;
}

export class HarvestInputError extends Error {}

// ---- state --------------------------------------------------------------------------------------------------------

interface HarvestState {
  version: 1;
  dismissed: Record<string, { at: string; reason?: string }>;
}

export function readHarvestState(root: string): HarvestState {
  try {
    const s = JSON.parse(readFileSync(join(root, HARVEST_STATE), 'utf8')) as HarvestState;
    return { version: 1, dismissed: s.dismissed ?? {} };
  } catch {
    return { version: 1, dismissed: {} };
  }
}

/** Record dismissed ids in `.tg/sessions/harvest.json`, the one file harvest writes, once git ignores it. */
// @tg: implements:: [[openspec:tg-harvest#Dismiss and recorded state]]
export function dismiss(root: string, ids: string[], reason: string | undefined, now = new Date()): string[] {
  const bad = ids.filter((id) => !/^h-[0-9a-f]{12}$/.test(id));
  if (bad.length) throw new HarvestInputError(`not a candidate id: ${bad.join(', ')}; ids look like h-3fa9c2d01b7e`);
  const state = readHarvestState(root);
  for (const id of ids) state.dismissed[id] = { at: now.toISOString(), ...(reason ? { reason } : {}) };
  ignoreCache(root);
  const path = join(root, HARVEST_STATE);
  mkdirSync(join(root, SESSIONS_DIR), { recursive: true });
  writeFileSync(`${path}.tmp`, `${JSON.stringify(state, null, 1)}\n`);
  renameSync(`${path}.tmp`, path);
  return ids;
}

// ---- helpers ------------------------------------------------------------------------------------------------------

/** `h-` and the first 12 hex digits of SHA-256 over detector, agent, session id and the first cited turn's record id. */
// @tg: implements:: [[openspec:tg-harvest#Candidate identity]]
export function candidateId(detector: string, agent: string, session: string, key: string): string {
  return `h-${sha256Hex(`${detector}\u0000${agent}\u0000${session}\u0000${key}`).slice(0, 12)}`;
}

const STOP = new Set('the and for with that this from into have has was were are not but our you your they them then than when what which will would should could about there their been also only just like make made use used using keep keeps don does did can its it'.split(' '));
const significant = (text: string): Set<string> => new Set((text.toLowerCase().match(/[a-z][a-z0-9]{3,}/g) ?? []).map((w) => (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w)).filter((w) => !STOP.has(w)));

/** Shell-quote one argument for a suggested command line. */
const sh = (s: string): string => (/^[\w@%+=:,./#-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);

/** A quote as an edge property value: double quotes kept out, so the property block stays parseable. */
const propQuote = (q: string): string => q.replace(/"/g, "'").replace(/\\/g, '');

/** The working tree text hash of a file, as the readers hash edits; null when the file is gone. */
function fileHash(root: string, file: string): string | null {
  try {
    return sha256Hex(readFileSync(join(root, file), 'utf8'));
  } catch {
    return null;
  }
}

function isAncestor(root: string, commit: string): boolean {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', commit, 'HEAD'], { cwd: root, stdio: 'ignore', timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * What became of the candidate's code: `kept` when a file still holds the episode's final text or one of the
 * episode's commits is in `HEAD`, `gone` when every edited file is deleted, `changed` otherwise. Reads git and the
 * working tree only.
 */
// @tg: implements:: [[openspec:tg-harvest#Code outcome]]
export function outcomeOf(root: string, files: readonly string[], final: Record<string, string>, commits: readonly string[]): Candidate['outcome'] {
  if (!files.length) return null;
  const hashes = files.map((f) => fileHash(root, f));
  if (files.some((f, i) => hashes[i] !== null && final[f] !== undefined && hashes[i] === final[f])) return 'kept';
  if (commits.some((c) => isAncestor(root, c))) return 'kept';
  if (hashes.every((h) => h === null)) return 'gone';
  return 'changed';
}

const OUTCOME_RANK = { kept: 0, changed: 1, null: 1, gone: 2 } as const;

// ---- harvest ------------------------------------------------------------------------------------------------------

/**
 * Candidates from the cached episodes the options select (the last 30 days by default), with what already binds
 * their files, similar sections, what became of their code and a suggested dry-run `tg record` or `tg link`. Left out:
 * dismissed candidates (unless asked) and those whose cited or quoted turn an `evidenced_by` edge in the docs already covers.
 * Reads only; never writes a file.
 */
// @tg: implements:: [[openspec:tg-harvest#Harvest command]]
// @tg: implements:: [[openspec:tg-harvest#Already covered]]
// @tg: implements:: [[openspec:tg-harvest#Harvest never writes docs]]
export function harvest(project: Project, o: HarvestOptions = {}): Harvest {
  const root = project.root;
  const now = o.now ?? Date.now();
  const since = o.since ? new Date(o.since) : new Date(now - 30 * DAY_MS);
  if (Number.isNaN(since.getTime())) throw new HarvestInputError(`--since: "${o.since}" is not a date`);
  if (o.limit !== undefined && o.limit < 1) throw new HarvestInputError(`--limit must be 1 or more; got ${o.limit}`);
  const config = readConfig(root).config.harvest ?? {};
  const proposedBy = o.proposedBy ?? config.proposedBy;
  const sessions = anchorSessions(readManifest(root));
  let selected: ManifestEntry[] = sessions;
  let turnRange: { from: number; to: number } | null = null;
  if (o.session) {
    const r = resolveAnchor(o.session.startsWith('session:') ? o.session : `session:${o.session}`, sessions);
    if (r.kind !== 'ok') throw new HarvestInputError(r.message);
    selected = [r.session];
    if (r.from !== 1 || r.to !== r.session.turns) turnRange = { from: r.from, to: r.to };
  }

  // Docs: section titles, edges, and the evidence that already records a turn.
  const index = project.index();
  const sections = index.sections();
  const titles = new Set(sections.map((s) => s.heading.trim().toLowerCase()));
  const labelsOf = (filePath: string) => index.files.get(filePath)?.frontmatter.types ?? [];
  const evidence: ReturnType<typeof resolveAnchor>[] = [];
  const edgeKeys = new Set<string>();
  for (const [, f] of index.files) {
    for (const e of f.edges) {
      const target = e.subpath ? `${e.target}#${e.subpath}` : e.target;
      if (e.evidence && isSessionTarget(target)) evidence.push(resolveAnchor(target, sessions));
      edgeKeys.add(`${e.type}|${target}`.toLowerCase());
    }
  }
  const recorded = (agent: AgentId, session: string, turn: number) => evidence.some((r) => anchorCovers(r, { agent, session, turn }));
  const dismissed = readHarvestState(root).dismissed;
  const detectors = config.detectors;

  const out: (Candidate & { _strength: number; _outcome: number })[] = [];
  let episodes = 0;
  for (const s of selected) {
    const inRange = s.episodes.filter((e) => (o.session ? true : new Date(e.started || s.started).getTime() >= since.getTime()));
    if (!inRange.length) continue;
    episodes += inRange.length;
    const turns = readTurns(root, s.agent, s.id);
    const found = detectCandidates(s, turns, s.episodes, {
      phrases: config.phrases,
      detectors,
      hasSection: (t) => titles.has(t.trim().toLowerCase()),
      hasEdge: (_section, edgeType, target) => edgeKeys.has(`${edgeType}|${target.replace(/^\[\[|\]\]$/g, '')}`.toLowerCase()),
    });
    const epNums = new Set(inRange.map((e) => e.n));
    for (const d of found) {
      if (!epNums.has(d.episode)) continue;
      if (turnRange && !d.turns.some((n) => n >= turnRange!.from && n <= turnRange!.to)) continue;
      // A revert cites its edits but quotes, and suggests as evidence, the prompt about them. The prompt before an unapplied
      // dry run may have led to several, so evidence on it says nothing about this one; its title or edge in the docs does.
      const evidenceTurns = d.detector === 'unapplied-record' ? d.turns : [...d.turns, d.quoteTurn];
      if (evidenceTurns.some((n) => recorded(s.agent, s.id, n))) continue;
      out.push(build(project, s, turns, d, { proposedBy, dismissed, labelsOf }));
    }
  }
  const filtered = out
    .filter((c) => o.includeDismissed || !c.dismissed)
    .filter((c) => !o.file || c.files.includes(o.file.replace(/^\.\//, '')))
    .filter((c) => !o.kind || c.kind.toLowerCase() === o.kind.toLowerCase())
    .sort((a, b) => a._strength - b._strength || a._outcome - b._outcome || (a.at < b.at ? 1 : a.at > b.at ? -1 : 0) || a.id.localeCompare(b.id));
  const limited = filtered.slice(0, o.limit ?? 20).map(({ _strength: _s, _outcome: _o, ...c }) => c);
  return { version: 1, episodes, total: filtered.length, candidates: limited };
}

function build(
  project: Project,
  s: ManifestEntry,
  turns: ReturnType<typeof readTurns>,
  d: Detection,
  ctx: { proposedBy?: string; dismissed: Record<string, unknown>; labelsOf: (f: string) => string[] },
): Candidate & { _strength: number; _outcome: number } {
  const byN = new Map(turns.map((t) => [t.n, t]));
  const first = byN.get(d.turns[0]!);
  const id = candidateId(d.detector, s.agent, s.id, first?.uuid ?? String(d.turns[0]));
  const anchor = formatAnchor({ agent: s.agent, id: s.id, turns: [d.quoteTurn, d.quoteTurn] }, MIN_ID_PREFIX);
  const episode = s.episodes.find((e) => e.n === d.episode);
  const editedFiles = d.files.filter((f) => episode?.final[f] !== undefined || episode?.files.includes(f));
  const outcome = outcomeOf(project.root, editedFiles, episode?.final ?? {}, episode?.commits ?? []);

  // What already binds the files, as tg context finds it.
  let binds: string[] = [];
  const existing = d.files.filter((f) => existsSync(join(project.root, f)));
  if (existing.length) {
    try {
      binds = computeContext(project, { targets: existing, budget: 600 }).items.filter((i) => i.kind !== 'test' && i.kind !== 'owner').map((i) => i.id).slice(0, 5);
    } catch {
      binds = [];
    }
  }
  // Sections sharing at least half of the candidate's significant words.
  const words = significant(`${d.title}`);
  const similar: string[] = [];
  let duplicate = false;
  if (words.size) {
    for (const sec of project.index().sections()) {
      if (sec.depth < 2) continue;
      const theirs = significant(`${sec.heading} ${sec.firstParagraph ?? ''}`);
      const shared = [...words].filter((w) => theirs.has(w)).length;
      if (shared * 2 < words.size) continue;
      similar.push(sec.id);
      if (ctx.labelsOf(sec.filePath).includes(d.kind)) duplicate = true;
    }
  }
  similar.sort();
  const day = d.at ? d.at.slice(0, 10) : '';
  const quote = propQuote(d.quote);
  const props = `{quote: "${quote}"${day ? `, at: ${day}` : ''}}`;
  const sameKind = similar.find((x) => {
    const sec = project.index().sections().find((y) => y.id === x);
    return sec && ctx.labelsOf(sec.filePath).includes(d.kind);
  });
  // @tg: implements:: [[openspec:tg-harvest#Suggested record]]
  const suggestion = duplicate && sameKind
    ? `tg link ${sh(sameKind)} evidenced_by ${sh(anchor)} --props ${sh(props)}`
    : [
        'tg record',
        sh(d.kind),
        '--title',
        sh(d.title),
        '--summary',
        sh(`TODO: one sentence on what was decided and why, from ${anchor}`),
        '--edge',
        sh(`evidenced_by:: [[${anchor}]] ${props}`),
        ...(ctx.proposedBy ? ['--proposed-by', sh(ctx.proposedBy.replace(/^\[\[|\]\]$/g, ''))] : []),
      ].join(' ');
  return {
    id,
    detector: d.detector,
    kind: d.kind,
    title: d.title,
    anchor,
    turns: d.turns.map((n) => formatAnchor({ agent: s.agent, id: s.id, turns: [n, n] })),
    quote: d.quote,
    at: d.at,
    files: d.files,
    outcome,
    binds,
    similar,
    possibleDuplicate: duplicate,
    dismissed: id in ctx.dismissed,
    suggestion,
    _strength: DETECTORS.indexOf(d.detector),
    _outcome: OUTCOME_RANK[outcome ?? 'null'],
  };
}

// ---- rendering ----------------------------------------------------------------------------------------------------

export function harvestMarkdown(h: Harvest): string {
  if (!h.candidates.length) return `No candidates found in ${h.episodes} episode${h.episodes === 1 ? '' : 's'}.\n`;
  const lines = [`${SESSION_HEADER}\n`, `${h.candidates.length < h.total ? `${h.candidates.length} of ` : ''}${h.total} candidate${h.total === 1 ? '' : 's'} from ${h.episodes} episode${h.episodes === 1 ? '' : 's'}. Read each with tg sessions show before proposing it; record nothing without a quote.\n`];
  for (const c of h.candidates) {
    const tags = [c.detector, c.outcome ? `outcome ${c.outcome}${c.outcome === 'gone' ? ', possibly stale' : ''}` : '', c.possibleDuplicate ? 'possible-duplicate' : '', c.dismissed ? 'dismissed' : ''].filter(Boolean).join(', ');
    const f = fence(c.quote);
    lines.push(
      `\n## ${c.id} — ${c.kind}: ${c.title.replace(/\n/g, ' ')}\n`,
      `- ${tags}\n- cites ${c.turns.join(', ')}${c.at ? ` — ${c.at.slice(0, 10)}` : ''}\n`,
      ...(c.files.length ? [`- files ${c.files.join(', ')}\n`] : []),
      ...(c.binds.length ? [`- binds ${c.binds.join(', ')}\n`] : []),
      ...(c.similar.length ? [`- similar ${c.similar.join(', ')}\n`] : []),
      `- quote:\n  ${f}text\n  ${c.quote}\n  ${f}\n`,
      `- suggested (dry run): \`${c.suggestion.replace(/`/g, "'")}\`\n`,
    );
  }
  return lines.join('');
}
