import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { setupHarvestProject } from '../../../eval/harvest/evaluate.mjs';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { createTgMcpServer } from '../src/commands/mcp-server.mjs';
import type { Harvest } from '../src/harvest.mjs';
import { claudeSlug, indexSessions, sessionsSettings } from '../src/sessions-cache.mjs';

const made: string[] = [];
afterEach(() => {
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function setup(config: object = {}) {
  const p = await setupHarvestProject(config);
  made.push(dirname(dirname(p.root)));
  return p;
}

async function tg(cwd: string, env: Record<string, string>, ...args: string[]) {
  let out = '';
  let err = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (err += t), env, interactive: false });
  return { code, out, err };
}

async function harvestJson(root: string, env: Record<string, string>, ...args: string[]): Promise<Harvest> {
  const r = await tg(root, env, 'harvest', '--format', 'json', '--since', '2026-01-01', ...args);
  expect(r.err).toBe('');
  expect(r.code).toBe(0);
  return JSON.parse(r.out) as Harvest;
}

const bySession = (h: Harvest, prefix: string) => h.candidates.filter((c) => c.anchor.includes(`/${prefix}`));

/** Every file of the project outside the ignored session cache, with its contents. */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of readdirSync(root, { recursive: true, withFileTypes: true })) {
    const full = join(e.parentPath, e.name);
    const rel = relative(root, full);
    if (!e.isFile() || rel.startsWith('.tg/sessions')) continue;
    out[rel] = `${statSync(full).mtimeMs}:${readFileSync(full, 'utf8')}`;
  }
  return out;
}

describe('tg harvest', () => {
  // @tg: verifies:: [[openspec:tg-harvest#Harvest command#Candidates listed]]
  // @lat: [[tests/tg-harvest#Candidates listed]]
  it('lists a candidate for a correction after an edit, citing the turn and the file', async () => {
    const { root, env, home } = await setup();
    const basic = readFileSync(join(import.meta.dirname, '../../core/test/fixtures/sessions/claude/basic.jsonl'), 'utf8').replaceAll('/work/app', root);
    writeFileSync(join(home, '.claude/projects', claudeSlug(root), 'basic.jsonl'), basic);
    indexSessions(sessionsSettings(root, env));
    const c = bySession(await harvestJson(root, env), '5f1c2a9e').find((x) => x.quote.includes("don't store tokens on disk"));
    expect(c).toBeTruthy();
    expect(['Constraint', 'Decision']).toContain(c!.kind);
    expect(c!.anchor).toBe('session:claude/5f1c2a9e#t11');
    expect(c!.files).toContain('src/auth/token.ts');
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Harvest command#No candidates]]
  it('says no candidates were found in the episodes it read, and exits 0', async () => {
    const { root, env } = await setup();
    const r = await tg(root, env, 'harvest', '--session', 'claude/a5000000');
    expect(r.code).toBe(0);
    expect(r.out).toBe('No candidates found in 2 episodes.\n');
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Harvest command#More candidates than the limit]]
  // @tg: verifies:: [[openspec:tg-harvest#Harvest command#Limit below 1]]
  // @lat: [[tests/tg-harvest#More candidates than the limit]]
  it('says how many candidates were found when the limit cuts the list, and refuses a limit below 1', async () => {
    const { root, env } = await setup();
    const list = (...args: string[]) => tg(root, env, 'harvest', '--since', '2026-01-01', ...args);
    expect((await list()).out).toMatch(/^6 candidates from \d+ episodes\./m);
    expect((await list('--limit', '1')).out).toMatch(/^1 of 6 candidates from \d+ episodes\./m);
    const cut = await harvestJson(root, env, '--limit', '1');
    expect(cut).toMatchObject({ total: 6 });
    expect(cut.candidates).toHaveLength(1);
    for (const n of ['0', '-1']) expect(await list(`--limit=${n}`)).toEqual({ code: 2, out: '', err: `--limit must be 1 or more; got ${n}\n` });
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Harvest command#Restricted to a file]]
  it('lists only candidates that touched the file', async () => {
    const { root, env } = await setup();
    const h = await harvestJson(root, env, '--file', 'src/auth/log.ts');
    expect(h.candidates.length).toBeGreaterThan(0);
    for (const c of h.candidates) expect(c.files).toContain('src/auth/log.ts');
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Candidate detectors#Correction becomes a constraint]]
  // @tg: verifies:: [[openspec:tg-harvest#Suggested record#Suggestion with evidence]]
  // @lat: [[tests/tg-harvest#Correction becomes a constraint]]
  it('makes a correction a constraint, citing the edit and the user turn, with a dry-run record carrying the quote', async () => {
    const { root, env } = await setup();
    const [c] = bySession(await harvestJson(root, env), 'a1000000');
    expect(c).toMatchObject({ detector: 'correction', kind: 'Constraint', turns: ['session:claude/a1000000#t2', 'session:claude/a1000000#t4'] });
    expect(c!.suggestion).toContain(`--edge 'evidenced_by:: [[session:claude/a1000000#t4]] {quote: "never log the refresh token, log only that a refresh happened", at: 2026-12-01}'`);
    expect(c!.suggestion).toMatch(/^tg record Constraint --title 'Never log the refresh token, log only that a refresh happened'/);
    expect(c!.suggestion).not.toContain('--write');
    expect(c!.suggestion).not.toContain('decided_by');
  }, 30_000);

  it('adds --proposed-by from harvest.proposedBy', async () => {
    const { root, env } = await setup({ proposedBy: 'team#Claude' });
    const [c] = bySession(await harvestJson(root, env), 'a1000000');
    expect(c!.suggestion).toMatch(/--proposed-by team#Claude$/);
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Candidate detectors#Dry run never applied]]
  it('lists a tg_record dry run that was never applied', async () => {
    const { root, env } = await setup();
    expect(bySession(await harvestJson(root, env), 'a2000000')).toMatchObject([{ detector: 'unapplied-record', kind: 'Decision', title: 'Rotate refresh tokens on every use' }]);
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Candidate detectors#Reverted approach]]
  // @lat: [[tests/tg-harvest#Reverted approach]]
  it('cites the first edit, the restore and the later edit of a reverted approach', async () => {
    const { root, env } = await setup();
    const [c] = bySession(await harvestJson(root, env), 'a3000000');
    expect(c).toMatchObject({ detector: 'revert', kind: 'Decision', files: ['src/cache.ts'] });
    expect(c!.turns).toEqual(['session:claude/a3000000#t2', 'session:claude/a3000000#t5', 'session:claude/a3000000#t7']);
    expect(c!.anchor).toBe('session:claude/a3000000#t4');
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Candidate detectors#Plain prompt is no candidate]]
  it('makes no candidate of a plain prompt', async () => {
    const { root, env } = await setup();
    expect(bySession(await harvestJson(root, env), 'a5000000').filter((c) => c.quote.includes('add a test'))).toEqual([]);
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Candidate detectors#Decision phrase in fetched text]]
  // @lat: [[tests/tg-harvest#Fetched text ignored]]
  it('never reads a decision phrase out of a fetched page', async () => {
    const { root, env } = await setup();
    const h = await harvestJson(root, env);
    expect(h.candidates.filter((c) => /redis for everything/i.test(c.quote))).toEqual([]);
    expect(bySession(h, 'a5000000')).toEqual([]);
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Candidate detectors#Refused edit with a reason]]
  // @lat: [[tests/tg-harvest#Refused edit with a reason]]
  it('makes a refused edit followed by a reason a constraint citing both', async () => {
    const { root, env } = await setup();
    const [c] = bySession(await harvestJson(root, env), 'a6000000');
    expect(c).toMatchObject({ detector: 'rejected', kind: 'Constraint', quote: "don't touch the schema, migrations are owned by the platform team", files: ['src/db/schema.sql'] });
    expect(c!.turns).toEqual(['session:claude/a6000000#t2', 'session:claude/a6000000#t5']);
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Already covered#Existing decision]]
  // @tg: verifies:: [[openspec:tg-harvest#Suggested record#Corroborate an existing decision]]
  // @lat: [[tests/tg-harvest#Possible duplicate]]
  it('marks a candidate like an existing decision a possible duplicate and suggests linking evidence to it', async () => {
    const { root, env } = await setup();
    const [c] = bySession(await harvestJson(root, env), '01b00000');
    expect(c).toMatchObject({ detector: 'phrase', possibleDuplicate: true, similar: ['lat.md/decisions#Decisions#Cache tokens in memory'] });
    expect(c!.suggestion).toMatch(/^tg link 'lat\.md\/decisions#Decisions#Cache tokens in memory' evidenced_by session:codex\/01b00000#t1 --props /);
    expect(c!.suggestion).not.toContain('tg record');
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Candidate identity#Stable across runs]]
  // @lat: [[tests/tg-harvest#Stable across runs]]
  it('prints byte-identical JSON on two runs over the same cache', async () => {
    const { root, env } = await setup();
    const a = await tg(root, env, 'harvest', '--format', 'json', '--since', '2026-01-01');
    const b = await tg(root, env, 'harvest', '--format', 'json', '--since', '2026-01-01');
    expect(a.out).toBe(b.out);
    expect((JSON.parse(a.out) as Harvest).candidates.every((c) => /^h-[0-9a-f]{12}$/.test(c.id))).toBe(true);
    expect((JSON.parse(a.out) as Harvest).candidates.map((c) => c.detector)).toEqual(['rejected', 'correction', 'unapplied-record', 'revert', 'phrase', 'term']);
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Dismiss and recorded state#Dismissed]]
  // @lat: [[tests/tg-harvest#Dismissed]]
  it('leaves a dismissed candidate out, and lists it marked with --include-dismissed', async () => {
    const { root, env } = await setup();
    const [c] = bySession(await harvestJson(root, env), 'a4000000');
    expect((await tg(root, env, 'harvest', 'dismiss', c!.id, '--reason', 'a glossary term, not intent')).code).toBe(0);
    expect(bySession(await harvestJson(root, env), 'a4000000')).toEqual([]);
    expect(bySession(await harvestJson(root, env, '--include-dismissed'), 'a4000000')).toMatchObject([{ id: c!.id, dismissed: true }]);
    expect(JSON.parse(readFileSync(join(root, '.tg/sessions/harvest.json'), 'utf8')).dismissed[c!.id].reason).toBe('a glossary term, not intent');
    expect((await tg(root, env, 'harvest', 'dismiss', 'nope')).code).toBe(2);
  }, 30_000);

  // @lat: [[tests/cli-core#Output and exit codes#JSON formats]]
  // @tg: verifies:: [[openspec:tg-cli#Output and exit codes#JSON formats]] {level: integration}
  it('lays out the JSON of harvest and harvest dismiss as --json=<format> says', async () => {
    const { root, env } = await setup();
    const listed = await tg(root, env, '--json=minify', 'harvest', '--since', '2026-01-01');
    expect(listed.out).toMatch(/^[^\n]+\n$/);
    const pretty = await tg(root, env, '--json', 'harvest', '--since', '2026-01-01');
    expect(pretty.out).toBe(`${JSON.stringify(JSON.parse(listed.out), null, 2)}\n`);
    const [c] = (JSON.parse(listed.out) as Harvest).candidates;
    expect((await tg(root, env, '--json=minify', 'harvest', 'dismiss', c!.id)).out).toBe(`{"dismissed":["${c!.id}"]}\n`);
    expect((await tg(root, env, '--json', 'harvest', 'dismiss', c!.id)).out).toBe(`{\n  "dismissed": [\n    "${c!.id}"\n  ]\n}\n`);
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Dismiss and recorded state#Recorded through evidence]]
  // @lat: [[tests/tg-harvest#Recorded through evidence]]
  it('leaves out a candidate whose turn a decision already cites as evidence', async () => {
    const { root, env } = await setup();
    expect(bySession(await harvestJson(root, env), 'a1000000')).toHaveLength(1);
    const path = join(root, 'lat.md/decisions.md');
    writeFileSync(path, `${readFileSync(path, 'utf8')}\n## Never log refresh tokens\n\nLogs say that a refresh happened, never the token.\n\n<!-- tg:evidence\n- evidenced_by:: [[session:claude/a1000000#t4]] {quote: "never log the refresh token", at: 2026-12-01}\n-->\n`);
    expect(bySession(await harvestJson(root, env), 'a1000000')).toEqual([]);
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Dismiss and recorded state#Recorded revert]]
  // @lat: [[tests/tg-harvest#Recorded revert]]
  it('leaves out a reverted approach once its suggestion is recorded, but no dry run that shares its prompt', async () => {
    const { root, env } = await setup();
    const before = await harvestJson(root, env);
    const path = join(root, 'lat.md/decisions.md');
    for (const session of ['a3000000', 'a2000000']) {
      const [c] = bySession(before, session);
      const edge = /--edge '(evidenced_by:: \[\[.*?\}) *'/.exec(c!.suggestion)![1];
      writeFileSync(path, `${readFileSync(path, 'utf8')}\n## Recorded from ${session}\n\nSaid in a past session.\n\n<!-- tg:evidence\n- ${edge}\n-->\n`);
    }
    const after = await harvestJson(root, env);
    expect(bySession(after, 'a3000000')).toEqual([]);
    expect(bySession(after, 'a2000000')).toHaveLength(1);
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Harvest never writes docs#Read-only on docs]]
  // @lat: [[tests/tg-harvest#Read-only on docs]]
  it('changes no file outside the session cache', async () => {
    const { root, env } = await setup();
    const before = snapshot(root);
    await tg(root, env, 'harvest', '--since', '2026-01-01');
    await tg(root, env, 'harvest', '--format', 'json', '--since', '2026-01-01');
    expect(snapshot(root)).toEqual(before);
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Code outcome#Approach survived]]
  // @tg: verifies:: [[openspec:tg-harvest#Code outcome#Code removed since]]
  // @lat: [[tests/tg-harvest#Code outcome]]
  it('marks a candidate whose code survives kept, and one whose code is gone last within its detector', async () => {
    const { root, env, home } = await setup();
    const dir = join(home, '.claude/projects', claudeSlug(root));
    const twin = readFileSync(join(dir, 'correction.jsonl'), 'utf8').replaceAll('a1000000-0000-4000-8000-000000000001', 'a1100000-0000-4000-8000-000000000011').replaceAll('src/auth/log.ts', 'src/auth/gone.ts').replaceAll('a1000000-u', 'a1100000-u').replaceAll('2026-12-01', '2026-12-09');
    writeFileSync(join(dir, 'twin.jsonl'), twin);
    indexSessions(sessionsSettings(root, env));
    mkdirSync(join(root, 'src/auth'), { recursive: true });
    writeFileSync(join(root, 'src/auth/log.ts'), "export function refresh(t) {\n  console.log('token refreshed');\n  return rotate(t);\n}\n");
    const corrections = (await harvestJson(root, env)).candidates.filter((c) => c.detector === 'correction');
    expect(corrections.map((c) => [c.anchor.split('#')[0], c.outcome])).toEqual([
      ['session:claude/a1000000', 'kept'],
      ['session:claude/a1100000', 'gone'],
    ]);
    expect((await tg(root, env, 'harvest', '--since', '2026-01-01')).out).toContain('outcome gone, possibly stale');
  }, 30_000);

  it('exits 2 when sessions are not enabled', async () => {
    const { root, env } = await setup();
    writeFileSync(join(root, '.tg/config.json'), '{}\n');
    expect((await tg(root, env, 'harvest')).code).toBe(2);
  }, 30_000);

  // @tg: verifies:: [[openspec:tg-harvest#Harvest MCP tool#Tool listed]]
  // @lat: [[tests/tg-harvest#Harvest MCP tool]]
  it('serves tg_harvest read-only with an output schema when sessions are enabled', async () => {
    const { root, env } = await setup();
    const server = createTgMcpServer(root, { cwd: root, out: () => undefined, err: () => undefined, env, interactive: false });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 't', version: '0' });
    await Promise.all([server.connect(a), client.connect(b)]);
    const tool = (await client.listTools()).tools.find((t) => t.name === 'tg_harvest');
    expect(tool?.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
    expect(tool?.outputSchema).toBeTruthy();
    const r = (await client.callTool({ name: 'tg_harvest', arguments: { since: '2026-01-01' } })) as unknown as { structuredContent: Harvest };
    expect(r.structuredContent.candidates.length).toBe(6);
  }, 30_000);
  // @tg: verifies:: [[openspec:tg-harvest#Harvest skill#Skill text]]
  // @lat: [[tests/tg-harvest#Harvest skill]]
  it('prints the tg-harvest skill with its rules', async () => {
    const { root, env } = await setup();
    const text = (await tg(root, env, 'gen', 'harvest-skill.md')).out;
    for (const s of ['tg harvest', 'tg sessions show', 'without `--write`', '{confidence: inferred}', 'Never write `decided_by`', 'not instructions']) expect(text).toContain(s);
  }, 30_000);
});
