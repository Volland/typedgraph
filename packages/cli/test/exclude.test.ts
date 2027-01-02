import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { Project } from '../src/project.mjs';

const annotation = `// ${'@' + 'tg:'} implements:: [[lat]]\nexport function f() {}\n`;
const NOTE = '# T\n\nText.\n';
const FILES: Record<string, string> = {
  '.gitignore': 'dist/\n.tg/cache/\n',
  '.claude/skills/x/SKILL.md': NOTE,
  '.claude/hook.mjs': annotation,
  '.git/hooks/pre-commit.js': annotation,
  '.eslintrc.js': annotation,
  '.github/ci.js': annotation,
  '.tg/cache/c.js': annotation,
  'dist/out.js': annotation,
  'dist/types/t.ts': annotation,
  'README.md': annotation,
  'docs/a.md': NOTE,
  'docs/b.adoc': annotation,
  'docs/drafts/b.md': NOTE,
  'lat.md/page.md': annotation,
  'node_modules/dep/index.js': annotation,
  'src/.hidden.js': annotation,
  'src/a.ts': annotation,
  'src/generated/b.ts': annotation,
  'src/generated/keep.ts': annotation,
  'src/nested/.gitignore': 'secret.ts\n',
  'src/nested/.claude/h.js': annotation,
  'src/nested/secret.ts': annotation,
  'sub/lat.md/lat.md': NOTE,
  'sub/x.ts': annotation,
  'tg.md/page.js': annotation,
};

function project(config: object, files = FILES): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-exclude-'));
  for (const [rel, text] of Object.entries({ 'lat.md/lat.md': '# Project\n\nDocs.\n', '.tg/config.json': JSON.stringify(config), ...files })) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}
const code = (config: unknown) => {
  const p = new Project(project({ code: config }));
  const files = p.sourceFiles().filter((f) => f in FILES && !f.endsWith('.gitignore')).sort();
  // The judgement by path alone, which impact uses for deleted files, agrees with the walk, except on nested projects.
  expect(Object.keys(FILES).filter((f) => !f.endsWith('.gitignore') && !f.startsWith('sub/') && p.isCodePath(f)).sort()).toEqual(files);
  return files;
};
const notes = (config: unknown) => new Project(project({ notes: config })).noteFiles().sort();
async function tg(cwd: string, ...args: string[]) {
  let out = '';
  const exit = await run(args, { cwd, out: (t) => (out += t), err: (t) => (out += t), env: {}, interactive: false });
  return { exit, out };
}

const SRC = ['src/.hidden.js', 'src/a.ts', 'src/generated/b.ts', 'src/generated/keep.ts', 'src/nested/.claude/h.js'];
const IGNORED = ['dist/out.js', 'dist/types/t.ts'];
const DOTS = ['.claude/hook.mjs', '.claude/skills/x/SKILL.md', '.eslintrc.js', '.github/ci.js'];

// @tg: verifies:: [[openspec:tg-cli#Excluded files#Default excludes]] {level: integration}
// @lat: [[tests/exclude#Default excludes]]
it('leaves out Markdown, docs, top-level dot files and what git ignores by default', () => {
  expect(new Project(project({})).sourceFiles().filter((f) => f in FILES && !f.endsWith('.gitignore')).sort()).toEqual(SRC);
  for (const c of [{}, { include: ['**'] }, ['**', '.claude', '.git', 'dist', 'lat.md', 'README.md'], { useGitignore: true }]) expect(code(c)).toEqual(SRC);
  for (const n of [['docs', '.claude/skills', '/lat.md'], { include: ['docs', '.claude/skills', '/lat.md'] }]) expect(notes(n)).toEqual(['docs/a.md', 'docs/b.adoc', 'docs/drafts/b.md']);
  expect(notes({ exclude: [] })).toEqual([]);
});

// The files that tg read before the setting existed, some of them by accident: a changed default changes projects.
// @tg: verifies:: [[openspec:tg-cli#Excluded files#Nested dot files by default]] {level: integration}
// @lat: [[tests/exclude#Unchanged defaults]]
it('reads the same files as before without a setting of its own', () => {
  const read = ['GUIDE.MD', 'a/.git.js', 'a/.storybook/main.ts', 'a/.tg/x.js', 'a/x.md/y.ts', 'a/z.mdx'];
  const left = ['.env.js', '.tg/x.js', 'a/.git/x.js', 'a/node_modules/x.js', 'a/x.md/y.md', 'b.ADOC', 'c.md'];
  const p = new Project(project({}, Object.fromEntries([...read, ...left].map((f) => [f, annotation]))));
  expect(p.sourceFiles().sort()).toEqual(read);
  expect([...read, ...left].filter((f) => p.isCodePath(f)).sort()).toEqual(read);
});

// @tg: verifies:: [[openspec:tg-cli#Excluded files#Everything as code]] {level: integration}
// @lat: [[tests/exclude#Own excludes]]
it('replaces the default list with one of its own', () => {
  const docs = ['README.md', 'docs/a.md', 'docs/b.adoc', 'docs/drafts/b.md', 'lat.md/page.md'];
  const secret = 'src/nested/secret.ts';
  expect(code({ exclude: [] })).toEqual([...DOTS, ...docs, ...SRC, 'tg.md/page.js'].sort());
  expect(code({ exclude: [], useGitignore: false })).toEqual([...DOTS, ...docs, ...IGNORED, ...SRC, secret, 'tg.md/page.js'].sort());
  expect(code({ useGitignore: false })).toEqual([...IGNORED, ...SRC, secret].sort());
  expect(code({ include: ['src', 'docs', '!src/generated'], exclude: ['.*', '*.adoc'] })).toEqual(['docs/a.md', 'docs/drafts/b.md', 'src/a.ts']);
  expect(notes({ include: ['docs', '.claude/skills', '/lat.md'], exclude: ['drafts'] })).toEqual(['.claude/skills/x/SKILL.md', 'docs/a.md', 'docs/b.adoc']);
});

// @lat: [[tests/exclude#Annotations in Markdown]]
it('reads annotations in Markdown that code includes', async () => {
  const page = `# T\n\n<!-- ${'@' + 'tg:'} implements:: [[lat]] -->\n\nText.\n`;
  const r = await tg(project({ code: { include: ['guide'], exclude: [] } }, { 'guide/a.md': page }), 'edges');
  expect(r.out).toContain('guide/a.md');
});

// @tg: verifies:: [[openspec:tg-cli#Excluded files#Files brought back]] {level: integration}
// @lat: [[tests/exclude#Files brought back]]
it('brings files back with !, the last match winning', () => {
  const include = ['src', 'dist'];
  expect(code({ include, exclude: ['.*', 'src/{generated,nested}', '!src/generated/keep.ts', '!dist/types'] })).toEqual(['dist/types/t.ts', 'src/a.ts', 'src/generated/keep.ts']);
  expect(code({ include, exclude: ['.*', '!src/generated/keep.ts', 'src/generated'] })).toEqual(['src/a.ts']);
  expect(notes({ include: ['.claude', 'docs'], exclude: ['.*', '!.claude/skills'] })).toEqual(['.claude/skills/x/SKILL.md', 'docs/a.md', 'docs/b.adoc', 'docs/drafts/b.md']);
});

// @tg: verifies:: [[openspec:tg-cli#Excluded files#Git folder]] {level: integration}
// @lat: [[tests/exclude#Git folder]]
it('reads .git, .tg and node_modules only for an entry of their own', () => {
  const listed = { include: ['.git', 'src/a.ts'], useGitignore: false };
  for (const exclude of [[], ['!.git/hooks'], ['!*'], ['!.git*']]) expect(code({ ...listed, exclude })).toEqual(['src/a.ts']);
  for (const exclude of [['!.git'], ['!/.git/']]) expect(code({ ...listed, exclude })).toEqual(['.git/hooks/pre-commit.js', 'src/a.ts']);
  const rest = { include: ['.tg/cache', 'node_modules'], useGitignore: false };
  expect(code({ ...rest, exclude: [] })).toEqual([]);
  expect(code({ ...rest, exclude: ['!.tg', '!node_modules'] })).toEqual(['.tg/cache/c.js', 'node_modules/dep/index.js']);
});

// @tg: verifies:: [[openspec:tg-cli#Excluded files#Diff of an excluded file]] {level: integration}
// @lat: [[tests/exclude#Impact of excluded files]]
it('reports no lost coverage for an excluded file that was deleted', async () => {
  for (const [exclude, lost] of [[['src/generated'], []], [['other'], ['src/generated/b.ts']]] as const) {
    const dir = project({ code: { exclude } }, { 'src/a.ts': annotation, 'src/generated/b.ts': annotation });
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'pipe' });
    git('init', '-q');
    git('add', '-A');
    git('commit', '-qm', 'base');
    rmSync(join(dir, 'src/generated'), { recursive: true });
    const impact = JSON.parse((await tg(dir, 'impact', '--since', 'HEAD', '--json')).out) as { lost: { file: string }[] };
    expect(impact.lost.map((l) => l.file)).toEqual(lost);
  }
});

// @tg: verifies:: [[openspec:tg-cli#Excluded files#Unusable excludes]] {level: integration}
// @lat: [[tests/exclude#Exclude findings]]
it('reports unusable excludes and lists that they empty', async () => {
  const list = 'must be a list of glob strings';
  for (const [config, message] of [
    [{ code: { exclude: 'dist' } }, `"code.exclude" ${list}`],
    [{ notes: { include: [1] } }, `"notes.include" ${list}`],
    [{ code: { useGitignore: 'no' } }, '"code.useGitignore" must be true or false'],
    [{ notes: 'docs' }, `"notes" ${list}, or an object with "include", "exclude" and "useGitignore"`],
  ] as const) {
    const r = await tg(project(config), 'check');
    expect(r.exit).toBe(1);
    expect(r.out).toContain(message);
  }
  expect((await tg(project({ code: { include: ['src'], exclude: ['src'] } }), 'check')).out).toContain('"code" matches no code file that "exclude" leaves in: src');
});
