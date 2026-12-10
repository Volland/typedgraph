import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { useTestTheme } from './support/test-theme.js';

const FIXTURES = join(import.meta.dirname, 'fixtures');
const SEEDED = join(FIXTURES, 'seeded');
const UPSTREAM = join(FIXTURES, 'upstream-lat-md');
const REPO = join(import.meta.dirname, '..', '..', '..');

async function tg(cwd: string, ...args: string[]): Promise<{ code: number; out: string; err: string }> {
  return tgIn({}, cwd, ...args);
}

/** Run tg with this environment, its stdout not a terminal. */
async function tgIn(env: Record<string, string>, cwd: string, ...args: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (err += t), env, interactive: false });
  return { code, out, err };
}

// @tg: verifies:: [[tests/tg-check#Locate and section#Fuzzy locate]] {since: "2026-10-04", level: unit}
// @lat: [[tests/tg-check#Locate and section#Fuzzy locate]]
// @tg: verifies:: [[openspec:tg-check#Locate and section#Fuzzy locate]]
it('locates a section by fuzzy name', async () => {
  const r = await tg(SEEDED, 'locate', 'Rejects expird');
  expect(r.code).toBe(0);
  expect(r.out).toContain('[[lat.md/tests/login#Login#Rejects expired]]');
  expect(r.out).toContain('Defined in lat.md/tests/login.md:');
  const miss = await tg(SEEDED, 'locate', 'zzzqqq');
  expect(miss.code).toBe(1);
});

// @tg: verifies:: [[tests/tg-check#Locate and section#Incoming references]] {since: "2026-10-04", level: unit}
// @lat: [[tests/tg-check#Locate and section#Incoming references]]
// @tg: verifies:: [[openspec:tg-check#Locate and section#Incoming references]]
it('lists incoming references and the referencing code under a section', async () => {
  const r = await tg(SEEDED, 'section', 'login#Login#Checks token');
  expect(r.code).toBe(0);
  expect(r.out).toContain('## Referenced by:');
  expect(r.out).toContain('[[lat.md/guide#Guide#Setup]]');
  expect(r.out).toContain('## Referenced by code:');
  expect(r.out).toContain('src/auth.ts:1');
});

// @tg: verifies:: [[tests/tg-check#Refs and expand#Code reference listed]] {since: "2026-10-04", level: unit}
// @lat: [[tests/tg-check#Refs and expand#Code reference listed]]
// @tg: verifies:: [[openspec:tg-check#Refs and expand#Code reference listed]]
it('refs lists code that references a section', async () => {
  const r = await tg(SEEDED, 'refs', 'login#Login#Checks token');
  expect(r.out).toContain('## Code references:');
  expect(r.out).toContain('* src/auth.ts:1');
  const md = await tg(SEEDED, 'refs', '--scope', 'md', 'login#Login#Checks token');
  expect(md.out).not.toContain('Code references');
});

// @tg: verifies:: [[tests/tg-check#Refs and expand#Expand text]] {since: "2026-10-04", level: unit}
// @lat: [[tests/tg-check#Refs and expand#Expand text]]
// @tg: verifies:: [[openspec:tg-check#Refs and expand#Expand text]]
it('expand replaces refs with full ids and locations', async () => {
  const r = await tg(SEEDED, 'expand', 'see [[login#Checks token]] now');
  expect(r.out).toContain('see [[lat.md/tests/login#Login#Checks token]] now');
  expect(r.out).toContain('<lat-context>');
  expect(r.out).toMatch(/lat\.md\/tests\/login\.md:\d+-\d+/);
  const bad = await tg(SEEDED, 'expand', '[[zzz]]');
  expect(bad.code).toBe(1);
  expect(bad.out).toContain('Ask the user to correct the reference.');
});

// @tg: verifies:: [[tests/cli-core#Output and exit codes#No match]] {since: "2026-10-08", level: unit}
// @lat: [[tests/cli-core#Output and exit codes#No match]]
// @tg: verifies:: [[openspec:tg-cli#Output and exit codes#No match]]
it('prints exactly one JSON document and exits 1 when nothing matches under --json', async () => {
  const cases = [
    ['section', 'no-such#Section'],
    ['refs', 'zzzqqq'],
    ['locate', 'zzzqqq'],
    ['expand', 'see [[zzzqqq]] and [[login#Checks token]]'],
    ['search', 'zzzqqq'],
    ['edges', '--type', 'no-such-edge'],
  ];
  for (const args of cases) {
    const r = await tg(SEEDED, ...args, '--json');
    expect(r.code, args.join(' ')).toBe(1);
    expect(() => JSON.parse(r.out), args.join(' ')).not.toThrow();
    // These commands minify by default, so the one document is one line; --json=pretty indents the same document.
    expect(r.out.trim().split('\n'), args.join(' ')).toHaveLength(1);
    const pretty = await tg(SEEDED, ...args, '--json=pretty');
    expect(pretty.code, args.join(' ')).toBe(1);
    expect(pretty.out, args.join(' ')).toBe(`${JSON.stringify(JSON.parse(r.out), null, 2)}\n`);
  }
  const section = JSON.parse((await tg(SEEDED, 'section', 'no-such#Section', '--json')).out);
  expect(section).toMatchObject({ query: 'no-such#Section', found: false });
  const expand = JSON.parse((await tg(SEEDED, 'expand', 'see [[zzzqqq]] and [[login#Checks token]]', '--json')).out);
  expect(expand.unresolved).toEqual(['zzzqqq']);
  expect(expand.refs[0].id).toBe('lat.md/tests/login#Login#Checks token');
  const plain = await tg(SEEDED, 'expand', 'no refs here', '--json');
  expect(plain.code).toBe(0);
  expect(JSON.parse(plain.out)).toEqual({ text: 'no refs here', refs: [], unresolved: [] });
});

// @tg: verifies:: [[tests/tg-check#Check#Uncovered test spec]] {since: "2026-10-04", level: unit}
// @lat: [[tests/tg-check#Check#Uncovered test spec]]
// @tg: verifies:: [[openspec:tg-check#Check#Uncovered test spec]]
it('check reports an uncovered require-code-mention section and exits 1', async () => {
  const r = await tg(SEEDED, 'check');
  expect(r.code).toBe(1);
  expect(r.out).toContain('lat.md/tests/login.md:13: section "lat.md/tests/login#Login#Rejects expired" requires a code mention but none found');
  expect(r.out).not.toContain('Checks token" requires');
});

// @tg: verifies:: [[tests/tg-check#Check#Clean project]] {since: "2026-10-04", level: unit}
// @lat: [[tests/tg-check#Check#Clean project]]
// @tg: verifies:: [[openspec:tg-check#Check#Clean project]]
it('check passes a clean project', async () => {
  const r = await tg(REPO, 'check');
  expect(r.out).toContain('All checks passed');
  expect(r.code).toBe(0);
});

// ---- colored output ----------------------------------------------------------------

const SGR = /\x1b\[[0-9;]*m/;

describe('colored check output', () => {
  // The colors below are those of the fixed test palette, not of the shipped default theme.
  useTestTheme();
  // Output is not a terminal here, so FORCE_COLOR turns color on: in the tg environment for Ctx.color, and in the
  // process environment for node:util styleText, which checks vitest's own stdout.
  afterEach(() => void vi.unstubAllEnvs());
  const colorOn = () => {
    vi.stubEnv('FORCE_COLOR', '1');
    vi.stubEnv('NO_COLOR', undefined);
  };
  const FORCED = { FORCE_COLOR: '1' };

  // @tg: verifies:: [[tests/tg-check#Colored output#Colored findings]] {level: unit}
  // @lat: [[tests/tg-check#Colored output#Colored findings]]
  // @tg: verifies:: [[openspec:tg-check#Colored check output#Colored findings]]
  it('colors locations, links and the error count, and strips to the plain findings', async () => {
    colorOn();
    const colored = await tgIn(FORCED, SEEDED, 'check');
    const plain = await tgIn(FORCED, SEEDED, 'check', '--no-color');
    expect(colored.code).toBe(1);
    expect(plain.out).not.toMatch(SGR);
    expect(colored.out).toMatch(/\x1b\[90mlat\.md\/[^\x1b]*:\d+\x1b\[39m: /);
    expect(colored.out).toMatch(/\x1b\[36m\[\[[^\]]*\]\]\x1b\[39m/);
    expect(colored.out).toMatch(/\x1b\[31m\d+ errors? found\x1b\[39m/);
    const stripped = stripVTControlCharacters(colored.out);
    expect(findings(stripped)).toEqual(findings(plain.out));
    expect(stripped.trimEnd().split('\n').at(-1)).toBe(plain.out.trimEnd().split('\n').at(-1));
  });

  // @tg: verifies:: [[tests/tg-check#Colored output#Colored success]] {level: unit}
  // @lat: [[tests/tg-check#Colored output#Colored success]]
  // @tg: verifies:: [[openspec:tg-check#Colored check output#Colored success]]
  it('prints the success line in green', async () => {
    colorOn();
    const r = await tgIn(FORCED, REPO, 'check');
    expect(r.code).toBe(0);
    expect(r.out).toContain('\x1b[32mAll checks passed\x1b[39m');
  });
});

// ---- parity with lat.md -------------------------------------------------------------

const hasLat = spawnSync('lat', ['--version'], { encoding: 'utf8' }).status === 0;

/** Intentional differences, each justified in lat.md/cli: tg accepts Node ES-module and CommonJS source extensions. */
const DIFFERENCES = [{ pattern: /\[\[[^\]]*\.(?:mjs|cjs|mts|cts)(?:#[^\]]*)?\]\] — .*$/, replacement: '[[<node-source-link>]] — <differs>' }];

function normalize(line: string): string {
  let l = line.trim();
  for (const d of DIFFERENCES) l = l.replace(d.pattern, d.replacement);
  return l;
}

function findings(text: string): string[] {
  const out: string[] = [];
  let cur: string[] | null = null;
  for (const raw of text.split('\n')) {
    if (raw.startsWith('- ')) {
      if (cur) out.push(normalize(cur[0]!));
      cur = [raw.slice(2)];
    } else if (cur && raw.startsWith('  ')) cur.push(raw);
    else if (raw === '' && cur) {
      out.push(normalize(cur[0]!));
      cur = null;
    }
  }
  if (cur) out.push(normalize(cur[0]!));
  return out.sort();
}

function latFindings(dir: string): string[] {
  const r = spawnSync('lat', ['check', '--no-color'], { cwd: dir, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  return findings(`${r.stdout}\n${r.stderr}`);
}

describe.skipIf(!hasLat)('parity with lat check', () => {
  // @tg: verifies:: [[tests/tg-check#Parity with lat.md#This repository]] {since: "2026-10-04", level: unit}
  // @lat: [[tests/tg-check#Parity with lat.md#This repository]]
  // @tg: verifies:: [[openspec:tg-check#Parity with lat.md#This repository]]
  it('agrees on this repository', async () => {
    const mine = findings((await tg(REPO, 'check', '--no-color')).out);
    expect(latFindings(REPO)).toEqual(mine);
    expect(mine).toEqual([]);
    // Two full checks of this repository exceed the 5 s default on CI runners.
  }, 60_000);

  // @tg: verifies:: [[tests/tg-check#Parity with lat.md#Seeded breakage]] {since: "2026-10-04", level: unit}
  // @lat: [[tests/tg-check#Parity with lat.md#Seeded breakage]]
  // @tg: verifies:: [[openspec:tg-check#Parity with lat.md#Seeded breakage]]
  it('reports the same findings on a seeded project', async () => {
    const lat = latFindings(SEEDED);
    expect(lat.length).toBeGreaterThanOrEqual(7);
    expect(findings((await tg(SEEDED, 'check', '--no-color')).out)).toEqual(lat);
  });

  // @tg: verifies:: [[tests/tg-check#Parity with lat.md#Upstream project]] {since: "2026-10-04", level: unit}
  // @lat: [[tests/tg-check#Parity with lat.md#Upstream project]]
  it('reports the same findings on a snapshot of the upstream lat.md project', async () => {
    const lat = latFindings(UPSTREAM);
    expect(lat.length).toBeGreaterThan(100);
    expect(findings((await tg(UPSTREAM, 'check', '--no-color')).out)).toEqual(lat);
  }, 60_000);
});

// @tg: verifies:: [[tests/code-layer#Derived code nodes#Vault untouched]] {since: "2026-10-04", level: unit}
// @lat: [[tests/code-layer#Derived code nodes#Vault untouched]]
// @tg: verifies:: [[openspec:code-layer#Derived code nodes#Vault untouched]]
it('tg cypher --code all reads the project without creating or changing any file', async () => {
  const { cpSync, mkdtempSync, readdirSync, statSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'tg-ro-'));
  cpSync(SEEDED, dir, { recursive: true });
  const snapshot = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? snapshot(join(d, e.name)) : [`${join(d, e.name)}:${statSync(join(d, e.name)).mtimeMs}:${statSync(join(d, e.name)).size}`]));
  const before = snapshot(dir);
  const r = await tg(dir, 'cypher', '--code', 'all', 'MATCH (c:CodeSymbol) RETURN c.name ORDER BY c.name');
  expect(r.code).toBe(0);
  expect(r.out).toContain('login');
  expect(r.out).toContain('other');
  expect(snapshot(dir)).toEqual(before);
});
