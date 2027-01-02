import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseEdges } from '@typedgraph/core';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { claudeSlug } from '../src/sessions-cache.mjs';
import { latCheck } from './support/lat.js';

const FIXTURES = join(__dirname, '../../core/test/fixtures/sessions');
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function tg(cwd: string, env: Record<string, string>, ...args: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (err += t), env, interactive: false });
  return { code, out, err };
}

const DECISIONS = (evidence: string) => `---
type: Decision
---
# Decisions

Choices we made.

## Keep refresh tokens in memory

Refresh tokens live in process memory, never on disk.

${evidence}
`;

const BLOCK = `<!-- tg:evidence
- evidenced_by:: [[session:claude/5f1c2a9e#t11]] {quote: "keep them in memory", at: 2026-12-10}
-->`;

/** A project with the code and session ontologies, a decisions file, and optionally the fixture sessions cached. */
async function setup(opts: { evidence?: string; cached?: boolean } = {}) {
  const base = mkdtempSync(join(tmpdir(), 'tg-evidence-'));
  dirs.push(base);
  const root = join(base, 'work/app');
  const home = join(base, 'home');
  const env = { HOME: home };
  mkdirSync(join(root, 'lat.md'), { recursive: true });
  writeFileSync(join(root, 'lat.md/lat.md'), '- [[decisions]] — Decision sections\n');
  writeFileSync(join(root, 'lat.md/decisions.md'), DECISIONS(opts.evidence ?? BLOCK));
  mkdirSync(join(root, '.tg'), { recursive: true });
  writeFileSync(join(root, '.tg/config.json'), '{"sessions": {"enabled": true, "agents": ["claude"]}}\n');
  await tg(root, env, 'init', '--only', 'ontology');
  writeFileSync(join(root, 'Types/session-types.md'), (await tg(root, env, 'gen', 'session-types.md')).out);
  if (opts.cached) {
    const dir = join(home, '.claude/projects', claudeSlug(root));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'basic.jsonl'), readFileSync(join(FIXTURES, 'claude/basic.jsonl'), 'utf8').replaceAll('/work/app', root));
    await tg(root, env, 'sessions', 'index');
  }
  return { root, env };
}

describe('evidence blocks', () => {
  // @lat: [[tests/tg-sessions#Evidence block]]
  it('reads edge lines only from tg:evidence comments', () => {
    const text = `# A\n\nText.\n\n<!--\n- motivated_by:: [[b]]\n-->\n\n${BLOCK}\n`;
    const edges = parseEdges(text).edges;
    expect(edges.map((e) => [e.type, e.target, e.evidence])).toEqual([['evidenced_by', 'session:claude/5f1c2a9e', true]]);
    expect(edges[0]!.props).toEqual({ quote: 'keep them in memory', at: '2026-12-10' });
  });

  // @tg: verifies:: [[openspec:tg-sessions#Evidence block#Evidence read as edges]]
  it('reads an evidence block as evidenced_by edges with their properties', async () => {
    const { root, env } = await setup();
    const r = await tg(root, env, '--json', 'cypher', 'MATCH (d)-[r:evidenced_by]->(s) RETURN d.title AS title, r.quote AS quote, labels(s) AS labels');
    expect(r.code).toBe(0);
    expect(r.out).toContain('Keep refresh tokens in memory');
    expect(r.out).toContain('keep them in memory');
    expect(r.out).toContain('SessionRef');
  });

  // @tg: verifies:: [[openspec:tg-sessions#Missing evidence is info#Teammate without the transcript]]
  // @tg: verifies:: [[openspec:tg-sessions#Evidence block#lat check unaffected]]
  // @lat: [[tests/tg-sessions#Uncached anchor is info]]
  it('passes tg check with info when the cited session is not cached here, and shows the quote', async () => {
    const { root, env } = await setup();
    const r = await tg(root, env, '--json', 'check');
    const out = JSON.parse(r.out);
    expect(r.code).toBe(0);
    expect(out.findings).toEqual([]);
    expect(out.info).toHaveLength(1);
    expect(out.info[0].message).toContain('session:claude/5f1c2a9e#t11');
    expect((await tg(root, env, 'section', 'decisions#Keep refresh tokens in memory')).out).toContain('keep them in memory');
  });

  it('warns about a turn past the end of a cached session', async () => {
    const { root, env } = await setup({ cached: true, evidence: BLOCK.replace('#t11', '#t999') });
    const out = JSON.parse((await tg(root, env, '--json', 'check')).out);
    expect(out.findings).toEqual([]);
    expect(out.warnings.some((w: { message: string }) => /has \d+ turns/.test(w.message))).toBe(true);
  });

  // @tg: verifies:: [[openspec:tg-sessions#Evidence block#Session link in prose]]
  // @lat: [[tests/tg-sessions#Session link in prose]]
  it('reports a session link outside an evidence block', async () => {
    const { root, env } = await setup({ evidence: 'As said in [[session:claude/5f1c2a9e#t11]].' });
    const r = await tg(root, env, 'check');
    expect(r.code).toBe(1);
    expect(r.out).toContain('tg:evidence');
  });

  // @tg: verifies:: [[openspec:tg-sessions#Evidence block#Quote missing]]
  it('reports an evidence line without a quote', async () => {
    const { root, env } = await setup({ evidence: '<!-- tg:evidence\n- evidenced_by:: [[session:claude/5f1c2a9e#t11]] {at: 2026-12-10}\n-->' });
    const r = await tg(root, env, 'check');
    expect(r.code).toBe(1);
    expect(r.out).toContain('has no quote');
  });

  // @tg: verifies:: [[openspec:tg-sessions#Session nodes in the graph#Episodes that touched a file]]
  // @tg: verifies:: [[openspec:tg-sessions#Session nodes in the graph#Without the flag]]
  // @lat: [[tests/tg-sessions#Session nodes on request]]
  it('adds sessions and episodes to the graph only with --sessions', async () => {
    const { root, env } = await setup({ cached: true });
    mkdirSync(join(root, 'src/auth'), { recursive: true });
    writeFileSync(join(root, 'src/auth/token.ts'), `// ${'@' + 'tg:'} [[decisions#Keep refresh tokens in memory]]\nexport const token = 1;\n`);
    const without = await tg(root, env, '--json', 'cypher', 'MATCH (e:Episode) RETURN count(e) AS n');
    expect(JSON.parse(without.out).rows).toEqual([[0]]);
    const touched = await tg(root, env, '--json', 'cypher', '--sessions', "MATCH (e:Episode)-[:touched]->(f:CodeFile {path: 'src/auth/token.ts'}) RETURN e.prompt AS prompt");
    expect(touched.code).toBe(0);
    expect(touched.out).toContain('make refresh tokens rotate');
    const ev = await tg(root, env, '--json', 'cypher', '--sessions', 'MATCH (d)-[r:evidenced_by]->(e:Episode)-[:episode_of]->(s:Session) RETURN r.turn AS turn, s.agent AS agent');
    expect(JSON.parse(ev.out).rows).toEqual([[11, 'claude']]);
  });

  // @tg: verifies:: [[openspec:tg-sessions#Evidence writes#Record routes evidence]]
  it('writes the evidence of tg record into a block', async () => {
    const { root, env } = await setup({ cached: true, evidence: '' });
    const r = await tg(root, env, 'record', 'Decision', '--title', 'Leave the schema to the platform team', '--summary', 'Migrations are owned by the platform team; agents do not edit the schema.', '--edge', 'evidenced_by:: [[session:claude/5f1c2a9e#t20]] {quote: "migrations are owned by the platform team", at: 2026-12-10}', '--write');
    expect(r.err).toBe('');
    expect(r.code).toBe(0);
    const text = readFileSync(join(root, 'lat.md/decisions.md'), 'utf8');
    expect(text).toMatch(/## Leave the schema to the platform team\n\nMigrations are owned[^\n]*\n\n<!-- tg:evidence\n- evidenced_by:: \[\[session:claude\/5f1c2a9e#t20\]\][^\n]*\n-->/);
    expect((await tg(root, env, 'check')).code).toBe(0);
  });

  // @tg: verifies:: [[openspec:tg-sessions#Evidence writes#Evidence added to an existing decision]]
  it('adds evidence to an existing section with tg link', async () => {
    const { root, env } = await setup({ cached: true, evidence: '' });
    const r = await tg(root, env, 'link', 'decisions#Keep refresh tokens in memory', 'evidenced_by', 'session:claude/5f1c2a9e#t11', '--props', '{quote: "keep them in memory"}', '--write');
    expect(r.err).toBe('');
    expect(readFileSync(join(root, 'lat.md/decisions.md'), 'utf8')).toContain('never on disk.\n\n<!-- tg:evidence\n- evidenced_by:: [[session:claude/5f1c2a9e#t11]] {quote: "keep them in memory"}\n-->\n');
    const again = await tg(root, env, 'link', 'decisions#Keep refresh tokens in memory', 'evidenced_by', 'session:claude/5f1c2a9e#t1', '--props', '{quote: "make refresh tokens rotate"}', '--write');
    expect(again.code).toBe(0);
    expect(readFileSync(join(root, 'lat.md/decisions.md'), 'utf8')).toContain('{quote: "keep them in memory"}\n- evidenced_by:: [[session:claude/5f1c2a9e#t1]] {quote: "make refresh tokens rotate"}\n-->');
  });

  // @tg: verifies:: [[openspec:tg-write#Unlink evidence#Last evidence of a section]], verifies:: [[openspec:tg-write#Unlink evidence#One of two quotes]]
  // @lat: [[tests/tg-write#Drawings and code sources#Unlink evidence]]
  it('removes evidence with tg unlink, and the block with its last line', async () => {
    const { root, env } = await setup({ cached: true, evidence: '' });
    const file = join(root, 'lat.md/decisions.md');
    const text = () => readFileSync(file, 'utf8');
    const edge = (command: string, turn: string, ...rest: string[]) => tg(root, env, command, 'decisions#Keep refresh tokens in memory', 'evidenced_by', `session:claude/5f1c2a9e#${turn}`, ...rest, '--write');
    const before = text();
    await edge('link', 't11', '--props', '{quote: "keep them in memory"}');
    const one = text();
    await edge('link', 't1', '--props', '{quote: "make refresh tokens rotate"}');

    const first = await edge('unlink', 't1');
    expect(first).toMatchObject({ code: 0, err: '' });
    expect(text()).toBe(one);
    expect(await edge('unlink', 't11', '--props', '{quote: "other words"}')).toMatchObject({ code: 2, err: expect.stringContaining('keep them in memory') });
    expect(text()).toBe(one);
    expect((await edge('unlink', 't11')).code).toBe(0);
    expect(text()).toBe(before);

    // A note of a person in the block keeps the block.
    writeFileSync(file, one.replace('<!-- tg:evidence\n', '<!-- tg:evidence\nfrom the review\n'));
    expect((await edge('unlink', 't11')).code).toBe(0);
    expect(text()).toContain('<!-- tg:evidence\nfrom the review\n-->');
  });

  // @lat: [[tests/tg-sessions#Plain edges stay out of the evidence block]]
  it('writes a plain edge after the leading paragraph, not inside the evidence block', async () => {
    const { root, env } = await setup({ evidence: `${BLOCK}\n\n## Cache tokens in Redis\n\nAn earlier choice.` });
    const r = await tg(root, env, 'link', 'decisions#Keep refresh tokens in memory', 'supersedes', 'decisions#Cache tokens in Redis', '--write');
    expect(r.err).toBe('');
    expect(readFileSync(join(root, 'lat.md/decisions.md'), 'utf8')).toContain(
      'never on disk.\n\n- supersedes:: [[decisions#Cache tokens in Redis]]\n\n<!-- tg:evidence\n- evidenced_by:: [[session:claude/5f1c2a9e#t11]] {quote: "keep them in memory", at: 2026-12-10}\n-->',
    );
    const graph = await tg(root, env, '--json', 'cypher', 'MATCH (a)-[:supersedes]->(b) RETURN a.title AS a, b.title AS b');
    expect(graph.out).toContain('Cache tokens in Redis');
  });

  // @tg: verifies:: [[openspec:tg-sessions#Evidence writes#Invented quote]]
  // @lat: [[tests/tg-sessions#Quote verified on write]]
  it('refuses a quote the cited turn does not hold, or one holding a redaction marker', async () => {
    const { root, env } = await setup({ cached: true, evidence: '' });
    const before = readFileSync(join(root, 'lat.md/decisions.md'), 'utf8');
    const r = await tg(root, env, 'link', 'decisions#Keep refresh tokens in memory', 'evidenced_by', 'session:claude/5f1c2a9e#t11', '--props', '{quote: "use redis for tokens"}', '--write');
    expect(r.code).toBe(2);
    expect(r.err).toContain('session:claude/5f1c2a9e#t11');
    const red = await tg(root, env, 'link', 'decisions#Keep refresh tokens in memory', 'evidenced_by', 'session:claude/5f1c2a9e#t11', '--props', '{quote: "token [redacted:github-token]"}', '--write');
    expect(red.code).toBe(2);
    expect(red.err).toContain('redaction marker');
    expect(readFileSync(join(root, 'lat.md/decisions.md'), 'utf8')).toBe(before);
  });

  // @tg: verifies:: [[openspec:tg-sessions#Session ontology template#Evidence checked against the ontology]]
  it('checks evidence edges against the session ontology', async () => {
    const { root, env } = await setup();
    writeFileSync(join(root, 'lat.md/tests.md'), `---\ntype: Scenario\n---\n# Tests\n\nTest specs.\n\n## Login\n\nIt logs in.\n\n${BLOCK}\n`);
    writeFileSync(join(root, 'lat.md/lat.md'), '- [[decisions]] — Decision sections\n- [[tests]] — Scenario sections\n');
    const ok = await tg(root, env, '--json', 'ontology', 'check');
    const findings = JSON.parse(ok.out).findings as { message: string; file: string }[];
    expect(findings.filter((f) => f.file.endsWith('decisions.md'))).toEqual([]);
    expect(findings.some((f) => f.file.endsWith('tests.md') && /evidenced_by/.test(f.message) && /Scenario/.test(f.message))).toBe(true);
  });
  it('leaves lat check passing on a section with an evidence block', async () => {
    const { root } = await setup();
    const lat = latCheck(root);
    expect(lat.status, lat.out).toBe(0);
  });
});
