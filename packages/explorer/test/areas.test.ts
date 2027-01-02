import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import type { Server } from 'node:http';
import { basename, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Project } from '../../cli/src/project.mjs';
import { buildSite } from '../src/build.mjs';
import { start } from '../src/command.mjs';
import { LiveProject } from '../src/live.mjs';
import { Model } from '../src/model.mjs';
import { explorerServer } from '../src/server.mjs';
import { AREAS, areasOf, SHOW_ALL } from '../src/show.js';
import type { Area, Index, Requirement, Show } from '../src/types.js';
import { ask, makeProject, portOf, PROJECT, removeProjects, TG, write } from './support/project.js';

const open: Server[] = [];
afterEach(async () => {
  for (const s of open.splice(0)) await new Promise((done) => s.close(done));
  removeProjects();
});

const ASSETS = { js: 'app()', css: 'body{}', licenses: 'MIT' };
const WORDS = [{ word: 'token', section: 'secret docs file#Secret docs section' }];

/**
 * A project in which every path, name and text of an area holds "secret <area>", in some spelling. Included text stays
 * as written, so the code names a section only where the docs are not what is left out.
 */
function files(out: Area): Record<string, string | null> {
  const section = '[[secret docs file#Secret docs section]]';
  const link = out === 'docs' ? '' : `// ${TG} implements:: ${section}\n`;
  const spec = (s: string): string => s.replace(', as [[auth#Sessions]] explains,', '');
  return {
    ...Object.fromEntries(Object.keys(PROJECT).filter((f) => /^(lat\.md|docs|src|test)\//.test(f)).map((f) => [f, null])),
    'openspec/specs/auth/spec.md': spec(PROJECT['openspec/specs/auth/spec.md']!),
    'lat.md/lat.md': '# Docs\n\nDocs.\n',
    'lat.md/secret docs file.md': `---\nopenspec: [auth, "auth#Log out"]\n---\n# Secret docs title\n\nA secret docs token.\n\n## Secret docs section\n\nA secret docs text on [[openspec:auth#Check token]].\n\n- motivated_by:: [[secret docs file#Secret docs reason]]\n\n## Secret docs reason\n\nA secret docs reason.\n`,
    'docs/adr/0001-secret-docs-record.md': '# 1. Secret docs record\n\n## Status\n\nAccepted\n\n## Context\n\nSecret docs cookies.\n\n## Decision\n\nSecret docs choice.\n',
    'src/secret-code.ts': `// secret code comment\n// ${TG} implements:: [[openspec:auth#Check token]]\n${link}export function secretCode() {}\n\n// ${TG} refines:: [[openspec:auth#Log out]]\nexport const secretCodeValue = 1;\n`,
    'test/secret-test.test.ts': `// ${TG} verifies:: [[openspec:auth#Check token#Valid token]]\n${link.replace('implements', 'verifies')}it('has a secret test name', () => {});\n\n// ${TG} verifies:: [[openspec:auth#Log out]]\nit('has another secret test name', () => {});\n`,
    'src/secret_test_inside.rs': `// secret test helper\n\n// ${TG} verifies:: [[openspec:audit#Refusals logged#Logged]]\n#[test]\nfn secret_test_logs() {}\n`,
  };
}
const SECRET: Record<Area, RegExp> = { code: /secret[ _-]?code/i, test: /secret[ _-]?test/i, docs: /secret[ _-]?docs/i };

const at = (area: Area, level: 'off' | 'stats'): Show => ({ ...SHOW_ALL, [area]: level });
const CASES = AREAS.flatMap((area) => (['off', 'stats'] as const).map((level) => [area, level] as const));

/** Every file of a build, without the name of the folder the project is in. */
function built(root: string, show: Show): Record<string, string> {
  const { files: site } = buildSite(new Model(new Project(root), WORDS, show), ASSETS, '1.2.3');
  const data = [...site].filter(([f]) => f.startsWith('data/')).map(([f, text]) => [f, text.replaceAll(basename(root), 'project')]);
  return Object.fromEntries(data) as Record<string, string>;
}
const all = (site: Record<string, string>): string => Object.entries(site).flat().join('\n');

const written = (dir: string): string =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' }).map((f) => (statSync(join(dir, f)).isFile() ? `${f}\n${readFileSync(join(dir, f), 'utf8')}` : f)).join('\n');

async function explore(cwd: string, ...argv: string[]) {
  let out = '';
  let err = '';
  const r = await start(argv, { cwd, out: (t) => (out += t), err: (t) => (err += t), assets: ASSETS, version: '1.2.3', defaultPort: 20000 + Math.floor(Math.random() * 30000) });
  if ('server' in r) open.push(r.server);
  return { ...r, out, err };
}

describe('areas left out', () => {
  // @tg: verifies:: [[openspec:explorer-static-site#Areas left out#Absent from the site]]
  // @lat: [[tests/tg-explorer#Areas left out#Absent from the site]]
  it.each(CASES)('puts no name, path or text of %s at %s into a build', (area, level) => {
    const root = makeProject(files(area));
    // Else the search below would prove nothing.
    for (const a of AREAS) expect(all(built(root, SHOW_ALL))).toMatch(SECRET[a]);
    const site = all(built(root, at(area, level)));
    expect(site).not.toMatch(SECRET[area]);
    for (const other of AREAS.filter((a) => a !== area)) expect(site).toMatch(SECRET[other]);
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Areas left out#Absent from the server]]
  // @lat: [[tests/tg-explorer#Areas left out#Absent from the server]]
  it.each(CASES)('answers no request with a name, path or text of %s at %s', async (area, level) => {
    const root = makeProject(files(area));
    const full = new Model(new Project(root), WORDS);
    const server = explorerServer(new LiveProject(root, WORDS, () => at(area, level)), ASSETS, null);
    open.push(server);
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const index = full.index(1, null);
    const items = index.capabilities.flatMap((c) => c.items);
    const urls = [
      '/api/index', '/api/word?word=token',
      ...items.flatMap((i) => [`/api/requirement?id=${encodeURIComponent(i.id)}`, `/api/requirement?id=${encodeURIComponent(i.id)}&change=${i.change ?? ''}`]),
      ...index.capabilities.map((c) => `/api/capability?id=openspec:${c.name}`),
      ...index.docs.flatMap((d) => [d.id, ...d.sections.map((s) => s.id)]).map((id) => `/api/doc?id=${encodeURIComponent(id)}`),
      ...full.files().flatMap((f) => [`/api/source?at=${encodeURIComponent(f)}&whole=1`, `/api/source?at=${encodeURIComponent(f)}:4`, `/api/markdown?at=${encodeURIComponent(f)}:5`]),
      ...['secret', 'secretCode', 'has a secret', 'docs section', 'rs'].map((q) => `/api/search?q=${encodeURIComponent(q)}`),
    ];
    for (const url of urls) {
      const { text } = await ask(portOf(server), url);
      if (!SECRET[area].test(text)) continue;
      // Only the path that was asked for, in the answer that a path without a file gets too.
      const path = decodeURIComponent(/at=([^&]*)/.exec(url)?.[1] ?? '').replace(/:\d+$/, '');
      expect(path, url).not.toBe('');
      const none = await ask(portOf(server), url.replace(encodeURIComponent(path), 'no/such.file'));
      expect({ url, text: text.replaceAll(path, 'no/such.file') }).toEqual({ url, text: none.text });
    }
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Areas left out#As if it were not there]]
  // @lat: [[tests/tg-explorer#Areas left out#As if it were not there]]
  it.each(AREAS)('builds the same with %s off as without its files', (area) => {
    const own = Object.fromEntries(Object.entries(files(area)).filter(([f]) => SECRET[area].test(f)).map(([f]) => [f, null]));
    expect(Object.keys(own).length).toBeGreaterThan(0);
    const show = at(area, 'off');
    expect(built(makeProject(files(area)), show)).toEqual(built(makeProject({ ...files(area), ...own }), show));
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Areas left out#Only counted]]
  // @lat: [[tests/tg-explorer#Areas left out#Only counted]]
  it.each(AREAS)('builds the same with %s at stats whatever its files are called and say', (area) => {
    const before = files(area);
    const own = new RegExp(SECRET[area].source, 'gi');
    const after = Object.fromEntries(Object.entries(before).map(([f, text]) => [f.replace(own, (m) => m.replace(/secret/i, 'other')), text && text.replace(own, (m) => m.replace(/secret/i, 'other'))]));
    expect(after).not.toEqual(before);
    const show = at(area, 'stats');
    const site = built(makeProject(before), show);
    const words = WORDS[0]!.section;
    WORDS[0]!.section = area === 'docs' ? words.replaceAll('secret', 'other').replaceAll('Secret', 'other') : words;
    expect(built(makeProject(after), show)).toEqual(site);
    WORDS[0]!.section = words;
    const off = new Model(new Project(makeProject(before)), [], at(area, 'off')).requirement('openspec:auth#Check token', null);
    const counted = new Model(new Project(makeProject(before)), [], show).requirement('openspec:auth#Check token', null);
    const counts = (r: typeof off): unknown => { const q = (r as { ok: Requirement }).ok; return { code: q.codeCount, test: q.scenarios[0]!.testCount, docs: q.explained }[area]; };
    expect([counts(off), counts(counted)]).toEqual([null, 1]);
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Areas left out#Fuller build replaced]]
  // @lat: [[tests/tg-explorer#Areas left out#Fuller build replaced]]
  it('leaves nothing of a fuller build behind and says what the new one holds', async () => {
    const root = makeProject(files('docs'));
    const site = join(root, '.tg/dist/explorer');
    await explore(root, 'build');
    for (const a of AREAS) expect(written(site)).toMatch(SECRET[a]);
    const r = await explore(root, 'build', '--include-code', 'off', '--include-tests=off', '--include-design', 'stats');
    expect(r).toMatchObject({ exit: 0, err: '' });
    expect(r.out).toContain('Everyone who can open the site can read them.\nOnly counted: docs.\nLeft out: code and tests.\n');
    expect(r.out).not.toContain('doc section');
    for (const a of AREAS) expect(written(site)).not.toMatch(SECRET[a]);
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Areas left out#Switches set]]
  // @lat: [[tests/tg-explorer#Areas left out#Switches set]]
  it('takes each switch from the config file, and from the command line before that', async () => {
    const root = makeProject({ '.tg/explorer.json': '{ "includeCode": "stats", "includeDesign": "off" }' });
    const shown = async (...argv: string[]): Promise<Show> => {
      const r = await explore(root, ...argv);
      if ('server' in r) return (JSON.parse((await ask(r.port, '/api/index')).text) as Index).show;
      return (JSON.parse(readFileSync(join(root, '.tg/dist/explorer/data/index.json'), 'utf8')) as Index).show;
    };
    for (const command of ['dev', 'build']) {
      expect(await shown(command)).toEqual({ code: 'stats', test: 'full', docs: 'off' });
      expect(await shown(command, '--include-code', 'full', '--include-tests=stats')).toEqual({ code: 'full', test: 'stats', docs: 'off' });
    }
    rmSync(join(root, '.tg/dist'), { recursive: true });
    for (const [argv, name] of [[['build', '--include-code', 'none'], 'none'], [['--include-design='], '--include-design'], [['preview', '--include-tests', 'off'], '--include-tests'], [['--docs', 'off'], '--docs']] as const) {
      const r = await explore(root, ...argv);
      expect(r).toMatchObject({ exit: 2, out: '' });
      expect(r.err).toContain(name);
    }
    expect((await explore(root, '--host', '--port', String(20000 + Math.floor(Math.random() * 30000)))).out).toContain("can read the project's specs and tests.");
    write(root, '.tg/explorer.json', '{ "includeTests": true }');
    for (const command of ['dev', 'build']) expect((await explore(root, command)).err).toContain('.tg/explorer.json: "includeTests" must be "off", "stats", "full"');
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Areas left out#Changed while running]]
  // @lat: [[tests/tg-explorer#Areas left out#Changed while running]]
  it('follows the config file while it runs, and keeps the last levels when that breaks', async () => {
    const root = makeProject();
    const r = await explore(root);
    if (!('server' in r)) throw new Error(r.err);
    const index = async (until: (i: Index) => boolean): Promise<Index> => {
      for (;;) {
        const i = JSON.parse((await ask(r.port, '/api/index')).text) as Index;
        if (until(i)) return i;
        await new Promise((done) => setTimeout(done, 100));
      }
    };
    mkdirSync(join(root, '.tg'), { recursive: true });
    write(root, '.tg/explorer.json', '{ "includeDesign": "off" }');
    expect(await index((i) => i.show.docs === 'off')).toMatchObject({ docs: [], error: null });
    write(root, '.tg/explorer.json', '{ "includeDesign": "of');
    const broken = await index((i) => i.error !== null);
    expect(broken).toMatchObject({ docs: [], show: { docs: 'off' } });
    expect((await ask(r.port, '/api/doc?id=auth%23Sessions')).status).toBe(404);
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Areas left out#Area of a file]]
  // @lat: [[tests/tg-explorer#Areas left out#Area of a file]]
  it('tells the areas of a file by its path, and by tests written into it', () => {
    const known = { openspec: new Set(['openspec/specs/a/spec.md']), docs: new Set(['lat.md/a.md', 'specs/001/spec.md']) };
    const of = (file: string, text = ''): string => areasOf(file, known, () => text).join(' ');
    expect(of('openspec/specs/a/spec.md')).toBe('');
    for (const f of ['lat.md/a.md', 'specs/001/spec.md', 'README.md', 'openspec/changes/a/design.md']) expect(of(f), f).toBe('docs');
    for (const f of ['test/a.ts', 'src/a.test.ts', 'src/a.spec.mts', 'pkg/a_test.go', 'tests/conftest.py', 'test_a.py', 'src/FooTest.java', 'src/__tests__/a.js', 'spec/models/a.rb']) expect(of(f), f).toBe('test');
    for (const f of ['src/latest.ts', 'src/contest/a.ts', 'src/a.ts', 'requirements.txt', 'src/testing.py']) expect(of(f, 'const a = 1;\nlatest();\n'), f).toBe('code');
    for (const t of ['#[cfg(test)]\nmod tests {}', "  it('works', () => {});", 'def test_a():', 'func TestA(t *testing.T) {}', `// ${TG} verifies:: [[openspec:a#B]]`]) expect(of('src/a.rs', `fn a() {}\n${t}\n`), t).toBe('code test');
  });
});
