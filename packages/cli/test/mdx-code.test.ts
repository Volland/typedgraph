import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { run, type Io } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { servedRole } from '../src/role-scope.mjs';

const AT = '@' + 'tg:';
const TYPES = `---
schemas:
  Guide: {}
  Requirement: {}
edgeTypes:
  links_to: {}
  contradicts: {}
  implements: {from: [CodeFile, CodeSymbol], to: Requirement, properties: {since: text}}
---
# Types
`;
const PAGE = `# Login

How to get in.

{/* ${AT} implements:: [[reqs#Lockout]] {since: "2.3"} */}

## Sign in

Text.

<Form id="form">
  {/* ${AT} implements:: [[reqs#Speed]] */}
</Form>
`;
const note = (text: string) => `---\ntype: Guide\n---\n${text}`;
const SITE: Record<string, string> = {
  'lat.md/lat.md': '# Project\n\nDocs.\n\n- [[reqs]] — what must hold\n',
  'lat.md/reqs.md': '---\ntype: Requirement\n---\n# Reqs\n\nWhat must hold.\n\n## Lockout\n\nLock.\n\n## Speed\n\nBe fast.\n',
  'Types/types.md': TYPES,
  '.tg/config.json': '{"notes": ["docs/**/*.{md,mdx}"]}',
};

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-mdx-code-'));
  for (const [rel, text] of Object.entries({ ...SITE, ...files })) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}

const tg = (cwd: string, ...args: string[]) => tgAs({}, cwd, ...args);

async function tgAs(extra: Partial<Io>, cwd: string, ...args: string[]) {
  let out = '';
  let err = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (err += t), env: {}, ...extra, interactive: false });
  return { code, out, err };
}

const rows = async (dir: string, query: string) => (JSON.parse((await tg(dir, 'cypher', '--json', '--code', 'annotated', query)).out) as { rows: unknown[][] }).rows;
const EDGES = 'MATCH (a)-[r:implements]->(b) RETURN id(a), id(b), r.since ORDER BY id(a) DESC';
const CONTAINS = "MATCH (a)-[:contains]->(b:CodeSymbol) RETURN id(a), id(b) ORDER BY id(b)";

// @tg: verifies:: [[openspec:code-layer#MDX pages in the code layer#Annotated page]] {level: integration}
// @lat: [[tests/mdx-notes#Annotated MDX file in the graph]]
it('makes code nodes of an annotated page and its parts', async () => {
  const dir = project({ 'web/login.mdx': PAGE, 'docs/a.md': 'See [[web/login.mdx#Login#Sign in]] and [[web/login.mdx#^form]].\n' });
  expect((await tg(dir, 'check')).code).toBe(0);
  expect(await tg(dir, 'ontology', 'check')).toMatchObject({ code: 0 });
  expect(await rows(dir, EDGES)).toEqual([
    ['web/login.mdx#^form', 'lat.md/reqs#Reqs#Speed', null],
    ['web/login.mdx#Login#Sign in', 'lat.md/reqs#Reqs#Lockout', '2.3'],
  ]);
  expect(await rows(dir, CONTAINS)).toEqual([
    ['web/login.mdx', 'web/login.mdx#Login'],
    ['web/login.mdx#Login', 'web/login.mdx#Login#Sign in'],
    ['web/login.mdx', 'web/login.mdx#^form'],
  ]);
  expect((await rows(dir, "MATCH ({path: 'docs/a.md'})-[]->(b) RETURN id(b) ORDER BY id(b)")).flat()).toEqual(['web/login.mdx#Login#Sign in', 'web/login.mdx#^form']);
  writeFileSync(join(dir, 'docs/a.md'), 'See [[web/login.mdx#^gone]].\n');
  const broken = await tg(dir, 'check');
  expect(broken.code).toBe(1);
  expect(broken.out).toContain('gone');
});

// @tg: verifies:: [[openspec:code-layer#MDX pages in the code layer#Annotated note]] {level: integration}
// @lat: [[tests/mdx-notes#Annotated note in the graph]]
it('joins an annotated note with its code node', async () => {
  const dir = project({ 'docs/login.mdx': note(PAGE), 'docs/a.md': 'See [[login#Sign in]] and [[docs/login.mdx#^form]].\n' });
  expect((await tg(dir, 'check')).code).toBe(0);
  expect(await tg(dir, 'ontology', 'check')).toMatchObject({ code: 0 });
  expect(await rows(dir, "MATCH (n) WHERE n.path = 'docs/login.mdx' AND NOT n:CodeSymbol RETURN labels(n), n.type")).toEqual([[['Guide', 'CodeFile'], 'Guide']]);
  expect((await rows(dir, EDGES)).map((r) => r[0]).sort()).toEqual(['docs/login.mdx#Login#Sign in', 'docs/login.mdx#^form']);
  expect(await rows(dir, CONTAINS)).toContainEqual(['docs/login.mdx', 'docs/login.mdx#Login']);
  expect(await rows(dir, "MATCH ({path: 'docs/a.md'})-[]->(b) RETURN DISTINCT id(b)")).toEqual([['docs/login.mdx']]);
  const context = (await tg(dir, 'context', 'docs/login.mdx#Login#Sign in')).out;
  expect(context).toContain('Lockout');
  expect(context).not.toContain('Speed');

  // An edge line is written by the note, which may not implement anything; the file-level comment may.
  writeFileSync(join(dir, 'docs/login.mdx'), note(`{/* ${AT} implements:: [[reqs#Speed]] */}\n\nIntro.\n\n# Login\n\nText.\n\n- implements:: [[reqs#Lockout]]\n`));
  const ontology = await tg(dir, 'ontology', 'check');
  expect(ontology.code).toBe(1);
  expect(ontology.out).toContain('docs/login.mdx:12');
  expect(ontology.out).not.toContain('docs/login.mdx:4');

  // A contradiction the note writes is reported once, as is one from a comment.
  writeFileSync(join(dir, 'docs/login.mdx'), note(`# Login\n\nText.\n\n- -contradicts:: [[reqs#Lockout]] \\{until: "2020-01-01"\\}\n\n{/* ${AT} -contradicts:: [[reqs#Speed]] {until: "2020-01-01"} */}\n`));
  const drift = JSON.parse((await tg(dir, 'drift', '--json')).out) as { findings: { target: string }[] };
  expect(drift.findings.map((f) => f.target).sort()).toEqual(['lat.md/reqs#Reqs#Lockout', 'lat.md/reqs#Reqs#Speed']);
});

// @tg: verifies:: [[openspec:code-layer#MDX pages in the code layer#Annotated note without code]] {level: integration}
// @lat: [[tests/mdx-notes#Comment edge from note or code]]
it('takes the edge of a comment from the code layer, else from the note', async () => {
  const dir = project({ 'docs/login.mdx': note(PAGE) });
  const ends = async (...flags: string[]) => (JSON.parse((await tg(dir, 'cypher', '--json', ...flags, EDGES)).out) as { rows: unknown[][] }).rows;
  const page = 'docs/login.mdx';
  const sources = [`${page}#^form`, `${page}#Login#Sign in`];
  expect((await ends('--code', 'annotated')).map((r) => r[0]).sort()).toEqual(sources.sort());
  expect((await ends('--code', 'off')).map((r) => r[0])).toEqual([page, page]);
  writeFileSync(join(dir, '.tg/config.json'), '{"notes": ["docs/**/*.{md,mdx}"], "code": ["src"]}');
  expect((await ends('--code', 'annotated')).map((r) => r[0])).toEqual([page, page]);
});

// @tg: verifies:: [[openspec:tg-write#Comments in MDX pages#Link and unlink a page section]] {level: integration}
// @lat: [[tests/mdx-notes#Link and unlink in MDX]]
it('writes and removes MDX comments', async () => {
  const plain = note('# Login\n\nText.\n\n## Sign in\n\nText.\n');
  const dir = project({ 'docs/login.mdx': plain });
  const read = () => readFileSync(join(dir, 'docs/login.mdx'), 'utf8');
  const args = ['docs/login.mdx#Login#Sign in', 'implements', 'reqs#Lockout', '--write'];
  expect((await tg(dir, 'link', ...args)).code).toBe(0);
  expect(read()).toBe(plain.replace('## Sign in', `{/* ${AT} implements:: [[reqs#Lockout]] */}\n## Sign in`));
  expect((await tg(dir, 'check')).code).toBe(0);
  expect((await rows(dir, EDGES)).map((r) => r[0])).toEqual(['docs/login.mdx#Login#Sign in']);
  expect((await tg(dir, 'unlink', ...args)).code).toBe(0);
  expect(read()).toBe(plain);
});

// @tg: verifies:: [[openspec:tg-roles#Annotated MDX notes behind a role#Hidden page with annotations]] {level: integration}
// @lat: [[tests/mdx-notes#Hidden MDX note with annotations]]
it('hides the parts and annotations of a hidden page', async () => {
  const dir = project({
    'docs/login.mdx': note(PAGE),
    'docs/other.md': 'See [[docs/login.mdx#^form]].\n',
    '.tg/config.json': JSON.stringify({
      notes: ['docs/**/*.{md,mdx}'],
      roles: {
        outsider: { purpose: 'Look in', select: ['MATCH (n) RETURN n'], exclude: { types: ['Guide'] } },
        analyst: { purpose: 'Requirements only', select: ['MATCH (r:Requirement) RETURN r'] },
      },
    }),
  });
  const scope = { role: servedRole(dir, 'outsider') };
  const commands: [string[], leaks: boolean][] = [
    [['cypher', '--code', 'annotated', 'MATCH (n) RETURN id(n), n.title, n.signature'], true],
    [['cypher', '--code', 'annotated', 'MATCH (a)-[r]->(b) RETURN id(a), id(b)'], true],
    [['refs', 'reqs#Lockout'], true],
    [['refs', 'reqs#Lockout', '--json'], true],
    [['section', 'reqs#Lockout'], true],
    [['section', 'reqs#Lockout', '--json'], true],
    [['context', 'reqs#Lockout'], false],
    [['search', '--lexical', 'get in'], true],
  ];
  const analyst = { role: servedRole(dir, 'analyst') };
  // The page is named in what the owner sees, and nowhere in what the role sees.
  for (const [args, leaks] of commands) {
    const seen = await tg(dir, ...args);
    if (leaks) expect(seen.out, args.join(' ')).toMatch(/login/i);
    for (const as of [scope, analyst]) {
      const hidden = await tgAs(as, dir, ...args);
      expect(hidden.out + hidden.err, args.join(' ')).not.toMatch(/login|sign in|<form/i);
    }
  }
  for (const part of ['', '#Login#Sign in', '#^form']) {
    const r = await tgAs(scope, dir, 'context', `docs/login.mdx${part}`);
    expect(r.out + r.err, part).toContain('Hidden from the role "outsider"');
    expect(r.out + r.err).not.toMatch(/Lockout|Speed/);
  }
  // As code only, the page is visible like every source file.
  const code = project({ 'web/login.mdx': PAGE, '.tg/config.json': JSON.stringify({ roles: { outsider: { purpose: 'Look in', select: ['MATCH (n) RETURN n'], exclude: { types: ['Guide'] } } } }) });
  expect((await tgAs({ role: servedRole(code, 'outsider') }, code, 'refs', 'reqs#Lockout')).out).toContain('web/login.mdx:5');
});
