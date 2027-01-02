import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import {
  AGENT_IDS,
  compileIgnore,
  excludedByPerson,
  insideRoot,
  isSessionTarget,
  resolveAnchor,
  readClaudeTranscript,
  readCodexRollout,
  redactTurns,
  sha256Hex,
  tally,
  toEpisodes,
  type AgentId,
  type AnchorSession,
  type Episode,
  type ReadResult,
  type SessionMeta,
  type Turn,
} from '@typedgraph/core';
import { readConfig, TG_GITIGNORE } from './config.mjs';
import { VERSION } from './cli.mjs';

/**
 * Where the cache lives, relative to the project root: the one place transcript text is written. No export, mirror,
 * embedding or network path reads it; `tg cypher --sessions` and the session commands read it locally.
 */
// @tg: implements:: [[openspec:tg-sessions#Never leaves the machine]]
export const SESSIONS_DIR = '.tg/sessions';
export const MANIFEST = `${SESSIONS_DIR}/index.json`;
const LOCK = `${SESSIONS_DIR}/.lock`;
/** Bumped when the readers change what they produce; a cache written by another version is rebuilt from its source. */
export const READER_VERSION = 2;
/** A lock older than this is from a run that died; it is taken over. */
const STALE_LOCK_MS = 120_000;
const DAY_MS = 86_400_000;

/** How sessions are read for a project: whether enabled, which agents, which folders and what to redact. */
export interface SessionsSettings {
  root: string;
  enabled: boolean;
  agents: AgentId[];
  dirs: Record<AgentId, string>;
  /** Folders given on the command line, which allow reading without `sessions.enabled`. */
  explicit: Partial<Record<AgentId, string>>;
  redact: string[];
  dropFiles: string[];
  home: string;
}

/** The settings of a project: `.tg/config.json` `sessions`, the agents' own folders, and `--sessions-dir` overrides. */
// @tg: implements:: [[openspec:tg-sessions#Sessions opt-in]] {confidence: partial}
export function sessionsSettings(root: string, env: Record<string, string | undefined>, explicit: Partial<Record<AgentId, string>> = {}): SessionsSettings {
  const { config } = readConfig(root);
  const s = config.sessions ?? {};
  const home = env.HOME || env.USERPROFILE || homedir();
  const claude = env.CLAUDE_CONFIG_DIR ? join(env.CLAUDE_CONFIG_DIR, 'projects') : join(home, '.claude', 'projects');
  const codex = join(env.CODEX_HOME || join(home, '.codex'), 'sessions');
  const dirs: Record<AgentId, string> = {
    claude: explicit.claude ?? (s.claudeDir ? resolve(root, s.claudeDir.replace(/^~(?=\/|$)/, home)) : claude),
    codex: explicit.codex ?? (s.codexDir ? resolve(root, s.codexDir.replace(/^~(?=\/|$)/, home)) : codex),
  };
  const agents = Object.keys(explicit).length ? (Object.keys(explicit) as AgentId[]) : (s.agents ?? [...AGENT_IDS]);
  return { root: resolve(root), enabled: s.enabled === true, agents, dirs, explicit, redact: s.redact ?? [], dropFiles: s.dropFiles ?? [], home };
}

/** True when the settings allow reading transcripts: sessions enabled, or a folder named on the command line. */
export function mayRead(s: SessionsSettings): boolean {
  return s.enabled || Object.keys(s.explicit).length > 0;
}

/** The message for a command run while sessions are not enabled. */
export const NOT_ENABLED = 'sessions are not enabled for this project; run `tg sessions enable` (transcripts stay on this machine)';

/** Claude Code's project folder name for a path: every character that is not an ASCII letter or digit becomes `-`. */
export function claudeSlug(path: string): string {
  return resolve(path).replace(/[^A-Za-z0-9]/g, '-');
}

/** A transcript found on disk. */
export interface Source {
  agent: AgentId;
  path: string;
  size: number;
  mtimeMs: number;
}

function stat(path: string): { size: number; mtimeMs: number; dir: boolean } | null {
  try {
    const s = statSync(path);
    return { size: s.size, mtimeMs: Math.floor(s.mtimeMs), dir: s.isDirectory() };
  } catch {
    return null;
  }
}

function list(dir: string): string[] {
  try {
    return readdirSync(dir).sort();
  } catch {
    return [];
  }
}

/** The first bytes of a file, enough for the records that name its `cwd`; nothing else of it is read. */
function head(path: string, bytes = 65_536): string {
  let fd: number | null = null;
  try {
    fd = openSync(path, 'r');
    const buf = Buffer.alloc(bytes);
    const n = readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, n).toString('utf8');
  } catch {
    return '';
  } finally {
    if (fd !== null) closeSync(fd);
  }
}

/** The `cwd` the first records of a transcript name, or null. */
export function headCwd(agent: AgentId, path: string): string | null {
  for (const line of head(path).split('\n').slice(0, 50)) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line) as Record<string, unknown>;
      if (agent === 'claude' && typeof r.cwd === 'string') return r.cwd;
      const p = r.payload as Record<string, unknown> | undefined;
      if (agent === 'codex' && r.type === 'session_meta' && p && typeof p.cwd === 'string') return p.cwd;
    } catch {
      // A partial line at the end of the head.
    }
  }
  return null;
}

function source(agent: AgentId, path: string): Source | null {
  const s = stat(path);
  return s && !s.dir ? { agent, path, size: s.size, mtimeMs: s.mtimeMs } : null;
}

/**
 * The project's transcripts. Claude Code: the top-level `*.jsonl` of `<projects>/<slug>/`, and those of other project
 * folders (or of the folder itself) whose records' `cwd` lies inside the project, as sessions started in a subfolder or
 * worktree; the `<session>/` subfolders are never read. Codex: the `rollout-*.jsonl` files whose `session_meta` `cwd`
 * lies inside the project. Only the head of a file is read to decide.
 */
// @tg: implements:: [[openspec:tg-sessions#Transcript discovery]]
export function discover(s: SessionsSettings, agents: readonly AgentId[] = s.agents): Source[] {
  const out: Source[] = [];
  if (agents.includes('claude')) {
    const dir = s.dirs.claude;
    const slug = claudeSlug(s.root);
    for (const name of list(dir)) {
      const path = join(dir, name);
      const st = stat(path);
      if (!st) continue;
      if (!st.dir) {
        if (name.endsWith('.jsonl') && insideRoot(headCwd('claude', path), s.root)) {
          const src = source('claude', path);
          if (src) out.push(src);
        }
        continue;
      }
      const own = name === slug;
      for (const f of list(path)) {
        if (!f.endsWith('.jsonl')) continue;
        const file = join(path, f);
        if (!own && !insideRoot(headCwd('claude', file), s.root)) continue;
        const src = source('claude', file);
        if (src) out.push(src);
      }
    }
  }
  if (agents.includes('codex')) {
    const walk = (dir: string, depth: number) => {
      for (const name of list(dir)) {
        const path = join(dir, name);
        const st = stat(path);
        if (!st) continue;
        if (st.dir && depth < 4) walk(path, depth + 1);
        else if (!st.dir && /^rollout-.*\.jsonl$/.test(name) && insideRoot(headCwd('codex', path), s.root)) {
          const src = source('codex', path);
          if (src) out.push(src);
        }
      }
    };
    walk(s.dirs.codex, 0);
  }
  return out;
}

/** What the manifest keeps of a cached session. */
export interface ManifestEntry extends SessionMeta {
  source: string;
  size: number;
  mtimeMs: number;
  turns: number;
  /** The numbers of the turns between two whole ones, when there are any. */
  between?: number[];
  episodes: Episode[];
  skipped: Record<string, number>;
  redacted: Record<string, number>;
  /** Hash of the cached turns, so an unchanged session is never rewritten. */
  hash: string;
  reader: number;
  tg: string;
}

export interface Manifest {
  version: 1;
  sessions: Record<string, ManifestEntry>;
  /** Sources a person kept out with `tg:no-index`, and transcripts in a format no reader knows, by path. */
  excluded: Record<string, { size: number; mtimeMs: number; reason: 'person' | 'unknown-format' | 'outside-project' }>;
  /** Keys (`<agent>/<id>`) of the sessions `tg sessions prune` removed, and nothing else of them, so an index leaves them out. */
  pruned?: string[];
}

const EMPTY: Manifest = { version: 1, sessions: {}, excluded: {} };

/** The cache manifest, or an empty one. */
export function readManifest(root: string): Manifest {
  try {
    const m = JSON.parse(readFileSync(join(root, MANIFEST), 'utf8')) as Manifest;
    return m && m.version === 1 && m.sessions ? { ...EMPTY, ...m } : { ...EMPTY, sessions: {}, excluded: {} };
  } catch {
    return { version: 1, sessions: {}, excluded: {} };
  }
}

function writeAtomic(path: string, text: string): void {
  mkdirSync(join(path, '..'), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}

/** `.tg/.gitignore` with the cache folder ignored: `text` (null without a file) as is when its rules already do. */
export function withCacheIgnored(text: string | null): string {
  if (text === null) return TG_GITIGNORE;
  return compileIgnore(text).test('sessions', true) ? text : `${text.replace(/\n?$/, '\n')}sessions/\n`;
}

/** Make git ignore the cache. Runs before anything is written to it, as `--sessions-dir` fills it without `tg sessions enable`. */
// @tg: implements:: [[openspec:tg-sessions#Local cache]] {confidence: partial}
export function ignoreCache(root: string): void {
  const path = join(root, '.tg/.gitignore');
  const before = existsSync(path) ? readFileSync(path, 'utf8') : null;
  const after = withCacheIgnored(before);
  if (after !== before) writeAtomic(path, after);
}

/** The cached sessions as anchors resolve them. */
export function anchorSessions(m: Manifest): (AnchorSession & ManifestEntry)[] {
  return Object.values(m.sessions)
    .map((e) => ({ ...e, turns: e.turns }) as AnchorSession & ManifestEntry)
    .sort((a, b) => (a.started < b.started ? 1 : a.started > b.started ? -1 : a.id.localeCompare(b.id)));
}

/** The turns of a cached session. */
export function readTurns(root: string, agent: AgentId, id: string): Turn[] {
  try {
    return readFileSync(join(root, SESSIONS_DIR, agent, `${id}.jsonl`), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Turn);
  } catch {
    return [];
  }
}

/** Take the cache lock, or null when another run holds it; a lock older than two minutes is taken over. */
function lock(root: string): (() => void) | null {
  ignoreCache(root);
  const path = join(root, LOCK);
  mkdirSync(join(root, SESSIONS_DIR), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(path, 'wx');
      writeFileSync(fd, String(process.pid));
      closeSync(fd);
      return () => {
        try {
          unlinkSync(path);
        } catch {
          // Already gone.
        }
      };
    } catch {
      const st = stat(path);
      if (st && Date.now() - st.mtimeMs > STALE_LOCK_MS) {
        try {
          unlinkSync(path);
        } catch {
          return null;
        }
        continue;
      }
      return null;
    }
  }
  return null;
}

export interface IndexOptions {
  agents?: AgentId[];
  /** Only sources modified on or after this date. */
  since?: Date;
  /** Only the session with this id, or id prefix. */
  session?: string;
  /** Only this transcript file. */
  sourcePath?: string;
  /** When to give up, in milliseconds since the epoch: the session being read then is left for the next run. */
  deadline?: number;
}

export interface IndexReport {
  added: string[];
  updated: string[];
  unchanged: string[];
  skipped: { source: string; reason: string }[];
  excluded: string[];
  /** Keys of the sessions left out because they were pruned. */
  pruned: string[];
  /** True when another run held the lock and nothing was read. */
  busy?: boolean;
  /** True when the deadline passed before every source was read. */
  gaveUp?: boolean;
}

/** Thrown from inside a read when the deadline has passed. */
class GaveUp extends Error {}

/** Read a transcript with its agent's reader. */
function readSource(agent: AgentId, text: string, s: SessionsSettings, tick?: () => void): ReadResult {
  const ctx = { root: s.root, home: s.home, tick };
  return agent === 'claude' ? readClaudeTranscript(text, ctx) : readCodexRollout(text, ctx);
}

const keyOf = (agent: AgentId, id: string) => `${agent}/${id}`;

/** The key of a transcript's session, from its head when that names it, else from the whole file; null when it names none. */
function sourceKey(s: SessionsSettings, src: Pick<Source, 'agent' | 'path'>): string | null {
  let meta = readSource(src.agent, head(src.path), s).meta;
  if (!meta) {
    try {
      meta = readSource(src.agent, readFileSync(src.path, 'utf8'), s).meta;
    } catch {
      return null;
    }
  }
  return meta && keyOf(meta.agent, meta.id);
}

/** True when `tg sessions prune` removed the session of a transcript, which only an index that names it reads again. */
// @tg: implements:: [[openspec:tg-sessions#Pruned sessions stay out]]
export function isPruned(s: SessionsSettings, src: Pick<Source, 'agent' | 'path'>, m = readManifest(s.root)): boolean {
  if (!m.pruned?.length) return false;
  const key = sourceKey(s, src);
  return key !== null && m.pruned.includes(key);
}

/**
 * Index the project's transcripts into the cache: only sources new or changed since the manifest (by size and mtime,
 * or written by another reader version) are read; a session file is rewritten only when its turns changed. Every turn
 * is redacted before it is written. Sessions whose source is gone are kept; pruned ones are left out unless
 * `session` or `sourcePath` names them. A run with a deadline reads the smallest sources first, so that a very long
 * one never keeps the others out, and keeps what it read when it gives up.
 */
// @tg: implements:: [[openspec:tg-sessions#Incremental index]]
// @tg: implements:: [[openspec:tg-sessions#Local cache]]
// @tg: implements:: [[openspec:tg-sessions#Pruned sessions stay out]]
// @tg: implements:: [[openspec:tg-sessions#Capture backstop]] {confidence: partial}
export function indexSessions(s: SessionsSettings, options: IndexOptions = {}): IndexReport {
  const report: IndexReport = { added: [], updated: [], unchanged: [], skipped: [], excluded: [], pruned: [] };
  const release = lock(s.root);
  if (!release) return { ...report, busy: true };
  try {
    const manifest = readManifest(s.root);
    const bySource = new Map(Object.entries(manifest.sessions).map(([k, e]) => [e.source, k]));
    let sources = options.sourcePath ? [source(options.sourcePath.includes('/.codex/') || /rollout-/.test(options.sourcePath) ? 'codex' : 'claude', resolve(options.sourcePath))].filter((x): x is Source => x !== null) : discover(s, options.agents ?? s.agents);
    if (options.since) sources = sources.filter((x) => x.mtimeMs >= options.since!.getTime());
    const pruned = new Set(manifest.pruned);
    const keptOut = (key: string | null): key is string => key !== null && pruned.has(key) && !options.sourcePath && !(options.session && key.slice(key.indexOf('/') + 1).startsWith(options.session));
    // Transcripts are named after their session, but only what they say is its id.
    const isNamed = (src: Source) => {
      const key = bySource.get(src.path) ?? sourceKey(s, src);
      return (key === null ? basename(src.path) : key.slice(key.indexOf('/') + 1)).startsWith(options.session!);
    };
    const tick = () => {
      if (options.deadline !== undefined && Date.now() >= options.deadline) throw new GaveUp();
    };
    if (options.deadline !== undefined) sources.sort((a, b) => a.size - b.size);
    let changed = false;
    try {
      for (const src of sources) {
        tick();
        if (options.session && !isNamed(src)) continue;
        const prevKey = bySource.get(src.path);
        const prev = prevKey ? manifest.sessions[prevKey] : undefined;
        const ex = manifest.excluded[src.path];
        if (ex && ex.size === src.size && ex.mtimeMs === src.mtimeMs) {
          if (ex.reason === 'person') report.excluded.push(src.path);
          else report.skipped.push({ source: src.path, reason: ex.reason });
          continue;
        }
        if (prev && prev.size === src.size && prev.mtimeMs === src.mtimeMs && prev.reader === READER_VERSION) {
          report.unchanged.push(prevKey!);
          continue;
        }
        if (pruned.size) {
          const key = sourceKey(s, src);
          if (keptOut(key)) {
            report.pruned.push(key);
            continue;
          }
        }
        let text: string;
        try {
          text = readFileSync(src.path, 'utf8');
        } catch {
          report.skipped.push({ source: src.path, reason: 'unreadable' });
          continue;
        }
        const read = readSource(src.agent, text, s, tick);
        if (!read.meta || read.recognized === 0) {
          manifest.excluded[src.path] = { size: src.size, mtimeMs: src.mtimeMs, reason: 'unknown-format' };
          report.skipped.push({ source: src.path, reason: 'unknown-format' });
          changed = true;
          continue;
        }
        if (read.meta.cwd && !insideRoot(read.meta.cwd, s.root)) {
          report.skipped.push({ source: src.path, reason: 'outside-project' });
          continue;
        }
        const key = keyOf(read.meta.agent, read.meta.id);
        if (keptOut(key)) {
          report.pruned.push(key);
          continue;
        }
        if (excludedByPerson(read.turns)) {
          manifest.excluded[src.path] = { size: src.size, mtimeMs: src.mtimeMs, reason: 'person' };
          delete manifest.sessions[key];
          rmSync(join(s.root, SESSIONS_DIR, read.meta.agent, `${read.meta.id}.jsonl`), { force: true });
          report.excluded.push(src.path);
          changed = true;
          continue;
        }
        delete manifest.excluded[src.path];
        const { turns, counts } = redactTurns(read.turns, { patterns: s.redact, dropFiles: s.dropFiles, tick });
        const body = turns.map((t) => JSON.stringify(t)).join('\n') + (turns.length ? '\n' : '');
        const hash = sha256Hex(body);
        const between = turns.map((t) => t.n).filter((n) => !Number.isInteger(n));
        const old = manifest.sessions[key];
        const entry: ManifestEntry = {
          ...read.meta,
          source: src.path,
          size: src.size,
          mtimeMs: src.mtimeMs,
          turns: turns.length,
          ...(between.length ? { between } : {}),
          episodes: toEpisodes(turns, read.meta),
          skipped: read.skipped,
          redacted: counts,
          hash,
          reader: READER_VERSION,
          tg: VERSION,
        };
        if (!old || old.hash !== hash) writeAtomic(join(s.root, SESSIONS_DIR, read.meta.agent, `${read.meta.id}.jsonl`), body);
        manifest.sessions[key] = entry;
        if (pruned.delete(key)) manifest.pruned = [...pruned];
        changed = true;
        if (!old) report.added.push(key);
        else if (old.hash !== hash) report.updated.push(key);
        else report.unchanged.push(key);
      }
    } catch (e) {
      if (!(e instanceof GaveUp)) throw e;
      report.gaveUp = true;
    }
    if (changed) writeAtomic(join(s.root, MANIFEST), `${JSON.stringify(manifest, null, 1)}\n`);
    return report;
  } finally {
    release();
  }
}

/** Claude Code's transcript retention in days: `cleanupPeriodDays` from the user's settings, default 30. */
export function cleanupPeriodDays(s: SessionsSettings, env: Record<string, string | undefined>): number {
  const dir = env.CLAUDE_CONFIG_DIR || join(s.home, '.claude');
  try {
    const v = (JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')) as { cleanupPeriodDays?: unknown }).cleanupPeriodDays;
    if (typeof v === 'number' && v > 0) return v;
  } catch {
    // Default.
  }
  return 30;
}

/** A transcript not yet indexed, and how many days remain before its agent deletes it (Claude Code only). */
export interface Unindexed extends Source {
  daysLeft: number | null;
}

/** Project transcripts that are new, changed since the manifest or cached by another reader version, without those of pruned sessions. */
export function unindexed(s: SessionsSettings, env: Record<string, string | undefined>, now = Date.now()): Unindexed[] {
  const m = readManifest(s.root);
  const known = new Map(Object.values(m.sessions).map((e) => [e.source, e]));
  const keep = cleanupPeriodDays(s, env);
  return discover(s)
    .filter((src) => {
      const e = known.get(src.path);
      const ex = m.excluded[src.path];
      if (ex && ex.size === src.size && ex.mtimeMs === src.mtimeMs) return false;
      return e ? e.size !== src.size || e.mtimeMs !== src.mtimeMs || e.reader !== READER_VERSION : !isPruned(s, src, m);
    })
    .map((src) => ({ ...src, daysLeft: src.agent === 'claude' ? Math.round(keep - (now - src.mtimeMs) / DAY_MS) : null }));
}

/** Transcripts within seven days of deletion that are not indexed: the warnings of `tg sessions status` and `tg check`. */
// @tg: implements:: [[openspec:tg-sessions#Capture backstop]] {confidence: partial}
export function nearDeletion(s: SessionsSettings, env: Record<string, string | undefined>, now = Date.now()): Unindexed[] {
  return unindexed(s, env, now).filter((u) => u.daysLeft !== null && u.daysLeft <= 7);
}

/** The cache's size on disk in bytes. */
export function cacheBytes(root: string): number {
  let total = 0;
  const walk = (dir: string) => {
    for (const name of list(dir)) {
      const p = join(dir, name);
      const st = stat(p);
      if (!st) continue;
      if (st.dir) walk(p);
      else total += st.size;
    }
  };
  walk(join(root, SESSIONS_DIR));
  return total;
}

/** Remove cached sessions that ended before `cutoff` and note their keys, so that no later index brings them back; returns the keys. */
// @tg: implements:: [[openspec:tg-sessions#Pruned sessions stay out]]
export function pruneSessions(root: string, cutoff: Date, dryRun: boolean): string[] {
  if (!hasCache(root)) return [];
  const release = dryRun ? () => undefined : lock(root);
  if (!release) return [];
  try {
    const m = readManifest(root);
    const gone = Object.entries(m.sessions).filter(([, e]) => new Date(e.ended).getTime() < cutoff.getTime()).map(([k]) => k).sort();
    if (!dryRun && gone.length) {
      for (const k of gone) {
        const e = m.sessions[k]!;
        rmSync(join(root, SESSIONS_DIR, e.agent, `${e.id}.jsonl`), { force: true });
        delete m.sessions[k];
      }
      m.pruned = [...new Set([...(m.pruned ?? []), ...gone])].sort();
      writeAtomic(join(root, MANIFEST), `${JSON.stringify(m, null, 1)}\n`);
    }
    return gone;
  } finally {
    release();
  }
}

/** True when the project has a cache to read. */
export function hasCache(root: string): boolean {
  return existsSync(join(root, MANIFEST));
}

/** Counts by kind summed over entries. */
export function sumCounts(entries: readonly Record<string, number>[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of entries) for (const [k, v] of Object.entries(e)) tally(out, k, v);
  return out;
}

/** A finding about evidence or the cache that is not an error: `info` leaves the exit code unchanged, as does `warning`. */
export interface EvidenceNote {
  severity: 'info' | 'warning';
  path: string;
  line: number;
  column: number;
  message: string;
}

/**
 * Evidence anchors checked against the local cache: a session that is not cached is info (a teammate may lack it),
 * a cached session whose turn or episode is past its end, or an ambiguous prefix, is a warning. With sessions enabled,
 * a project transcript close to its agent's deletion that is not indexed is a warning too.
 */
// @tg: implements:: [[openspec:tg-sessions#Missing evidence is info]]
// @tg: implements:: [[openspec:tg-sessions#Capture backstop]] {confidence: partial}
export function evidenceNotes(root: string, files: Iterable<[string, { edges: readonly { target: string; subpath: string | null; line: number; evidence?: true }[] }]>, env: Record<string, string | undefined>): EvidenceNote[] {
  const out: EvidenceNote[] = [];
  const sessions = anchorSessions(readManifest(root));
  for (const [path, f] of files) {
    for (const e of f.edges) {
      if (!e.evidence) continue;
      const anchor = e.subpath ? `${e.target}#${e.subpath}` : e.target;
      if (!isSessionTarget(anchor)) continue;
      const r = resolveAnchor(anchor, sessions);
      if (r.kind === 'missing') out.push({ severity: 'info', path, line: e.line + 1, column: 0, message: `[[${anchor}]] is not in this machine's session cache; its quote stands as written` });
      else if (r.kind === 'range' || r.kind === 'ambiguous') out.push({ severity: 'warning', path, line: e.line + 1, column: 0, message: `[[${anchor}]] — ${r.message}` });
    }
  }
  const s = sessionsSettings(root, env);
  if (s.enabled) {
    for (const u of nearDeletion(s, env)) out.push({ severity: 'warning', path: u.path, line: 0, column: 0, message: `transcript not indexed; its agent deletes it in about ${Math.max(0, u.daysLeft!)} days; run tg sessions index` });
  }
  return out;
}
