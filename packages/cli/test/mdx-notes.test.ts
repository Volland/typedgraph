import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';

const TYPES = `---
schemas:
  Guide:
    properties:
      status: text
  Limit: {}
edgeTypes:
  explains: {from: Guide, to: Limit, properties: {since: text}}
---
# Types
`;

const SETUP = `---
type: Guide
status: draft
---
import { Tabs, TabItem } from '../components'

# Setup

How a walrus is installed.

- explains:: [[limits]] \\{since: "2.3"\\}

<Tabs>
  <TabItem value="npm">
    ## With npm

    - explains:: [[quota]]
  </TabItem>
</Tabs>
`;

const SITE: Record<string, string> = {
  'lat.md/lat.md': '# Project\n\nDocs.\n',
  'Types/types.md': TYPES,
  '.tg/config.json': '{"notes": ["docs/**/*.{md,mdx}"]}',
  'docs/setup.mdx': SETUP,
  'docs/limits.md': '---\ntype: Limit\n---\n# Limits\n\nWhat holds.\n',
  'docs/quota.mdx': '---\ntype: Limit\n---\n# Quota\n\nHow much.\n',
};

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-mdx-notes-'));
  for (const [rel, text] of Object.entries(files)) {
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

// @tg: verifies:: [[openspec:tg-cli#MDX notes#MDX page is a note]] {level: integration}
// @tg: verifies:: [[openspec:tg-cli#MDX syntax in notes#Markdown inside components]] {level: integration}
// @tg: verifies:: [[openspec:tg-cli#Edge properties and comments in MDX notes#Escaped property block]] {level: integration}
// @lat: [[tests/mdx-notes#Typed page]]
it('reads an MDX page as a typed note', async () => {
  const dir = project(SITE);
  expect(await rows(dir, 'MATCH (g:Guide)-[r:explains]->(l:Limit) RETURN g.path, g.status, l.path, r.since ORDER BY l.path')).toEqual([
    ['docs/setup.mdx', 'draft', 'docs/limits.md', '2.3'],
    ['docs/setup.mdx', 'draft', 'docs/quota.mdx', null],
  ]);
  const check = await tg(dir, 'check');
  expect(check.out).toContain('All checks passed');
  expect(check.code).toBe(0);
  expect((await tg(dir, 'ontology', 'check')).code).toBe(0);
  for (const query of ['docs/setup.mdx#Setup', 'docs/setup#Setup']) expect((await tg(dir, 'section', query)).out, query).toContain('How a walrus is installed.');
  expect((await tg(dir, 'locate', 'With npm')).out).toMatch(/docs\/setup\.mdx:15/);
  const found = (await tg(dir, 'search', '--lexical', 'walrus')).out;
  expect(found).toContain('docs/setup.mdx');
  expect(found).not.toContain('TabItem');
  expect((await tg(dir, 'context', 'docs/setup.mdx')).code).toBe(0);
});

// @tg: verifies:: [[openspec:tg-cli#Links to MDX notes#Links reach an MDX page]] {level: integration}
// @tg: verifies:: [[openspec:tg-cli#Links to MDX notes#Same name as Markdown and MDX]] {level: integration}
// @lat: [[tests/mdx-notes#Links from Markdown and MDX]]
it('links MDX pages with and without an extension', async () => {
  const links = ['[[setup]]', '[[setup.mdx]]', '[S](./setup)', '[S](./setup.mdx)', '[S](setup.md)'];
  const from = Object.fromEntries(links.map((l, n) => [`docs/from${n}.${n % 2 ? 'md' : 'mdx'}`, `# From ${n}\n\nSee ${l}.\n`]));
  const dir = project({ ...SITE, ...from });
  expect((await tg(dir, 'check')).out).not.toMatch(/warning|error/i);
  expect(await rows(dir, "MATCH (a)-[]->(b {path: 'docs/setup.mdx'}) RETURN DISTINCT a.path ORDER BY a.path")).toEqual(Object.keys(from).sort().map((p) => [p]));

  const both = project({ ...SITE, 'docs/setup.md': '# Setup\n\nOther.\n', 'docs/a.md': '# A\n\nSee [[setup]].\n', 'docs/b.md': '# B\n\nSee [[setup.mdx]].\n' });
  const check = await tg(both, 'check');
  expect(check.code).toBe(1);
  expect(check.out + check.err).toMatch(/docs\/a\.md:3: Ambiguous link/);
  expect(await rows(both, "MATCH (a)-[]->(b {path: 'docs/setup.mdx'}) RETURN a.path")).toEqual([['docs/b.md']]);
});

// @tg: verifies:: [[openspec:tg-cli#Edge properties and comments in MDX notes#Unescaped property block]] {level: integration}
// @lat: [[tests/mdx-notes#Findings name the line]]
it('reports findings at their line in the MDX file', async () => {
  const dir = project({ ...SITE, 'docs/setup.mdx': SETUP.replace('\\{since: "2.3"\\}', '{since: "2.3"}').replace('[[quota]]', '[[setup]]') + '\nSee [[nowhere]].\n' });
  expect(await rows(dir, 'MATCH (:Guide)-[r:explains]->(:Limit) RETURN r.since')).toEqual([[null]]);
  const check = (await tg(dir, 'check')).out;
  expect(check).toMatch(/docs\/setup\.mdx:11.*MDX reads/s);
  expect(check).toMatch(/docs\/setup\.mdx:21.*nowhere/s);
  const ontology = await tg(dir, 'ontology', 'check');
  expect(ontology.out).toMatch(/docs\/setup\.mdx:17/);
  expect(ontology.code).toBe(1);
});

// @tg: verifies:: [[openspec:tg-cli#MDX notes#MDX page with code annotations]] {level: integration}
// @lat: [[tests/mdx-notes#Annotations in MDX]]
it('scans MDX files for annotations, also when they are notes', async () => {
  const at = '@' + 'tg:';
  const annotated = `# Page\n\n{/* ${at} {audience: admins} */}\n\n{/* ${at} implements:: [[lat]] {since: "2.3"} */}\n\n// ${'@' + 'lat:'} [[nowhere]]\n`;
  const dir = project({ ...SITE, 'docs/page.mdx': annotated, 'web/page.mdx': annotated });
  const check = await tg(dir, 'check');
  expect(check.code).toBe(1);
  for (const file of ['docs/page.mdx', 'web/page.mdx']) {
    expect(check.out).toContain(`${file}:7`);
    expect((await tg(dir, 'edges')).out).toContain(file);
  }
  expect(check.out).not.toContain('could not read an edge');
  expect(check.out).toContain('4 .mdx');
  expect((await tg(dir, 'context', 'docs/page.mdx')).code).toBe(0);
});

// @tg: verifies:: [[openspec:tg-cli#Edge properties and comments in MDX notes#Edge in a comment]] {level: integration}
// @lat: [[tests/mdx-notes#Edges in comments]]
it('reads an edge in an MDX comment once', async () => {
  const at = '@' + 'tg:';
  const page = `${SETUP}\n{/* ${at} explains:: [[docs/limits.md]] {since: "3"} */}\n\n{/* ${at}\n- explains:: [[quota]] {since: "4"}\n*/}\n`;
  const query = "MATCH (a)-[r:explains]->(l) WHERE r.since IN ['3', '4'] RETURN a.path, l.path, r.since ORDER BY r.since";
  const withCode = async (dir: string) => (JSON.parse((await tg(dir, 'cypher', '--json', '--code', 'annotated', query)).out) as { rows: unknown[][] }).rows;
  const edges = [
    ['docs/setup.mdx', 'docs/limits.md', '3'],
    ['docs/setup.mdx', 'docs/quota.mdx', '4'],
  ];
  const only = project({ ...SITE, 'docs/setup.mdx': page, '.tg/config.json': '{"notes": ["docs/**/*.{md,mdx}"], "code": ["src"]}' });
  const both = project({ ...SITE, 'docs/setup.mdx': page });
  for (const dir of [only, both]) {
    expect(await rows(dir, query)).toEqual(edges);
    expect(await withCode(dir), dir).toEqual(edges);
    expect((await tg(dir, 'check')).out).not.toMatch(/limits|quota/);
    writeFileSync(join(dir, 'docs/setup.mdx'), page.replace('docs/limits.md', 'docs/gone.md'));
    expect((await tg(dir, 'check')).out.match(/docs\/gone/g), dir).toHaveLength(1);
  }
});

// @tg: verifies:: [[openspec:tg-cli#MDX notes#MDX in the docs folder]] {level: integration}
// @lat: [[tests/mdx-notes#Not in the docs folder]]
it('reads no MDX file in the docs folder', async () => {
  const r = await tg(project({ ...SITE, 'lat.md/page.mdx': '# Page\n\nText.\n' }), 'check');
  expect(r.code).toBe(1);
  expect(r.out + r.err).toMatch(/page\.mdx.*not a \.md file/s);
});
