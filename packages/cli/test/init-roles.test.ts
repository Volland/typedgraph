import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { run, type Io } from '../src/cli.mjs';
import '../src/commands/index.mjs';

const CONFIG = '.tg/config.json';
const AGENT = (name: string) => `.claude/agents/tg-${name}.md`;
const ALL = ['reviewer', 'security', 'qa'];

function write(dir: string, files: Record<string, string>): string {
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}
const project = (files: Record<string, string> = {}) => write(mkdtempSync(join(tmpdir(), 'tg-init-roles-')), files);
const read = (dir: string, rel: string) => readFileSync(join(dir, rel), 'utf8');
const roles = (dir: string) => (JSON.parse(read(dir, CONFIG)) as { roles?: Record<string, { purpose: string }> }).roles;

/** Run tg; with `pick`, as a person at a terminal who ticks these ids per checklist title and keeps the rest. */
async function tg(cwd: string, args: string[], pick?: Record<string, string[]>) {
  let out = '';
  const shown: Record<string, { id: string; checked: boolean }[]> = {};
  const io: Io = { cwd, out: (t) => (out += t), err: (t) => (out += t), env: {}, interactive: !!pick, stdin: () => '' };
  if (pick) {
    io.choose = async (title, items) => {
      shown[title] = items.map(({ id, checked }) => ({ id, checked }));
      return pick[title] ?? items.filter((i) => i.checked).map((i) => i.id);
    };
    io.select = async (_, items) => items[0]!.id;
    io.ask = async () => '';
  }
  return { code: await run(args, io), out, shown };
}

// @lat: [[tests/tg-agent#Default roles#New project]]
// @tg: verifies:: [[openspec:tg-agent-integration#Default roles#New project]] {level: integration}
it('declares the default roles with an agent each, and the ontology check passes at once', async () => {
  const dir = project();
  expect((await tg(dir, ['init', '--agent', 'claude'])).code).toBe(0);
  expect(Object.keys(roles(dir)!)).toEqual(ALL);
  for (const name of ALL) expect(read(dir, AGENT(name))).toContain(`mcp__tg-${name}__*`);
  const check = await tg(dir, ['ontology', 'check']);
  expect([check.code, check.out]).toEqual([0, expect.stringContaining('agree')]);
  expect((await tg(dir, ['check'])).code).toBe(0);
  expect((await tg(dir, ['role', 'list'])).code).toBe(0);
  // The file is the one `tg role agent` prints, so that command can refresh it later.
  expect((await tg(dir, ['role', 'agent', 'qa'])).out.startsWith(read(dir, AGENT('qa')))).toBe(true);
  expect((await tg(dir, ['init', '--agent', 'claude'])).out).toContain('nothing to change');
});

// @lat: [[tests/tg-agent#Default roles#Roles see typed intent]]
// @tg: verifies:: [[openspec:tg-agent-integration#Default roles#New project]] {level: integration}
it('shows each role the intent its job needs', async () => {
  const dir = project({
    'lat.md/lat.md': '# Index\n\nAll.\n\n- [[rules]]\n- [[needs]]\n- [[picks]]\n',
    'lat.md/rules.md': '---\ntype: Constraint\n---\n# Rules\n\nRules.\n\n## Limit\n\nOne hour.\n\n- constrains:: [[picks#Tokens]]\n',
    'lat.md/needs.md': '---\ntype: Requirement\n---\n# Needs\n\nNeeds.\n\n## Login\n\nUsers log in.\n',
    'lat.md/picks.md': '---\ntype: Decision\n---\n# Picks\n\nPicks.\n\n## Tokens\n\nShort.\n\n## Cache\n\nSmall.\n',
    'openspec/specs/auth/spec.md': '## Requirements\n\n### Requirement: Secrets\nThe system SHALL NOT log secrets.\n\n#### Scenario: Login fails\n- **WHEN** it fails\n- **THEN** no password is logged\n',
  });
  await tg(dir, ['init', '--agent', 'claude']);
  const sees = async (name: string) => (JSON.parse((await tg(dir, ['role', 'show', name, '--json'])).out) as { visible: { id: string }[] }).visible.map((v) => v.id).join('\n');
  const [reviewer, security, qa] = [await sees('reviewer'), await sees('security'), await sees('qa')];
  for (const s of [reviewer, security]) {
    expect(s).toContain('#Limit');
    expect(s).toContain('#Tokens');
    expect(s).not.toContain('#Cache');
  }
  expect(security).toContain('auth#Secrets');
  expect(reviewer).not.toContain('auth#Secrets');
  expect(qa).toContain('#Login');
  expect(qa).toContain('Login fails');
  expect(qa).not.toContain('#Limit');
});

// @lat: [[tests/tg-agent#Default roles#Own roles kept]]
// @tg: verifies:: [[openspec:tg-agent-integration#Default roles#Own roles kept]] {level: integration}
it('adds nothing unasked to a project with roles, and never changes a declared one', async () => {
  const mine = { purpose: 'Mine', select: ['MATCH (c:Concept) RETURN c'] };
  const text = `${JSON.stringify({ sessions: { enabled: true }, roles: { reviewer: mine } }, null, 2)}\n`;
  const dir = project({ [CONFIG]: text });
  await tg(dir, ['init', '--agent', 'claude']);
  expect(read(dir, CONFIG)).toBe(text);
  expect(existsSync(join(dir, AGENT('reviewer')))).toBe(false);

  await tg(dir, ['init', '--agent', 'claude', '--roles', 'reviewer,qa']);
  expect(roles(dir)!.reviewer).toEqual(mine);
  expect(Object.keys(roles(dir)!)).toEqual(['reviewer', 'qa']);
  expect((JSON.parse(read(dir, CONFIG)) as { sessions: unknown }).sessions).toEqual({ enabled: true });
  expect(read(dir, AGENT('reviewer'))).toContain('description: Mine');

  const none = project({ [CONFIG]: '{ "roles": {} }\n' });
  await tg(none, ['init', '--agent', 'claude']);
  expect(roles(none)).toEqual({});
});

// @lat: [[tests/tg-agent#Default roles#Roles checklist]]
// @tg: verifies:: [[openspec:tg-agent-integration#Default roles#Roles checklist]] {level: integration}
it('offers the default roles as a checklist, ticked only while the project has no roles', async () => {
  const title = 'Roles for agents to add';
  const dir = project();
  const first = await tg(dir, ['init', '--agent', 'claude'], { [title]: ['qa'] });
  expect(first.shown[title]).toEqual(ALL.map((id) => ({ id, checked: true })));
  expect(Object.keys(roles(dir)!)).toEqual(['qa']);
  const second = await tg(dir, ['init', '--agent', 'claude'], {});
  expect(second.shown[title]).toEqual(['reviewer', 'security'].map((id) => ({ id, checked: false })));
  expect(Object.keys(roles(dir)!)).toEqual(['qa']);
});

// @lat: [[tests/tg-agent#Default roles#Left out]]
// @tg: verifies:: [[openspec:tg-agent-integration#Default roles#Left out]] {level: integration}
it('writes no role with none, --skip roles or no ontology, and rejects an unknown one', async () => {
  for (const args of [['--roles', 'none'], ['--skip', 'roles'], ['--only', 'skills,roles'], ['--dry-run']]) {
    const dir = project();
    expect((await tg(dir, ['init', '--agent', 'claude', ...args])).code).toBe(0);
    expect(existsSync(join(dir, CONFIG))).toBe(false);
    expect(existsSync(join(dir, '.claude/agents'))).toBe(false);
  }
  const asked = await tg(project(), ['init', '--agent', 'claude', '--only', 'roles', '--roles', 'qa']);
  expect(asked.out).toContain('tg init --only ontology,roles');
  expect(asked.out).not.toContain('already set up');
  const bad = await tg(project(), ['init', '--roles', 'nobody']);
  expect(bad.code).toBe(2);
  expect(bad.out).toContain('unknown role "nobody"');
  const codex = project();
  await tg(codex, ['init', '--agent', 'codex']);
  expect(Object.keys(roles(codex)!)).toEqual(ALL);
  expect(existsSync(join(codex, '.claude'))).toBe(false);
});

// @lat: [[tests/tg-agent#Default roles#Files of the project kept]]
// @tg: verifies:: [[openspec:tg-agent-integration#Default roles#Files of the project kept]] {level: integration}
it('keeps an edited agent file and a config it cannot read', async () => {
  const dir = project({ [AGENT('qa')]: 'mine\n' });
  const r = await tg(dir, ['init', '--agent', 'claude']);
  expect(read(dir, AGENT('qa'))).toBe('mine\n');
  expect(r.out).toContain(`${AGENT('qa')} was not written by tg`);
  const broken = project({ [CONFIG]: '{ nope' });
  const b = await tg(broken, ['init', '--agent', 'claude', '--roles', 'qa']);
  expect(read(broken, CONFIG)).toBe('{ nope');
  expect(existsSync(join(broken, AGENT('qa')))).toBe(false);
  expect(b.out).toContain('no roles were added');
});
