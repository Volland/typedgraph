import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../../packages/cli/src/cli.mjs';
import '../../packages/cli/src/commands/index.mjs';
import { harvest, type Candidate } from '../../packages/cli/src/harvest.mjs';
import { Project } from '../../packages/cli/src/project.mjs';
import { claudeSlug, indexSessions, sessionsSettings } from '../../packages/cli/src/sessions-cache.mjs';

const HERE = import.meta.dirname;
const FIXTURE_ROOT = '/work/app';

export interface Label {
  detector: string;
  session: string;
  kind: string;
  possibleDuplicate?: boolean;
}

export interface HarvestEval {
  recall: number;
  precision: number;
  missing: Label[];
  unexpected: { id: string; detector: string; anchor: string; kind: string }[];
  /** Planted secret kinds found anywhere in `.tg/sessions/`. */
  leaks: string[];
}

export function loadLabels(): Label[] {
  return (JSON.parse(readFileSync(join(HERE, 'expected.json'), 'utf8')) as { candidates: Label[] }).candidates;
}

/**
 * Planted secrets, built at run time so no secret scanner flags the repository: a session holding each is indexed
 * with the corpus, and none may reach the cache.
 */
export function plantedSecrets(): Record<string, string> {
  return {
    'github-token': `ghp_${'Zq9'.repeat(12)}`,
    'aws-access-key': `AKIA${'QX7T'.repeat(4)}`,
    'anthropic-key': `sk-ant-api03-${'Pl4nt'.repeat(8)}`,
    'stripe-key': `sk_live_${'Plnt'.repeat(6)}`,
    'url-credentials': 'hunter2hunter2',
  };
}

function secretsTranscript(root: string): string {
  const s = plantedSecrets();
  const id = 'a7000000-0000-4000-8000-000000000007';
  let n = 0;
  const rec = (type: string, content: unknown, extra: object = {}) =>
    JSON.stringify({ type, sessionId: id, cwd: root, uuid: `s${++n}`, timestamp: `2026-12-07T09:00:0${n}.000Z`, message: { role: type, content }, ...extra });
  return [
    rec('user', `push with ${s['github-token']} and use key ${s['aws-access-key']}`),
    rec('assistant', [{ type: 'tool_use', id: 'r1', name: 'Read', input: { file_path: `${root}/.env` } }]),
    rec('user', [{ type: 'tool_result', tool_use_id: 'r1', content: `ANTHROPIC_API_KEY=${s['anthropic-key']}` }]),
    rec('assistant', [{ type: 'tool_use', id: 'b1', name: 'Bash', input: { command: 'cat .env.local' } }]),
    rec('user', [{ type: 'tool_result', tool_use_id: 'b1', content: `STRIPE=${s['stripe-key']}` }]),
    rec('user', `the db url is postgres://app:${s['url-credentials']}@db/app`),
  ].join('\n') + '\n';
}

/**
 * A project at `<tmp>/work/app` with the fixture docs, the corpus transcripts (paths rewritten to it) under a fake
 * home, sessions enabled and the corpus indexed. `harvestConfig` lands in `.tg/config.json` as `harvest`.
 */
export async function setupHarvestProject(harvestConfig: object = {}): Promise<{ root: string; home: string; env: Record<string, string> }> {
  const base = mkdtempSync(join(tmpdir(), 'tg-harvest-eval-'));
  const root = join(base, 'work/app');
  const home = join(base, 'home');
  const env = { HOME: home };
  mkdirSync(root, { recursive: true });
  cpSync(join(HERE, 'project'), root, { recursive: true });
  mkdirSync(join(root, '.tg'), { recursive: true });
  writeFileSync(join(root, '.tg/config.json'), `${JSON.stringify({ sessions: { enabled: true }, harvest: harvestConfig })}\n`);
  const quiet = { cwd: root, out: () => undefined, err: () => undefined, env, interactive: false };
  await run(['init', '--only', 'ontology'], quiet);
  let gen = '';
  await run(['gen', 'session-types.md'], { ...quiet, out: (t: string) => (gen += t) });
  writeFileSync(join(root, 'Types/session-types.md'), gen);
  const claude = join(home, '.claude/projects', claudeSlug(root));
  const codex = join(home, '.codex/sessions/2026/12/08');
  mkdirSync(claude, { recursive: true });
  mkdirSync(codex, { recursive: true });
  for (const [from, to] of [[join(HERE, 'sessions/claude'), claude], [join(HERE, 'sessions/codex'), codex]] as const) {
    for (const f of readdirSync(from)) writeFileSync(join(to, f), readFileSync(join(from, f), 'utf8').replaceAll(FIXTURE_ROOT, root));
  }
  writeFileSync(join(claude, 'secrets.jsonl'), secretsTranscript(root));
  indexSessions(sessionsSettings(root, env));
  return { root, home, env };
}

/** Every planted secret kind whose value appears in a file under `.tg/sessions/`. */
export function leakedSecrets(root: string): string[] {
  const dir = join(root, '.tg/sessions');
  const text = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => readFileSync(join(e.parentPath, e.name), 'utf8'))
    .join('\n');
  return Object.entries(plantedSecrets())
    .filter(([, v]) => text.includes(v))
    .map(([k]) => k)
    .sort();
}

const matches = (c: Candidate, l: Label) => c.detector === l.detector && c.kind === l.kind && c.anchor.includes(`/${l.session}`) && (l.possibleDuplicate === undefined || c.possibleDuplicate === l.possibleDuplicate);

/** Candidate recall and precision against the labels, and the leak check; no model, no network. */
// @tg: implements:: [[openspec:tg-harvest#Harvest evaluation]]
export function evaluateHarvest(root: string, labels: Label[] = loadLabels()): HarvestEval {
  const found = harvest(new Project(root), { since: '2026-01-01', limit: 1000, includeDismissed: true }).candidates;
  const missing = labels.filter((l) => !found.some((c) => matches(c, l)));
  const unexpected = found.filter((c) => !labels.some((l) => matches(c, l))).map((c) => ({ id: c.id, detector: c.detector, anchor: c.anchor, kind: c.kind }));
  return {
    recall: labels.length ? (labels.length - missing.length) / labels.length : 1,
    precision: found.length ? (found.length - unexpected.length) / found.length : 1,
    missing,
    unexpected,
    leaks: leakedSecrets(root),
  };
}
