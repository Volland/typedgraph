import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { withoutTgComments } from '@typedgraph/core';
import { afterEach, expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';

const BASE: Record<string, string> = {
  'lat.md/lat.md': '# Project\n\nDocs.\n\n- [[decisions]] — decisions\n',
  'lat.md/decisions.md': '# Decisions\n\nIndex.\n\n## Plain\n\nNothing.\n',
  'Types/types.md': '---\nschemas:\n  Decision: {}\n  Requirement: {}\nedgeTypes:\n  motivated_by: {}\n---\n# Types\n',
};
const SPEC = '# auth Specification\n\n## Purpose\n\nSigns people in and keeps them signed in for a while.\n\n## Requirements\n\n### Requirement: Session limit\nThe system SHALL end sessions.\n\n#### Scenario: Old session\n- **WHEN** a session is old\n- **THEN** it ends\n';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-comment-edges-'));
  dirs.push(dir);
  for (const [rel, text] of Object.entries({ ...BASE, ...files })) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}

async function tg(cwd: string, ...args: string[]) {
  let out = '';
  let err = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (err += t), env: {}, interactive: false });
  return { code, out, err };
}

const rows = async (dir: string, query: string) => (JSON.parse((await tg(dir, 'cypher', '--json', query)).out) as { rows: unknown[][] }).rows;
const decisions = (body: string) => ({ 'lat.md/decisions.md': `---\ntype: Decision\n---\n# Decisions\n\nIndex.\n\n${body}` });

// Built here so the scanner does not read the samples below as annotations of this file.
const TG = ['@', 'tg:'].join('');

// @tg: verifies:: [[openspec:edge-parsing#Edges in tg comments#Hidden edge in an element]] {level: integration}
// @lat: [[tests/edge-parsing#Hidden edge in an element]]
it('starts a hidden edge at the element, section or note around it', async () => {
  const rule = (to: string) => `<rule id="lockout">\n\n<!-- ${TG} motivated_by:: [[${to}]] {since: "2.3"} -->\n\nLock it.\n\n</rule>\n`;
  const dir = project({
    '.tg/config.json': '{"notes": ["docs"]}',
    'docs/guide.md': '# Guide\n\nStart here.\n',
    ...decisions(`## A\n\n<!-- ${TG} motivated_by:: [[decisions#B]] -->\n\n${rule('decisions#B')}\n## B\n\nB.\n`),
    'docs/other.md': `<!-- ${TG} motivated_by:: [[guide]] -->\n# Other\n`,
    'openspec/specs/auth/spec.md': SPEC.replace('The system SHALL end sessions.\n', `The system SHALL end sessions.\n\n${rule('decisions#A')}`),
  });
  expect((await rows(dir, 'MATCH (a)-[r:motivated_by]->(b) RETURN a.path, b.title, r.since ORDER BY a.path')).map((r) => r.slice(0, 3))).toEqual([
    ['docs/other.md', 'guide', null],
    ['lat.md/decisions#Decisions#A', 'B', null],
    ['lat.md/decisions#^lockout', 'B', '2.3'],
    ['openspec:auth#^lockout', 'A', '2.3'],
  ]);
});

// @tg: verifies:: [[openspec:edge-parsing#Edges in tg comments#Hidden link to nothing]] {level: integration}
// @lat: [[tests/edge-parsing#Hidden link to nothing]]
it('reports a hidden edge to a missing section', async () => {
  const r = await tg(project(decisions(`## A\n\nText.\n\n<!-- ${TG} motivated_by:: [[decisions#Gone]] -->\n`)), 'check');
  expect(r.code).toBe(1);
  expect(r.out + r.err).toMatch(/lat\.md\/decisions\.md:12.*decisions#Gone/);
});

// @tg: verifies:: [[openspec:edge-parsing#Edges in tg comments#Comment in a requirement]] {level: integration}
// @lat: [[tests/edge-parsing#Comment in a requirement]]
it('keeps a hidden edge out of the text of requirements and elements', async () => {
  const body = (edge: string) => `The system SHALL end sessions.\n\n<rule id="lockout">\n\n${edge}\n\nLock it.\n\n</rule>\n`;
  const edge = `<!-- ${TG} motivated_by:: [[decisions#Plain]] -->`;
  const spec = (text: string) => ({ 'openspec/specs/auth/spec.md': SPEC.replace('The system SHALL end sessions.\n', text) });
  const query = 'MATCH (r:Requirement) RETURN r.title, r.text ORDER BY r.title';
  const plain = await rows(project(spec(body(''))), query);
  const texts = await rows(project(spec(`${edge}\n${body(edge)}`)), query);
  expect(JSON.stringify(texts)).not.toContain('<!--');
  expect(texts.map((r) => String(r[1]).replace(/\s+/g, ' '))).toEqual(plain.map((r) => String(r[1]).replace(/\s+/g, ' ')));
  expect(withoutTgComments(`a\n${edge} b\nc\n`)).toBe('a\nb\nc\n');
  // Inline code of three backticks at the start of a line opens no fence, so the comment below it is still found.
  expect(withoutTgComments(`\`\`\`x\`\`\` is code\n${edge}\nc\n`)).toBe('```x``` is code\n\nc\n');
});
