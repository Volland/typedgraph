import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';

const TYPES = `---
schemas:
  Manuscript: {}
  Chapter:
    properties:
      status: text
      number: number
  Idea: {}
  Source: {}
  Decision: {}
edgeTypes:
  includes: {from: Manuscript, to: Chapter, properties: {order: number}}
  relies_on: {from: Chapter, to: Idea}
  introduces: {from: Chapter, to: Idea}
  motivated_by: {from: [Chapter, Decision]}
  applies_to: {from: Decision, to: Chapter}
---
# Types
`;

const BOOK: Record<string, string> = {
  'tg.md/tg.md': '# Project\n\nDocs for the book.\n\n- [[decisions]] — decisions\n',
  'tg.md/decisions.md': '---\ntype: Decision\n---\n# Decisions\n\nIndex.\n\n## Short chapters\n\nChapters stay short.\n\n- applies_to:: [[02-specs]]\n',
  'Types/book-types.md': TYPES,
  'Templates/Chapter.md': '---\ntype: Chapter\nstatus: template\n---\n# {{title}}\n\n- introduces::\n',
  '.tg/config.json': '{"notes": ["manuscript", "resources/**/*.md", "!manuscript/drafts"]}',
  'manuscript/book.md': '---\ntype: Manuscript\n---\n# Book\n\nincludes:: [[manuscript/01-intro]] {order: 1}\nincludes:: [[manuscript/02-specs]] {order: 2}\n',
  'manuscript/01-intro.md': '---\ntype: Chapter\nstatus: outline\nnumber: 1\n---\n# Introduction\n\nWhat the reader can do.\n\n## Links\n\n- relies_on:: [[Specs first]]\n- motivated_by:: [[decisions#Short chapters]]\n',
  'manuscript/02-specs.md': '---\ntype: Chapter\nstatus: draft\nnumber: 2\n---\n# Specs\n\nWhy specs.\n\n- introduces:: [[Specs first]]\n',
  'manuscript/drafts/old.md': '---\ntype: Chapter\nstatus: dropped\n---\n# Old\n',
  'resources/ideas/Specs first.md': '---\ntype: Idea\n---\nA spec outlives the code.\n',
};

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-md-notes-'));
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

// @tg: verifies:: [[openspec:tg-cli#Markdown notes outside the docs folder#Typed note with properties]] {level: integration}
// @lat: [[tests/markdown-notes#Typed note with properties]]
it('reads each Markdown note as one typed node with its properties', async () => {
  const dir = project(BOOK);
  expect(await rows(dir, 'MATCH (c:Chapter) RETURN c.path, c.status, c.number ORDER BY c.number')).toEqual([
    ['manuscript/01-intro.md', 'outline', 1],
    ['manuscript/02-specs.md', 'draft', 2],
  ]);
  const check = await tg(dir, 'check');
  expect(check.out).toContain('All checks passed');
  expect(check.out).not.toContain('warning');
  expect(check.code).toBe(0);
});

// @tg: verifies:: [[openspec:tg-cli#Markdown notes outside the docs folder#Folder and exclusion]] {level: integration}
// @lat: [[tests/markdown-notes#Folders and exclusions]]
it('takes a folder, with or without a slash, and leaves out excluded folders, templates and schema notes', async () => {
  const paths = async (notes: string[]) => (await rows(project({ ...BOOK, '.tg/config.json': JSON.stringify({ notes }) }), "MATCH (n) WHERE n.path ENDS WITH '.md' RETURN n.path ORDER BY n.path")).flat();
  const chapters = ['manuscript/01-intro.md', 'manuscript/02-specs.md', 'manuscript/book.md'];
  expect(await paths(['manuscript', '!manuscript/drafts'])).toEqual(expect.arrayContaining(chapters));
  expect(await paths(['manuscript', '!manuscript/drafts'])).not.toContain('manuscript/drafts/old.md');
  expect(await paths(['./manuscript/'])).toEqual([...chapters, 'manuscript/drafts/old.md']);
  const all = await paths(['**/*.md']);
  expect(all).toContain('resources/ideas/Specs first.md');
  expect(all.filter((p) => /^(Types|Templates|tg\.md)\//.test(String(p)))).toEqual([]);
});

// @tg: verifies:: [[openspec:tg-cli#Markdown notes outside the docs folder#Links between notes and docs]] {level: integration}
// @lat: [[tests/markdown-notes#Links between notes and docs]]
it('connects notes to notes, notes to docs sections and docs sections to notes', async () => {
  const dir = project(BOOK);
  expect(await rows(dir, 'MATCH (c:Chapter)-[:relies_on]->(i:Idea)<-[:introduces]-(d:Chapter), (m:Manuscript)-[a:includes]->(c), (m)-[b:includes]->(d) WHERE b.order > a.order RETURN c.path, i.title, d.path')).toEqual([['manuscript/01-intro.md', 'Specs first', 'manuscript/02-specs.md']]);
  expect(await rows(dir, 'MATCH (c:Chapter)-[:motivated_by]->(d:Decision) RETURN c.path, d.title')).toEqual([['manuscript/01-intro.md', 'Short chapters']]);
  expect(await rows(dir, 'MATCH (d:Decision)-[:applies_to]->(c:Chapter) RETURN d.title, c.path')).toEqual([['Short chapters', 'manuscript/02-specs.md']]);
});

// @tg: verifies:: [[openspec:tg-cli#Markdown notes outside the docs folder#Docs names win]] {level: integration}
// @lat: [[tests/markdown-notes#Docs names win]]
it('keeps a docs link unambiguous when a note has the same name', async () => {
  const dir = project({ ...BOOK, 'manuscript/decisions.md': '# Decisions chapter\n\nText.\n' });
  const r = await tg(dir, 'check');
  expect(r.out).not.toContain('ambiguous');
  expect(r.code).toBe(0);
  expect((await tg(dir, 'section', 'decisions#Short chapters')).out).toContain('Chapters stay short.');
});

// @tg: verifies:: [[openspec:tg-cli#Markdown notes outside the docs folder#Findings in notes]] {level: integration}
// @lat: [[tests/markdown-notes#Findings in notes]]
it('reports broken links as warnings, invalid frontmatter as an error and ontology violations', async () => {
  const dir = project({ ...BOOK, 'manuscript/03-bad.md': '---\ntype: Chaptr\n---\n# Bad\n\n- relies_on:: [[No such idea]]\n\n![[figure.png]]\n\n```md\n[[in code]]\n```\n', 'manuscript/04-yaml.md': '---\ntype: [Chapter\n---\n# Yaml\n' });
  const check = await tg(dir, 'check');
  expect(check.code).toBe(1);
  expect(check.out).toContain('warning manuscript/03-bad.md:6: [[No such idea]] matches no note or docs section');
  expect(check.out).not.toContain('figure.png');
  expect(check.out).not.toContain('in code');
  expect(check.out).toContain('manuscript/04-yaml.md');
  const ontology = await tg(project({ ...BOOK, 'manuscript/03-bad.md': '---\ntype: Chaptr\n---\n# Bad\n', 'manuscript/04.md': '---\ntype: Idea\n---\n# X\n\n- relies_on:: [[Specs first]]\n' }), 'ontology', 'check');
  expect(ontology.code).toBe(1);
  expect(ontology.out).toContain("type 'Chaptr' is not in the ontology; did you mean 'Chapter'?");
  expect(ontology.out).toContain("manuscript/04.md:6: 'relies_on' starts at Chapter, not Idea");
  expect((await tg(project(BOOK), 'ontology', 'check')).code).toBe(0);
  // The section property the AsciiDoc reader adds to an edge is not a finding.
  const adoc = await tg(project({ ...BOOK, 'manuscript/05.adoc': '= Five\n:type: Chapter\n\n== Part\n\n// @' + 'tg: relies_on:: [[Specs first]]\n' }), 'ontology', 'check');
  expect(adoc.out).not.toContain('section');
  expect(adoc.code).toBe(0);
});

// @tg: verifies:: [[openspec:tg-cli#Markdown notes outside the docs folder#Entries that match nothing]] {level: integration}
// @lat: [[tests/markdown-notes#Entries that match nothing]]
it('warns when the notes entries match no file', async () => {
  const r = await tg(project({ ...BOOK, 'tg.md/decisions.md': '# Decisions\n\nIndex.\n', '.tg/config.json': '{"notes": ["chapters"]}' }), 'check');
  expect(r.code).toBe(0);
  expect(r.out).toContain('"notes" matches no Markdown or AsciiDoc file: chapters');
});

// @lat: [[tests/markdown-notes#Lookup]]
it('finds notes with locate, section, search and context, also one without headings', async () => {
  const dir = project(BOOK);
  expect((await tg(dir, 'section', 'manuscript/01-intro#Introduction')).out).toContain('What the reader can do.');
  expect((await tg(dir, 'locate', 'Specs first')).out).toContain('resources/ideas/Specs first');
  expect((await tg(dir, 'search', '--lexical', 'spec outlives code')).out).toContain('Specs first');
  expect((await tg(dir, 'context', 'manuscript/01-intro')).code).toBe(0);
});
