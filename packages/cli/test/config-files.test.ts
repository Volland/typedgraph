import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { expandBraces } from '../src/globs.mjs';
import { Project } from '../src/project.mjs';

function write(dir: string, files: Record<string, string>): void {
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
}

function project(config: object, files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-config-files-'));
  write(dir, { 'lat.md/lat.md': '# Project\n\nDocs.\n', '.tg/config.json': JSON.stringify(config), ...files });
  return dir;
}

async function tg(cwd: string, ...args: string[]) {
  let out = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (out += t), env: {}, interactive: false });
  return { code, out };
}

const TEXT = '# T\n\nText.\n';
const PAGES = Object.fromEntries(['README.md', 'packages/a/docs/x.md', 'packages/b/docs/deep/y.adoc', 'packages/b/src/z.md', 'guide/one.md', 'guide/two.adoc', 'guide/three.mdx', 'guide/drafts/four.mdx', 'guide/drafts/five.md'].map((p) => [p, TEXT]));
const notes = (...entries: string[]) => new Project(project({ notes: entries }, PAGES)).noteFiles().sort();

// @tg: verifies:: [[openspec:tg-cli#File lists in the project config#Files and folders]] {level: integration}
// @lat: [[tests/config-files#Files folders and braces]]
it('reads files, folders, folder globs and braces', () => {
  expect(notes('README.md', 'packages/*/docs', 'guide/**/*.{adoc,md}', '!guide/drafts')).toEqual(['README.md', 'guide/one.md', 'guide/two.adoc', 'packages/a/docs/x.md', 'packages/b/docs/deep/y.adoc']);
  expect(notes('{guide,packages/a}/**')).toEqual(['guide/drafts/five.md', 'guide/one.md', 'guide/two.adoc', 'packages/a/docs/x.md']);
  expect(notes('!guide', './guide/one.md')).toEqual(['guide/one.md']);
  expect(expandBraces('a/{b,c{d,e}}.{md,adoc}')).toEqual(['a/b.md', 'a/b.adoc', 'a/cd.md', 'a/cd.adoc', 'a/ce.md', 'a/ce.adoc']);
  for (const plain of ['a/{b}.md', 'a/{b,c', 'a/\\{b,c\\}']) expect(expandBraces(plain)).toEqual([plain]);
});

// @tg: verifies:: [[openspec:tg-cli#MDX notes#MDX needs its own entry]] {level: integration}
// @lat: [[tests/config-files#MDX entries]]
it('reads MDX only through an entry that ends in .mdx', () => {
  const plain = ['guide/drafts/five.md', 'guide/one.md', 'guide/two.adoc'];
  for (const entry of ['guide', 'guide/', 'guide/**', 'guide/**/*', 'guide/**/*.{adoc,md}', 'guide/**/*.*']) expect(notes(entry), entry).toEqual(plain);
  expect(notes('guide/**/*.{adoc,md,mdx}')).toEqual(['guide/drafts/five.md', 'guide/drafts/four.mdx', 'guide/one.md', 'guide/three.mdx', 'guide/two.adoc']);
  expect(notes('guide/three.mdx')).toEqual(['guide/three.mdx']);
  expect(notes('guide/**/*.mdx', '!guide/drafts')).toEqual(['guide/three.mdx']);
});

const annotation = (target: string) => `// ${'@' + 'tg:'} implements:: [[${target}]]\nexport function f() {}\n`;
const CODE = { 'src/a.ts': annotation('lat'), 'src/generated/b.ts': annotation('nowhere'), 'docs/setup.mdx': annotation('nowhere'), 'docs/plain.md': annotation('nowhere') };

// @tg: verifies:: [[openspec:tg-cli#Code files setting#Only listed files are code]] {level: integration}
// @lat: [[tests/config-files#Code setting]]
it('scans only the files that code lists', async () => {
  const dir = project({ code: ['src', '!src/generated'] }, CODE);
  const edges = (await tg(dir, 'edges')).out;
  expect(edges).toContain('src/a.ts');
  expect(edges).not.toMatch(/generated|setup/);
  expect((await tg(dir, 'check')).code).toBe(0);
  const files = (config: object) => new Project(project(config, CODE)).sourceFiles().filter((f) => f in CODE).sort();
  expect(files({})).toEqual(['docs/setup.mdx', 'src/a.ts', 'src/generated/b.ts']);
  expect(files({ code: ['**/*.{ts,mdx,md}', 'docs/plain.md'] })).toEqual(['docs/setup.mdx', 'src/a.ts', 'src/generated/b.ts']);
  expect(files({ code: ['docs'] })).toEqual(['docs/setup.mdx']);
  expect(files({ code: [] })).toEqual([]);
});

// @tg: verifies:: [[openspec:tg-cli#Code files setting#Code entries that match nothing]] {level: integration}
// @lat: [[tests/config-files#Code findings]]
it('reports code entries that match nothing or are no list', async () => {
  const none = await tg(project({ code: ['source'] }, CODE), 'check');
  expect(none.code).toBe(0);
  expect(none.out).toContain('"code" matches no code file: source');
  const broken = await tg(project({ code: 'src' }, { 'src/a.ts': annotation('lat') }), 'check');
  expect(broken.code).toBe(1);
  expect(broken.out).toContain('"code" must be a list of glob strings');
});

// @tg: verifies:: [[openspec:tg-cli#Code files setting#Diff outside the code files]] {level: integration}
// @lat: [[tests/config-files#Impact outside code]]
it('reports lost coverage only for code files', async () => {
  for (const [code, lost] of [[['src'], false], [['src', 'docs'], true]] as const) {
    const dir = project({ code }, { ...CODE, 'docs/setup.mdx': annotation('lat') });
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'pipe' });
    git('init', '-q');
    git('add', '-A');
    git('commit', '-qm', 'base');
    write(dir, { 'docs/setup.mdx': 'export function f() {}\n' });
    const impact = JSON.parse((await tg(dir, 'impact', '--since', 'HEAD', '--json')).out) as { lost: { file: string }[] };
    expect(impact.lost.map((l) => l.file)).toEqual(lost ? ['docs/setup.mdx'] : []);
  }
});
