import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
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

// @lat: [[tests/tg-check#Locate and section#Text in the JSON]]
// @tg: verifies:: [[openspec:tg-check#Locate and section#Text in the JSON]] {level: integration}
it('section --json holds the text of the section, as it does for a requirement', async () => {
  const r = JSON.parse((await tg(SEEDED, 'section', '--json', 'login#Checks token')).out) as { text: string };
  expect(r.text).toBe('## Checks token\n\nCovered by a code reference.');
});

// @lat: [[tests/tg-check#Locate and section#Outgoing references]]
// @tg: verifies:: [[openspec:tg-check#Locate and section#Outgoing references]] {level: integration}
it('section lists links to requirements, elements and missing targets among its references', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tg-outgoing-'));
  const files = {
    'lat.md/notes.md': '# Notes\n\nNotes.\n\n## Cache\n\nSee [[openspec:auth#Login]], [[openspec:auth#Login#Good]], [[notes#^redis]], [[notes#Gone]], [[src/a.ts#gone]], [[src/a.ts#f]], [[src/a.ts#f]] and [[openspec:auth#Login]].\n\n## Other\n\n<option id="redis">Redis.</option>\n',
    'openspec/specs/auth/spec.md': '# auth\n\n## Requirements\n\n### Requirement: Login\nIt SHALL log in.\n\n#### Scenario: Good\n- **WHEN** good\n- **THEN** in\n',
    'src/a.ts': 'export function f() {}\n',
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  const r = JSON.parse((await tg(dir, 'section', 'notes#Cache', '--json')).out) as { outgoing: string[] };
  expect(r.outgoing).toEqual([
    '* [[openspec:auth#Login]] — It SHALL log in.',
    '* [[openspec:auth#Login#Good]] — - **WHEN** good - **THEN** in',
    '* [[lat.md/notes#^redis]] — <option>',
    '* [[notes#Gone]] (not found)',
    '* [[src/a.ts#gone]] (not found)',
    '* [[src/a.ts#f]] (src/a.ts:1-1)',
    '  | export function f() {}',
  ]);
  rmSync(dir, { recursive: true });
});

// @lat: [[tests/tg-check#Locate and section#Word inside a name]]
// @tg: verifies:: [[openspec:tg-check#Locate and section#Word inside a name]] {level: integration}
it('locate does not claim to have searched inside names and points to tg search', async () => {
  const none = await tg(SEEDED, 'locate', 'token');
  expect(none.code).toBe(1);
  expect(none.out).toBe('No sections matching "token" (no exact or fuzzy matches; to find a word inside names and text, use tg search)\n');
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
});

// @lat: [[tests/tg-check#Refs and expand#Unknown ref]]
// @tg: verifies:: [[openspec:tg-check#Refs and expand#Unknown ref]] {level: integration}
it('expand names a ref it cannot locate and asks for a correction', async () => {
  const bad = await tg(SEEDED, 'expand', '[[zzz]]');
  expect(bad.code).toBe(1);
  expect(bad.out).toContain('[[zzz]]');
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

// @lat: [[tests/cli-core#Cypher table]]
// @tg: verifies:: [[openspec:tg-cli#Cypher over the section graph#Nodes, edges and paths in the table]] {level: integration}
it('prints nodes by id and edges by type and properties in the cypher table', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tg-cypher-table-'));
  mkdirSync(join(dir, 'lat.md'));
  mkdirSync(join(dir, 'Types'));
  writeFileSync(join(dir, 'Types', 'types.md'), '---\nschemas:\n  Decision: {}\n---\n# Types\n');
  writeFileSync(join(dir, 'lat.md', 'lat.md'), '# Docs\n\nAll.\n\n- [[dec]]\n');
  writeFileSync(join(dir, 'lat.md', 'dec.md'), '---\ntype: Decision\n---\n# Dec\n\nDecisions.\n\n## New\n\nNew.\n\n- -contradicts:: [[dec#Old]] {ticket: "T-1"}\n\n## Old\n\nOld.\n');
  const row = async (query: string) => (await tg(dir, 'cypher', query)).out.split('\n')[2];
  const edge = '-contradicts {"ticket":"T-1"}';
  expect(await row('MATCH (a)-[r:contradicts]->(b) RETURN a, r, b')).toBe(`lat.md/dec#Dec#New | ${edge} | lat.md/dec#Dec#Old`);
  expect(await row('MATCH p = (b)<-[:contradicts]-(a) RETURN p')).toBe(`lat.md/dec#Dec#Old <-[${edge}]- lat.md/dec#Dec#New`);
  expect(await row('MATCH (a)-[r:contradicts]->(b) RETURN collect(a), {to: b}, [1, null]')).toBe('["lat.md/dec#Dec#New"] | {"to":"lat.md/dec#Dec#Old"} | [1,null]');
  rmSync(dir, { recursive: true });
});

describe('tg edges', () => {
  const TG = '@' + 'tg:';
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
  const project = (files: Record<string, string>): string => {
    const root = mkdtempSync(join(tmpdir(), 'tg-edges-'));
    dirs.push(root);
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    return root;
  };
  const NOTES = '# My Notes\n\nNotes.\n\n## Retry\n\nAgain.\n\n<option id="redis">\n\nRedis.\n\n</option>\n';

  // @lat: [[tests/cli-core#Edge listing#Targets by their ids]]
  // @tg: verifies:: [[openspec:tg-cli#List annotation edges#Target ids as written]] {level: integration}
  it('prints targets by the ids the other commands use', async () => {
    const dir = project({
      'lat.md/notes.md': NOTES,
      'src/a.ts': `// ${TG} implements:: [[notes#Retry]]\nexport function f() {}\n// ${TG} implements:: [[notes#^redis]]\nexport function g() {}\n`,
    });
    const r = await tg(dir, 'edges', '--json');
    expect((JSON.parse(r.out) as { target: string }[]).map((e) => e.target)).toEqual(['lat.md/notes#My Notes#Retry', 'lat.md/notes#^redis']);
  });

  // @lat: [[tests/cli-core#Edge listing#Files under a path]]
  // @tg: verifies:: [[openspec:tg-cli#List annotation edges#Files under a path]] {level: integration}
  it('takes --file as a path and matches whole file and folder names', async () => {
    const source = `// ${TG} implements:: [[notes#Retry]]\nexport function f() {}\n`;
    const dir = project({ 'lat.md/notes.md': NOTES, 'src/auth/a.ts': source, 'src/authority.ts': source });
    const sources = async (file: string) => (JSON.parse((await tg(dir, 'edges', '--json', '--file', file)).out) as { source: string }[]).map((e) => e.source);
    for (const file of ['src/auth', 'src/auth/', './src/auth', join(dir, 'src/auth'), 'src/auth/a.ts', 'src/auth/a.ts#f']) expect(await sources(file), file).toEqual(['src/auth/a.ts#f']);
    expect(await sources('.')).toHaveLength(2);
    expect(await sources('src/au')).toEqual([]);
  });
});

describe('spec ids in the reading commands', () => {
  const TG = '@' + 'tg:';
  const FILES: Record<string, string> = {
    'lat.md/lat.md': '# Index\n\nEverything.\n\n- [[auth]]\n',
    'lat.md/auth.md': '# Auth\n\nLogging in.\n\n## Token refresh\n\nHow [[openspec:auth#Token refresh]] works here.\n',
    'openspec/specs/auth/spec.md': `# auth

## Requirements

### Requirement: Token refresh
The system SHALL refresh tokens.

It SHALL also rotate them.

#### Scenario: Expired token
- **WHEN** the token is expired
- **THEN** a new one is given

#### Scenario: Stolen token
- **WHEN** a token is used twice
- **THEN** the session ends
`,
    'src/auth.ts': `// ${TG} implements:: [[openspec:auth#Token refresh]]\nexport function refresh() {}\n`,
  };
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
  const project = (): string => {
    const root = mkdtempSync(join(tmpdir(), 'tg-spec-ids-'));
    dirs.push(root);
    for (const [path, text] of Object.entries(FILES)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    return root;
  };

  // @lat: [[tests/tg-check#Spec ids#Requirement by id]]
  // @tg: verifies:: [[openspec:tg-check#Spec ids in locate and section#Requirement by id]] {level: integration}
  it('prints a requirement whole, with its scenarios and what references it', async () => {
    const r = await tg(project(), 'section', 'openspec:auth#Token refresh');
    expect(r.code).toBe(0);
    expect(r.out).toContain('[[openspec:auth#Token refresh]] (openspec/specs/auth/spec.md:5-8)');
    for (const text of ['It SHALL also rotate them.', 'the token is expired', 'the session ends', '[[lat.md/auth#Auth#Token refresh]]', '* src/auth.ts:1']) expect(r.out).toContain(text);
    const json = JSON.parse((await tg(project(), 'section', '--json', '[[openspec:auth#token refresh]]')).out);
    expect(json).toMatchObject({ id: 'openspec:auth#Token refresh', file: 'openspec/specs/auth/spec.md', startLine: 5, scenarios: [{ startLine: 10 }, { startLine: 14 }], referencedByCode: [{ file: 'src/auth.ts', line: 1 }] });
  });

  // @lat: [[tests/tg-check#Spec ids#Scenario by id]]
  // @tg: verifies:: [[openspec:tg-check#Spec ids in locate and section#Scenario by id]] {level: integration}
  it('prints only the steps of a scenario', async () => {
    const r = await tg(project(), 'section', 'openspec:auth#Token refresh#Expired token');
    expect(r.code).toBe(0);
    expect(r.out).toContain('(openspec/specs/auth/spec.md:10-12)');
    expect(r.out).toContain('a new one is given');
    expect(r.out).not.toMatch(/SHALL|session ends/);
  });

  // @lat: [[tests/tg-check#Spec ids#Locate by name]]
  // @tg: verifies:: [[openspec:tg-check#Spec ids in locate and section#Locate by name]] {level: integration}
  it('locates the section first, then the requirement of the same name', async () => {
    const root = project();
    const ids = async (...args: string[]) => (JSON.parse((await tg(root, 'locate', '--json', ...args)).out) as { id: string }[]).map((m) => m.id);
    expect(await ids('Token refresh')).toEqual(['lat.md/auth#Auth#Token refresh', 'openspec:auth#Token refresh']);
    expect(await ids('openspec:auth#Token refresh')).toEqual(['openspec:auth#Token refresh']);
    expect(await ids('stolen')).toEqual(['openspec:auth#Token refresh#Stolen token']);
    expect((await tg(root, 'locate', 'Expired token')).out).toContain('* Scenario: [[openspec:auth#Token refresh#Expired token]] (name match)\n  Defined in openspec/specs/auth/spec.md:10-12');
  });

  // @lat: [[tests/tg-check#Spec ids#Section named like the requirement]]
  // @tg: verifies:: [[openspec:tg-check#Spec ids in locate and section#Section named like the requirement]] {level: integration}
  it('does not take a similar section for a spec id', async () => {
    const root = project();
    writeFileSync(join(root, 'lat.md/lat.md'), '# Index\n\nEverything.\n\n- [[auth]]\n- [[specauth]]\n');
    writeFileSync(join(root, 'lat.md/specauth.md'), '# Specauth\n\nTests.\n\n## Token refresh\n\nSection text.\n');
    const r = await tg(root, 'section', 'openspec:auth#Token refresh');
    expect(r.out).toContain('It SHALL also rotate them.');
    expect(r.out).not.toContain('Section text.');
    // A name still gives the section.
    expect((await tg(root, 'section', 'specauth#Token refresh')).out).toContain('Section text.');
  });

  // @lat: [[tests/tg-check#Spec ids#References of a requirement]]
  // @tg: verifies:: [[openspec:tg-check#Refs and expand#References of a requirement]] {level: integration}
  it('lists the sections and code that reference a requirement', async () => {
    const root = project();
    const r = await tg(root, 'refs', 'openspec:auth#token refresh');
    expect(r.code).toBe(0);
    expect(r.out).toContain('## References to "openspec:auth#Token refresh"');
    expect(r.out).toContain('[[lat.md/auth#Auth#Token refresh]]');
    expect(r.out).toContain('* src/auth.ts:1');
    expect((await tg(root, 'refs', '--scope', 'md', 'openspec:auth#Token refresh')).out).not.toContain('src/auth.ts');
    expect((await tg(root, 'refs', '--scope', 'code', 'openspec:auth#Token refresh')).out).not.toContain('lat.md/auth');
    expect(JSON.parse((await tg(root, 'refs', '--json', 'openspec:auth#Token refresh')).out)).toMatchObject({ id: 'openspec:auth#Token refresh', sections: ['lat.md/auth#Auth#Token refresh'], code: [{ file: 'src/auth.ts', line: 1, edges: ['implements'] }] });
    expect((await tg(root, 'refs', 'openspec:auth#Token refresh#Expired token')).out).toContain('No references found.');
    const near = await tg(root, 'refs', 'openspec:auth#Token refrsh');
    expect([near.code, near.out.includes('did you mean "openspec:auth#Token refresh"?')]).toEqual([1, true]);
  });

  // @lat: [[tests/tg-check#Spec ids#Expand a spec id]]
  // @tg: verifies:: [[openspec:tg-check#Refs and expand#Expand a spec id]] {level: integration}
  it('expands the id of a requirement or scenario', async () => {
    const root = project();
    const r = await tg(root, 'expand', 'see [[openspec:auth#token refresh]] and [[auth#Token refresh]]');
    expect(r.code).toBe(0);
    expect(r.out).toContain('see [[openspec:auth#Token refresh]] and [[lat.md/auth#Auth#Token refresh]]');
    expect(r.out).toContain('    * openspec/specs/auth/spec.md:5-8\n    * The system SHALL refresh tokens.\n');
    const json = JSON.parse((await tg(root, 'expand', '--json', '[[openspec:auth#Token refresh#Expired token]]')).out);
    expect(json).toMatchObject({ refs: [{ id: 'openspec:auth#Token refresh#Expired token', location: 'openspec/specs/auth/spec.md:10-12' }], unresolved: [] });
  });

  // @lat: [[tests/tg-check#Spec ids#Unknown spec ref]]
  // @tg: verifies:: [[openspec:tg-check#Refs and expand#Unknown spec ref]] {level: integration}
  it('suggests the nearest requirement for an unknown spec ref', async () => {
    const r = await tg(project(), 'expand', '[[openspec:auth#Token refrsh]]');
    expect(r.code).toBe(1);
    expect(r.out).toContain('did you mean "openspec:auth#Token refresh"?');
    expect(r.out).toContain('Ask the user to correct the reference.');
  });

  // @lat: [[tests/tg-check#Spec ids#Unknown spec id]]
  // @tg: verifies:: [[openspec:tg-check#Spec ids in locate and section#Unknown spec id]] {level: integration}
  it('suggests the nearest requirement for an unknown spec id', async () => {
    const root = project();
    const near = await tg(root, 'section', 'openspec:auth#Token refrsh');
    expect([near.code, near.err]).toEqual([1, '']);
    expect(near.out).toContain('did you mean "openspec:auth#Token refresh"?');
    const none = await tg(root, 'section', 'openspec:auth#Nothing');
    expect(none.code).toBe(1);
    expect(none.out).not.toContain('did you mean');
    expect((await tg(root, 'locate', 'openspec:auth#Token refrsh')).out).toContain('did you mean "openspec:auth#Token refresh"?');
  });
});
