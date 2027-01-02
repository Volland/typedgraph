import { mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';

function folder(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-sync-'));
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(join(dir, p, '..'), { recursive: true });
    writeFileSync(join(dir, p), t);
  }
  return dir;
}

async function tg(cwd: string, ...args: string[]) {
  let out = '';
  let err = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (err += t), env: {}, interactive: false });
  return { code, out, err };
}

const VAULT = {
  'Types/Edges.md': '---\nedgeTypes:\n  worksAt: {inverseEdge: hasEmployee}\n---\n',
  'Ada.md': '- worksAt:: [[Acme]] {role: engineer}\n',
  'Acme.md': '# Acme\n',
};

// @tg: verifies:: [[tests/inverse-edges#tg sync writes on request]] {level: integration}
// @lat: [[tests/inverse-edges#tg sync writes on request]]
it('lists missing ends as a dry run and writes them with --write', async () => {
  const dir = folder(VAULT);
  const dry = await tg(dir, 'sync');
  expect(dry.code).toBe(1);
  expect(dry.out).toContain('add    Acme.md: - hasEmployee:: [[Ada]] {role: engineer}  (from Ada.md:1)');
  expect(readFileSync(join(dir, 'Acme.md'), 'utf8')).toBe('# Acme\n');
  const wrote = await tg(dir, 'sync', '--write', '--heading', 'Links');
  expect(wrote.code).toBe(0);
  expect(readFileSync(join(dir, 'Acme.md'), 'utf8')).toBe('# Acme\n\n## Links\n\n- hasEmployee:: [[Ada]] {role: engineer}\n');
  const again = await tg(dir, 'sync');
  expect(again.code).toBe(0);
  expect(again.out).toContain('Every inverse and symmetric edge is written on both ends.');
});

// @tg: verifies:: [[tests/inverse-edges#tg sync writes on request]] {level: integration}
// @lat: [[tests/inverse-edges#tg sync writes on request]]
it('takes the placement and the two sources of truth at run time', async () => {
  const dir = folder({ ...VAULT, 'Acme.md': '- hasEmployee:: [[Ada]] {role: manager}\n- hasEmployee:: [[Bob]]\n', 'Bob.md': '' });
  utimesSync(join(dir, 'Ada.md'), 1000, 1000);
  utimesSync(join(dir, 'Bob.md'), 1000, 1000);
  utimesSync(join(dir, 'Acme.md'), 2000, 2000);
  const r = await tg(dir, '--json', 'sync', '--property-winner', 'last-edited', '--deletion-winner', 'last-edited', '--placement', 'frontmatter');
  const actions = (JSON.parse(r.out) as { actions: { kind: string; path: string }[] }).actions;
  expect(actions.map((a) => [a.kind, a.path]).sort()).toEqual([
    ['add', 'Bob.md'],
    ['update', 'Ada.md'],
  ]);
  await tg(dir, 'sync', '--write', '--placement', 'frontmatter');
  expect(readFileSync(join(dir, 'Bob.md'), 'utf8')).toBe('---\nworksAt: "[[Acme]]"\n---\n');
  expect((await tg(dir, 'sync', '--placement', 'sideways')).code).toBe(2);
});

// @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Run from the CLI as tg sync]]
// @tg: verifies:: [[tests/inverse-edges#tg inverses is an alias of tg sync]] {level: integration}
// @lat: [[tests/inverse-edges#tg inverses is an alias of tg sync]]
it('still runs as tg inverses and lists that alias in its help', async () => {
  const dir = folder(VAULT);
  const viaAlias = await tg(dir, 'inverses');
  expect(viaAlias).toEqual(await tg(dir, 'sync'));
  expect(viaAlias.code).toBe(1);
  await tg(dir, 'inverses', '--write');
  expect(readFileSync(join(dir, 'Acme.md'), 'utf8')).toContain('- hasEmployee:: [[Ada]] {role: engineer}');
  for (const args of [['sync', '--help'], ['inverses', '--help'], ['help', 'inverses']]) {
    const help = await tg(dir, '--no-color', ...args);
    expect(help.code).toBe(0);
    expect(help.out).toMatch(/^Usage: tg sync /);
    expect(help.out).toContain('\nAliases: tg inverses\n');
  }
});

// @lat: [[tests/inverse-edges#tg inverses options from the config]]
it('reads frontmatter links as edges when the config says so, unless --no-frontmatter-edges', async () => {
  const dir = folder({ ...VAULT, 'Ada.md': '---\nworksAt: "[[Acme]]"\n---\n', '.tg/config.json': '{"parser": {"frontmatterEdges": true}}' });
  expect((await tg(dir, 'inverses')).out).toContain('add    Acme.md: - hasEmployee:: [[Ada]]');
  expect((await tg(dir, 'inverses', '--no-frontmatter-edges')).out).toContain('Every inverse and symmetric edge is written on both ends.');
});

// @lat: [[tests/inverse-edges#tg inverses options from the config]]
// @tg: verifies:: [[openspec:tg-cli#Sync options from the project config#Inverse edge options from the config]]
it('takes placement, heading and both sources of truth from the config unless a flag is given', async () => {
  const config = { sync: { inverseEdges: { heading: 'Links', deletionWinner: 'declared' } } };
  const dir = folder({ ...VAULT, 'Acme.md': '- hasEmployee:: [[Bob]]\n', 'Bob.md': '', '.tg/config.json': JSON.stringify(config) });
  // The config's deletion winner removes Bob's lone end; --deletion-winner keep completes it instead.
  const kinds = async (...a: string[]) => (JSON.parse((await tg(dir, '--json', 'inverses', ...a)).out) as { actions: { kind: string; path: string }[] }).actions.map((x) => [x.kind, x.path]).sort();
  expect(await kinds()).toEqual([['add', 'Acme.md'], ['remove', 'Acme.md']]);
  expect(await kinds('--deletion-winner', 'keep')).toEqual([['add', 'Acme.md'], ['add', 'Bob.md']]);
  await tg(dir, 'inverses', '--write', '--deletion-winner', 'keep');
  expect(readFileSync(join(dir, 'Acme.md'), 'utf8')).toBe('- hasEmployee:: [[Bob]]\n\n## Links\n\n- hasEmployee:: [[Ada]] {role: engineer}\n');
  // Frontmatter placement from the config writes frontmatter links.
  writeFileSync(join(dir, '.tg/config.json'), JSON.stringify({ sync: { inverseEdges: { placement: 'frontmatter' } } }));
  writeFileSync(join(dir, 'Cy.md'), '- worksAt:: [[Acme]]\n');
  await tg(dir, 'inverses', '--write');
  expect(readFileSync(join(dir, 'Acme.md'), 'utf8')).toMatch(/^---\nhasEmployee: "\[\[Cy\]\]"\n---\n/);
});

// @lat: [[tests/inverse-edges#tg sync reads the config's schema folder]]
// @tg: verifies:: [[openspec:tg-cli#Schema folder#Every reading command]] {level: integration}
it('reads the schema folder the vault config names, unless --schema-folder is given', async () => {
  const dir = folder({ 'Ontology/Edges.md': VAULT['Types/Edges.md'], 'Ada.md': VAULT['Ada.md'], 'Acme.md': '# Acme\n', '.tg/config.json': '{"schemaFolder": "Ontology"}' });
  const fromConfig = await tg(dir, 'sync');
  expect(fromConfig).toMatchObject({ code: 1, out: expect.stringContaining('add    Acme.md') as string });
  expect((await tg(dir, 'sync', '--schema-folder', 'Types')).out).not.toContain('Acme.md');
  expect(await tg(dir, 'sync', '--schema-folder', '../up')).toMatchObject({ code: 2, out: '', err: expect.stringContaining('--schema-folder must stay inside the project') as string });
});

// @lat: [[tests/inverse-edges#tg sync with nothing it can apply]]
// @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Frontmatter end shared with other links]] {level: integration}
it('does not suggest --write when every pair is skipped', async () => {
  const dir = folder({ ...VAULT, 'Bo.md': '- worksAt:: [[Acme]] {role: cto}\n', 'Acme.md': '---\nhasEmployee:\n  hasEmployee: ["[[Ada]]", "[[Bo]]"]\n  role: cto\n---\n' });
  const r = await tg(dir, 'sync', '--frontmatter-edges');
  expect(r.code).toBe(0);
  expect(r.out).toMatch(/^skip /);
  expect(r.out).toContain('\n0 changes in 0 notes.\n');
});

// @lat: [[tests/inverse-edges#Config errors are reported]]
// @tg: verifies:: [[openspec:tg-cli#Sync options from the project config#Broken value in the config]] {level: integration}
it('reports a broken config on stderr and goes on with the defaults', async () => {
  const configs = { '{"sync": {"inverseEdges": {"deletionWinner": "bogus"}}}': '"sync.inverseEdges.deletionWinner" must be one of', '{"parser": {"frontmatterEdges": "yes"}}': '"parser.frontmatterEdges" must be true or false', '{bad': '.tg/config.json: ' };
  const plain = folder(VAULT);
  const without = await tg(plain, 'sync', '--json');
  expect(without.err).toBe('');
  for (const [text, problem] of Object.entries(configs)) {
    const broken = await tg(folder({ ...VAULT, '.tg/config.json': text }), 'sync', '--json');
    expect(broken).toMatchObject({ code: without.code, out: without.out });
    expect(broken.err).toContain(problem);
    expect(broken.err).toContain('the default is used instead');
  }
});
