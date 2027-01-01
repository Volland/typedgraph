import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';

function vault(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-vault-'));
  const put = (p: string, t: string) => {
    mkdirSync(join(dir, p, '..'), { recursive: true });
    writeFileSync(join(dir, p), t);
  };
  put('People/Alice.md', '---\ntype: Person\n---\nAlice is a researcher.\n\nknows:: [[Bob]] {since: 2020}\n-distrusts:: [[Eve]]\n\nShe also reads [[Missing Note]].\n\nSince {{edge: Alice -knows-> Bob . since}}.\n');
  put('People/Bob.md', '# Bob\n\nBob is an engineer.\n');
  put('People/Eve.md', 'Eve is an outsider.\n');
  put('Overview.md', '# Overview\n\nSee [[Alice]] and [[People/Bob]].\n');
  put('.obsidian/app.json', '{}');
  return dir;
}

async function tg(cwd: string, ...args: string[]) {
  let out = '';
  let err = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (err += t), env: {}, interactive: false });
  return { code, out, err };
}

const read = (...p: string[]) => readFileSync(join(...p), 'utf8');
const hasLat = spawnSync('lat', ['--version'], { encoding: 'utf8' }).status === 0;

// @tg: verifies:: [[tests/tg-vault#Export projection#Typed edge flattened]] {since: "2026-10-04", level: unit}
// @lat: [[tests/tg-vault#Export projection#Typed edge flattened]]
// @tg: verifies:: [[openspec:lat-vault-integration#Export projection#Typed edge flattened]]
it('flattens typed edges to plain links and drops property blocks', async () => {
  const v = vault();
  const out = mkdtempSync(join(tmpdir(), 'tg-out-'));
  const r = await tg(v, 'export', out);
  expect(r.code).toBe(0);
  const alice = read(out, 'lat.md/People/Alice.md');
  expect(alice).toContain('knows: [[Bob]]');
  expect(alice).toContain('distrusts (negative): [[Eve]]');
  expect(alice).not.toContain('{since');
  expect(alice).toContain('Since 2020.');
  expect(alice).toContain('She also reads Missing Note.');
  expect(alice.startsWith('---\ntype: Person\n---\n# Alice\n')).toBe(true);
  expect(read(v, 'People/Alice.md')).toContain('knows:: [[Bob]] {since: 2020}');
});

// @tg: verifies:: [[tests/tg-vault#Export projection#Valid output]] {since: "2026-10-04", level: unit}
// @lat: [[tests/tg-vault#Export projection#Valid output]]
// @tg: verifies:: [[openspec:lat-vault-integration#Export projection#Valid output]]
it('writes a project that tg check and lat check both accept', async () => {
  const v = vault();
  const out = mkdtempSync(join(tmpdir(), 'tg-out-'));
  const r = await tg(v, 'export', out);
  expect(r.out).toContain('Verified: tg check passes on the output.');
  expect(existsSync(join(out, 'lat.md/lat.md'))).toBe(true);
  expect(existsSync(join(out, 'lat.md/People/People.md'))).toBe(true);
  expect(existsSync(join(out, 'lat.md/.obsidian'))).toBe(false);
  expect((await tg(out, 'check')).code).toBe(0);
  if (hasLat) {
    const lat = spawnSync('lat', ['check', '--no-color'], { cwd: out, encoding: 'utf8' });
    expect(`${lat.stdout}${lat.stderr}`).toContain('All checks passed');
  }
});

// @tg: verifies:: [[tests/tg-vault#Loss report#Report shown]] {since: "2026-10-04", level: unit}
// @lat: [[tests/tg-vault#Loss report#Report shown]]
// @tg: verifies:: [[openspec:lat-vault-integration#Loss report#Report shown]]
it('reports each dropped construct by kind', async () => {
  const r = await tg(vault(), 'export', mkdtempSync(join(tmpdir(), 'tg-out-')), '--json');
  const json = JSON.parse(r.out) as { report: { kind: string; count: number }[] };
  const count = (k: string) => json.report.find((e) => e.kind === k)?.count ?? 0;
  expect(count('typed-edge')).toBe(2);
  expect(count('edge-properties')).toBe(1);
  expect(count('negative-edge')).toBe(1);
  expect(count('edge-embed')).toBe(1);
  expect(count('unresolved-link')).toBe(1);
  expect(count('added-heading')).toBe(2);
  expect(count('generated-index')).toBe(2);
  const text = (await tg(vault(), 'export', mkdtempSync(join(tmpdir(), 'tg-out-')))).out;
  expect(text).toContain('round trip is not guaranteed');
});

// @tg: verifies:: [[tests/tg-vault#Safe export target#Non-empty target]] {since: "2026-10-04", level: unit}
// @lat: [[tests/tg-vault#Safe export target#Non-empty target]]
// @tg: verifies:: [[openspec:lat-vault-integration#Safe export target#Non-empty target]]
it('refuses to overwrite a non-empty target unless forced', async () => {
  const v = vault();
  const out = mkdtempSync(join(tmpdir(), 'tg-out-'));
  writeFileSync(join(out, 'keep.txt'), 'mine');
  const r = await tg(v, 'export', out);
  expect(r.code).toBe(2);
  expect(readdirSync(out)).toEqual(['keep.txt']);
  expect((await tg(v, 'export', out, '--force')).code).toBe(0);
  expect(read(out, 'keep.txt')).toBe('mine');
  expect((await tg(v, 'export', join(v, 'sub'))).code).toBe(2);
});

// @tg: verifies:: [[tests/tg-vault#Safe export target#Target is a file]] {level: unit}
// @lat: [[tests/tg-vault#Safe export target#Target is a file]]
// @tg: verifies:: [[openspec:lat-vault-integration#Safe export target#Target is a file]]
it('refuses a file as the target of an export or import', async () => {
  const out = mkdtempSync(join(tmpdir(), 'tg-out-'));
  const file = join(out, 'notes.txt');
  writeFileSync(file, 'mine');
  mkdirSync(join(out, 'src/lat.md'), { recursive: true });
  for (const r of [await tg(vault(), 'export', file), await tg(vault(), 'export', file, '--force', '--format', 'okf'), await tg(out, 'import', 'src', '--into', 'notes.txt')]) {
    expect(r.code).toBe(2);
    expect(r.err).toContain(`${file} is a file, not a folder`);
  }
  expect(read(file)).toBe('mine');
});

// @tg: verifies:: [[tests/tg-vault#Import#Copy]] {since: "2026-10-04", level: unit}
// @lat: [[tests/tg-vault#Import#Copy]]
// @tg: verifies:: [[openspec:lat-vault-integration#Import#Copy]]
it('copies an existing lat.md folder into a vault and leaves the source unchanged', async () => {
  const src = mkdtempSync(join(tmpdir(), 'tg-src-'));
  mkdirSync(join(src, 'lat.md'));
  writeFileSync(join(src, 'lat.md/lat.md'), '# Lat\n\nIndex.\n\n- [[a]] — a\n');
  writeFileSync(join(src, 'lat.md/a.md'), '# A\n\nText.\n');
  const snapshot = (d: string): string[] => readdirSync(d, { withFileTypes: true, recursive: true }).map((e) => `${e.parentPath}/${e.name}:${e.isDirectory() ? 0 : statSync(join(e.parentPath, e.name)).mtimeMs}`).sort();
  const before = snapshot(src);
  const dest = mkdtempSync(join(tmpdir(), 'tg-dest-'));
  const r = await tg(dest, 'import', join(src, 'lat.md'));
  expect(r.code).toBe(0);
  expect(read(dest, 'lat.md/a.md')).toBe('# A\n\nText.\n');
  expect(snapshot(src)).toEqual(before);
  expect((await tg(dest, 'import', join(src, 'lat.md'))).code).toBe(2);
  const mounted = mkdtempSync(join(tmpdir(), 'tg-mount-'));
  expect((await tg(mounted, 'import', src, '--mount')).code).toBe(0);
  expect(read(mounted, 'lat.md/a.md')).toContain('# A');
  expect((await tg(mounted, 'check')).code).toBe(0);
});

// @tg: verifies:: [[tests/tg-vault#Import#Not a docs folder]] {level: unit}
// @lat: [[tests/tg-vault#Import#Not a docs folder]]
// @tg: verifies:: [[openspec:lat-vault-integration#Import#Not a docs folder]]
it('refuses to import a folder that is not a docs folder and holds none', async () => {
  const src = mkdtempSync(join(tmpdir(), 'tg-src-'));
  for (const d of ['app/.git', 'clone/lat.md/.git', 'docs/tg.md']) mkdirSync(join(src, d), { recursive: true });
  for (const f of ['app/README.md', 'app/.env', 'clone/lat.md/README.md', 'docs/tg.md/a.md']) writeFileSync(join(src, f), '# A\n');
  const dest = mkdtempSync(join(tmpdir(), 'tg-dest-'));
  for (const path of ['app', 'app/README.md', 'clone', 'clone/lat.md', 'missing']) {
    const r = await tg(dest, 'import', join(src, path));
    expect([r.code, r.out]).toEqual([2, '']);
    expect(r.err).toContain(`${join(src, path)} is not a docs folder and holds none`);
  }
  expect(readdirSync(dest)).toEqual([]);
  expect((await tg(dest, 'import', join(src, 'docs/tg.md'))).code).toBe(0);
  expect(read(dest, 'lat.md/a.md')).toBe('# A\n');
});

// @tg: verifies:: [[tests/tg-vault#Import#Project with tg.md]] {level: unit}
// @lat: [[tests/tg-vault#Import#Project with tg.md]]
// @tg: verifies:: [[openspec:lat-vault-integration#Import#Project with tg.md]]
it('imports into the docs folder the project uses, never into a lat.md beside tg.md', async () => {
  const src = mkdtempSync(join(tmpdir(), 'tg-src-'));
  const dest = mkdtempSync(join(tmpdir(), 'tg-dest-'));
  for (const d of [join(src, 'lat.md'), join(dest, 'tg.md')]) mkdirSync(d);
  writeFileSync(join(src, 'lat.md/a.md'), '# A\n');
  expect((await tg(dest, 'import', src)).code).toBe(0);
  expect(read(dest, 'tg.md/a.md')).toBe('# A\n');
  const again = await tg(dest, 'import', src);
  expect(again.code).toBe(2);
  expect(again.err).toContain(`refusing to import into ${join(dest, 'tg.md')}`);
  expect(readdirSync(dest)).toEqual(['tg.md']);
});

// @tg: verifies:: [[tests/tg-vault#Import#Into another folder]] {level: unit}
// @lat: [[tests/tg-vault#Import#Into another folder]]
// @tg: verifies:: [[openspec:lat-vault-integration#Import#Into another folder]]
it('suggests tg check only for an import into the folder it reads', async () => {
  const src = mkdtempSync(join(tmpdir(), 'tg-src-'));
  const dest = mkdtempSync(join(tmpdir(), 'tg-dest-'));
  mkdirSync(join(src, 'lat.md'));
  writeFileSync(join(src, 'lat.md/a.md'), '# A\n');
  const check = 'Run tg check to validate it here.';
  const notes = await tg(dest, 'import', src, '--into', 'notes');
  expect(notes.code).toBe(0);
  expect(notes.out).toContain('tg check reads it only when a notes entry in .tg/config.json names it');
  expect(notes.out).not.toContain(check);
  expect((await tg(dest, 'import', src)).out).toContain(check);
  expect((await tg(dest, 'import', src, '--into', 'lat.md/shared')).out).toContain(check);
});

// @tg: verifies:: [[tests/tg-vault#Import#Mount onto an empty folder]] {level: unit}
// @lat: [[tests/tg-vault#Import#Mount onto an empty folder]]
// @tg: verifies:: [[openspec:lat-vault-integration#Import#Mount onto an empty folder]]
it('mounts onto an empty folder but not onto one with files', async () => {
  const src = mkdtempSync(join(tmpdir(), 'tg-src-'));
  const dest = mkdtempSync(join(tmpdir(), 'tg-dest-'));
  for (const d of [src, dest]) mkdirSync(join(d, 'lat.md'));
  writeFileSync(join(src, 'lat.md/a.md'), '# A\n');
  writeFileSync(join(dest, 'lat.md/mine.md'), '# Mine\n');
  expect((await tg(dest, 'import', src, '--mount')).code).toBe(2);
  expect(readdirSync(join(dest, 'lat.md'))).toEqual(['mine.md']);
  rmSync(join(dest, 'lat.md/mine.md'));
  const r = await tg(dest, 'import', src, '--mount');
  expect([r.code, r.err]).toEqual([0, '']);
  expect(lstatSync(join(dest, 'lat.md')).isSymbolicLink()).toBe(true);
  expect(read(dest, 'lat.md/a.md')).toBe('# A\n');
});

// @tg: verifies:: [[tests/tg-vault#Loss report#AsciiDoc notes left out]] {level: unit}
// @lat: [[tests/tg-vault#Loss report#AsciiDoc notes left out]]
// @tg: verifies:: [[openspec:lat-vault-integration#Loss report#AsciiDoc notes left out]]
// @tg: verifies:: [[openspec:okf-compat#AsciiDoc notes skipped in OKF export#Chapter skipped]]
it('reports the AsciiDoc notes that an export leaves out', async () => {
  const src = mkdtempSync(join(tmpdir(), 'tg-src-'));
  mkdirSync(join(src, 'book'));
  writeFileSync(join(src, 'a.md'), '# A\n\nSee [[ch03]].\n');
  writeFileSync(join(src, 'book/ch03.adoc'), '= Chapter 3\n\nText.\n');
  for (const [format, file] of [['lat', 'lat.md/a.md'], ['okf', 'a.md']] as const) {
    const out = mkdtempSync(join(tmpdir(), 'tg-out-'));
    const r = await tg(src, 'export', out, '--format', format);
    expect([r.code, r.err]).toEqual([0, '']);
    expect(r.out).toContain('Exported 1 notes');
    expect(r.out).toMatch(/1 {2}AsciiDoc notes left out.*\(e\.g\. book\/ch03\.adoc\)/);
    expect(read(out, file)).toContain('See ch03.');
    expect(r.out).not.toContain('attachment');
  }
  rmSync(join(src, 'a.md'));
  expect((await tg(src, 'export', join(src, '../none'))).err).toContain('no markdown notes found');
});
