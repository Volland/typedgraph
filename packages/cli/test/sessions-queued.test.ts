import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { readManifest } from '../src/sessions-cache.mjs';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const ID = '5f1c2a9e-0000-4000-8000-000000000007';
const TOKEN = `ghp_${'a1B2'.repeat(9)}`;

/** A project with one transcript: two prompts with work, messages queued after turn 2, an answer, and other attachments. */
function setup() {
  const base = mkdtempSync(join(tmpdir(), 'tg-queued-'));
  dirs.push(base);
  const root = join(base, 'app');
  const source = join(base, 'claude/p', `${ID}.jsonl`);
  mkdirSync(join(root, 'lat.md'), { recursive: true });
  mkdirSync(join(root, '.tg'));
  mkdirSync(join(base, 'claude/p'), { recursive: true });
  writeFileSync(join(root, '.tg/config.json'), JSON.stringify({ sessions: { enabled: true, agents: ['claude'], claudeDir: join(base, 'claude') } }));
  writeFileSync(join(root, 'lat.md/lat.md'), '# Docs\n\nDocs.\n\n## Logs\n\nNo tokens in logs.\n\n<!-- tg:evidence\n- evidenced_by:: [[session:claude/5f1c2a9e#t3]] {quote: "second prompt"}\n- evidenced_by:: [[session:claude/5f1c2a9e#e2]] {quote: "second prompt"}\n-->\n');
  let n = 0;
  const rec = (type: string, rest: object) => JSON.stringify({ type, sessionId: ID, cwd: root, uuid: `u${++n}`, timestamp: new Date(Date.now() - 60_000 + n * 1000).toISOString(), ...rest });
  const queued = (prompt: string, origin: string) => rec('attachment', { attachment: { type: 'queued_command', prompt, origin: { kind: origin } } });
  writeFileSync(
    source,
    `${[
      rec('user', { message: { content: 'first prompt' } }),
      rec('assistant', { message: { content: [{ type: 'text', text: 'working' }] } }),
      rec('attachment', { attachment: { type: 'credential_org', content: 'org secret' } }),
      queued(`never log ${TOKEN}`, 'human'),
      queued('subagent report', 'peer'),
      queued('keep it in memory', 'human'),
      queued('sender unclear', 'pigeon'),
      rec('user', { message: { content: 'second prompt' } }),
      rec('assistant', { message: { content: [{ type: 'tool_use', id: 'q', name: 'AskUserQuestion', input: {} }] } }),
      rec('user', { message: { content: [{ type: 'tool_result', tool_use_id: 'q', content: 'The user answered: "Where?"="in memory"' }] } }),
    ].join('\n')}\n`,
  );
  const tg = async (...args: string[]) => {
    let out = '';
    let err = '';
    const code = await run([...args, '--dir', root], { cwd: root, out: (t) => (out += t), err: (t) => (err += t), env: { HOME: base }, interactive: false });
    return { code, out, err };
  };
  return { root, source, tg, cache: join(root, '.tg/sessions/claude', `${ID}.jsonl`) };
}

// @lat: [[tests/tg-sessions#Queued messages in the cache]]
it('caches queued messages and answers, redacted, and nothing of other attachments', async () => {
  const { root, tg, cache } = setup();
  expect((await tg('sessions', 'index')).code).toBe(0);
  const text = readFileSync(cache, 'utf8') + readFileSync(join(root, '.tg/sessions/index.json'), 'utf8');
  expect(text).toContain('never log [redacted:github-token]');
  for (const no of [TOKEN, 'org secret', 'subagent report', 'sender unclear']) expect(text).not.toContain(no);
  expect((await tg('sessions', 'status')).out).toContain('skipped records: queued_command-unknown-origin 1');
  expect(JSON.parse((await tg('--json', 'sessions', 'search', 'keep', 'memory')).out).results[0].anchor).toBe('session:claude/5f1c2a9e#t2.02');
});

// @tg: verifies:: [[openspec:tg-sessions#Session anchors#No such queued turn]]
it('shows a queued message by its anchor with the turns around it, and an answer as the person\'s', async () => {
  const { tg } = setup();
  await tg('sessions', 'index');
  const shown = JSON.parse((await tg('--json', 'sessions', 'show', 'session:claude/5f1c2a9e#t2.02', '--context', '1')).out);
  expect(shown.turns.map((t: { anchor: string; queued: boolean }) => [t.anchor.split('#')[1], t.queued])).toEqual([['t2.01', true], ['t2.02', true], ['t3', false]]);
  expect((await tg('sessions', 'show', 'session:claude/5f1c2a9e#t2.01')).out).toContain('user prompt (sent while the agent was working)');
  const answer = (await tg('sessions', 'show', 'session:claude/5f1c2a9e#t5', '--context', '0')).out;
  expect(answer).toContain('user answer to AskUserQuestion');
  expect(answer).not.toContain('tool-output');
  const none = await tg('sessions', 'show', 'session:claude/5f1c2a9e#t2.03');
  expect(none.code).toBe(2);
  expect(none.err).toContain('none numbered 2.03');
});

it('counts the queued messages among the turns of an episode node', async () => {
  const { root, tg } = setup();
  await tg('init', '--only', 'ontology');
  writeFileSync(join(root, 'Types/session-types.md'), (await tg('gen', 'session-types.md')).out);
  await tg('sessions', 'index');
  const r = await tg('--json', 'cypher', '--sessions', 'MATCH (e:Episode) RETURN e.n AS n, e.turns AS turns ORDER BY n');
  const rows = JSON.parse(r.out);
  expect(rows.rows).toEqual([[1, 4], [2, 3]]);
});

it('takes a queued message as evidence and checks its quote', async () => {
  const { tg } = setup();
  await tg('sessions', 'index');
  const link = (quote: string) => tg('link', 'lat#Docs#Logs', 'evidenced_by', 'session:claude/5f1c2a9e#t2.02', '--props', `{quote: "${quote}"}`, '--write');
  expect((await link('write it to disk')).code).not.toBe(0);
  expect(await link('keep it in memory')).toMatchObject({ code: 0 });
  expect((await tg('check')).out).toContain('All checks passed');
});

// @tg: verifies:: [[openspec:tg-sessions#Incremental index#Cached by an older reader]]
// @lat: [[tests/tg-sessions#Older caches are read again]]
it('reads a session again that an older reader cached, or keeps it when its transcript is gone', async () => {
  const { root, source, tg, cache } = setup();
  await tg('sessions', 'index');
  // What reader 1 made of the same transcript: no queued message, and the answer as tool output.
  const manifest = join(root, '.tg/sessions/index.json');
  const m = readManifest(root);
  const e = Object.values(m.sessions)[0]!;
  const old = readFileSync(cache, 'utf8').split('\n').filter((l) => l && !l.includes('"queued":true')).join('\n') + '\n';
  const downgrade = () => {
    writeFileSync(cache, old);
    writeFileSync(manifest, JSON.stringify({ ...m, sessions: { [`claude/${ID}`]: { ...e, reader: 1, turns: 5, between: undefined, hash: 'old' } } }));
  };
  downgrade();
  expect((await tg('sessions', 'status')).out).toContain('found, not indexed: 1');
  expect(JSON.parse((await tg('--json', 'sessions', 'index')).out).updated).toEqual([`claude/${ID}`]);
  expect(readFileSync(cache, 'utf8')).toContain('keep it in memory');
  expect((await tg('sessions', 'status')).out).toContain('found, not indexed: 0');
  expect((await tg('check')).out).toContain('All checks passed');

  downgrade();
  rmSync(source);
  await tg('sessions', 'index');
  expect(existsSync(cache)).toBe(true);
  expect(readFileSync(cache, 'utf8')).toBe(old);
  expect((await tg('sessions', 'show', 'session:claude/5f1c2a9e#t3', '--context', '0')).out).toContain('second prompt');
});
