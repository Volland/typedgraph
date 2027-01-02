import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import type { Server } from 'node:http';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { run } from '../../cli/src/cli.mjs';
import '../../cli/src/commands/index.mjs';
import { buildSite } from '../src/build.mjs';
import { builtAnswers } from '../src/built.js';
import { parseOptions, start } from '../src/command.mjs';
import { dataPath, MARKER } from '../src/folder.js';
import { LiveProject } from '../src/live.mjs';
import { explorerServer } from '../src/server.mjs';
import type { Index, SearchHit } from '../src/types.js';
import { ask, makeProject, portOf, removeProjects, TG, write } from './support/project.js';

const open: Server[] = [];
afterEach(async () => {
  for (const s of open.splice(0)) await new Promise((done) => s.close(done));
  removeProjects();
});

const ASSETS = { js: 'app()', css: 'body{}', licenses: 'MIT' };

async function explore(cwd: string, ...argv: string[]) {
  let out = '';
  let err = '';
  const r = await start(argv, { cwd, out: (t) => (out += t), err: (t) => (err += t), assets: ASSETS, version: '1.2.3', defaultPort: 20000 + Math.floor(Math.random() * 30000) });
  if ('server' in r) open.push(r.server);
  return { ...r, out, err };
}

/** Every file under a folder with its content. */
const contents = (dir: string): Record<string, string> =>
  Object.fromEntries(readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(join(dir, f)).isFile()).sort().map((f) => [f.replace(/\\/g, '/'), readFileSync(join(dir, f), 'utf8')]));

describe('a static build', () => {
  // @tg: verifies:: [[openspec:explorer-static-site#Commands#No command]]
  // @tg: verifies:: [[openspec:explorer-static-site#Commands#Unknown command]]
  // @lat: [[tests/tg-explorer#Static build#Command choice]]
  it('runs dev without a command and names a command or option that does not exist', async () => {
    const root = makeProject();
    expect(parseOptions([])).toMatchObject({ command: 'dev' });
    expect(parseOptions(['--port', '5000'])).toEqual(parseOptions(['dev', '--port', '5000']));
    for (const argv of [[], ['dev']]) {
      const r = await explore(root, ...argv);
      if (!('server' in r)) throw new Error(r.err);
      expect((JSON.parse((await ask(r.port, '/api/index')).text) as Index).capabilities).toHaveLength(2);
    }
    for (const [argv, name] of [[['serve'], 'serve'], [['build', '--port', '5000'], '--port'], [['build', '--host'], '--host'], [['--out', 'x'], '--out'], [['build', 'x'], 'x']] as const) {
      const r = await explore(root, ...argv);
      expect(r).toMatchObject({ exit: 2, out: '' });
      expect(r.err).toContain(name);
    }
    expect(existsSync(join(root, '.tg/dist'))).toBe(false);
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Build command#Site written]]
  // @tg: verifies:: [[openspec:explorer-static-site#Build command#Built twice]]
  // @lat: [[tests/tg-explorer#Static build#Site written]]
  it('writes the site, says where it is, and gives the same files again', async () => {
    const root = makeProject();
    const r = await explore(root, 'build');
    expect(r).toMatchObject({ exit: 0, err: '' });
    expect(r.out).toMatch(/into \.tg\/dist\/explorer .*4 requirements, 4 doc sections/);
    expect(r.out).toContain('npx @typedgraph/explorer preview\n');
    const site = contents(join(root, '.tg/dist/explorer'));
    expect(Object.keys(site)).toEqual(expect.arrayContaining(['index.html', 'requirements/index.html', 'docs/index.html', 'source/index.html', 'app.js', 'app.css', '.nojekyll', 'THIRD-PARTY-LICENSES.txt']));
    expect(site['index.html']).toMatch(/src="\.\/app\.js\?v=\w+"/);
    expect(site['docs/index.html']).toMatch(/src="\.\.\/app\.js\?v=\w+"/);
    expect(site['index.html']).toContain("script-src 'self'");
    const there = await explore(join(root, 'src'), 'build', '--out', "../it's a site");
    expect(there.out).toContain(`preview --out '../it'\\''s a site'`);
    expect(contents(join(root, "it's a site"))).toEqual(site);
    expect(contents(join(root, '.tg/dist/explorer'))).toEqual(site);
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Same pages as dev#Same answers]]
  // @lat: [[tests/tg-explorer#Static build#Same answers]]
  it('answers every question as the server does', async () => {
    const root = makeProject({
      'src/long file.ts': `${'// filler\n'.repeat(200)}// ${TG} implements:: [[openspec:auth#Log out]]\nexport function out() {\n  return 1;\n}\n${'// more\n'.repeat(200)}`,
      'src/a.bin.ts': 'a\0b',
    });
    const words = [{ word: 'token', section: 'auth#Sessions' }];
    // Its search is by name, as that of a build.
    const live = new LiveProject(root, words, undefined, () => 'off');
    const server = explorerServer(live, ASSETS, null);
    open.push(server);
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { files } = buildSite(live.model, ASSETS, '1.2.3');
    const answer = builtAnswers(async (path) => (files.has(`data/${path}`) ? (JSON.parse(files.get(`data/${path}`)!) as unknown) : null));

    const index = JSON.parse((await ask(portOf(server), '/api/index')).text) as Index;
    const urls = ['/api/index', '/api/word?word=Token', '/api/word?word=nope', '/api/requirement?id=openspec:auth%23Chek+token', '/api/requirement?id=OPENSPEC:auth%23check+token%23valid+token', '/api/requirement?id=openspec:auth%23Check+token&change=gone', '/api/markdown?at=src/auth.ts:1'];
    const items = index.capabilities.flatMap((c) => c.items);
    expect(items.filter((i) => i.change)).toHaveLength(2);
    for (const i of items) urls.push(`/api/requirement?id=${encodeURIComponent(i.id)}`, ...(i.change ? [`/api/requirement?id=${encodeURIComponent(i.id)}&change=${i.change}`] : []));
    for (const c of [...index.capabilities.map((c) => c.name), 'AUTH', 'aut', '']) urls.push(`/api/capability?id=openspec:${c}`);
    for (const d of index.docs) for (const id of [d.id, ...d.sections.map((s) => s.id)]) urls.push(`/api/doc?id=${encodeURIComponent(id)}`);
    for (const f of [...live.model.files(), '.env', '../x']) {
      if (f === 'src/a.bin.ts') continue;
      for (const at of [f, `${f}:1`, `${f}:3`, `${f}:12`, `${f}:201`, `${f}:9999`]) urls.push(`/api/source?at=${encodeURIComponent(at)}`, `/api/source?at=${encodeURIComponent(at)}&whole=1`);
      if (f.endsWith('.md')) for (const n of [1, 5, 8, 14, 21]) urls.push(`/api/markdown?at=${encodeURIComponent(f)}:${n}`);
    }
    for (const q of ['token', 'verify', 'sessions auth', 'auth.ts', '']) urls.push(`/api/search?q=${encodeURIComponent(q)}`);
    expect(urls.length).toBeGreaterThan(150);
    const served = await Promise.all(urls.map(async (u) => [u, await ask(portOf(server), u)] as const));
    for (const [url, r] of served) {
      const a = await answer(url);
      expect({ url, ...JSON.parse(JSON.stringify(a)) }).toEqual({ url, [r.status === 200 ? 'ok' : 'missing']: JSON.parse(r.text) });
    }
    // A file that cannot be shown is not there at all.
    expect(await answer('/api/source?at=src/a.bin.ts')).toHaveProperty('missing');
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Build command#Kept out of git]]
  // @lat: [[tests/tg-explorer#Static build#Kept out of git]]
  it('keeps the default folder out of git and leaves the ignore files of the project alone', async () => {
    const root = makeProject({ '.tg/.gitignore': 'sessions/\n' });
    const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
    git('init', '-q');
    git('add', '-A');
    const before = git('status', '--porcelain');
    await explore(root, 'build');
    expect(git('status', '--porcelain', '--untracked-files=all')).toBe(before);
    expect(readFileSync(join(root, '.tg/.gitignore'), 'utf8')).toBe('sessions/\n');
    expect(existsSync(join(root, '.tg/dist/explorer/.gitignore'))).toBe(false);
    write(root, '.tg/dist/.gitignore', '# mine\n');
    await explore(root, 'build');
    expect(readFileSync(join(root, '.tg/dist/.gitignore'), 'utf8')).toBe('# mine\n');
    await explore(root, 'build', '--out', 'public/site');
    expect(existsSync(join(root, 'public/.gitignore'))).toBe(false);
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Config file#Folder configured]]
  // @lat: [[tests/tg-explorer#Static build#Folder configured]]
  it('takes the folder from the config file, and from --out before that', async () => {
    const root = makeProject({ '.tg/explorer.json': '{ "$schema": "x", "out": "public/site" }' });
    // The path is the project's, wherever the command runs.
    const built = await explore(join(root, 'src'), 'build');
    expect(built).toMatchObject({ exit: 0, err: '' });
    expect(existsSync(join(root, 'public/site', MARKER))).toBe(true);
    expect(existsSync(join(root, '.tg/dist'))).toBe(false);
    expect((await explore(root, 'preview')).out).toContain('Previewing public/site\n');
    expect(await explore(root, 'build', '--out', 'other')).toMatchObject({ exit: 0 });
    expect(existsSync(join(root, 'other', MARKER))).toBe(true);
    for (const text of ['{}', '{ "out": "./.tg/dist/explorer/" }']) {
      write(root, '.tg/explorer.json', text);
      rmSync(join(root, '.tg/dist'), { recursive: true, force: true });
      await explore(root, 'build');
      expect(existsSync(join(root, '.tg/dist/explorer', MARKER))).toBe(true);
      expect(existsSync(join(root, '.tg/dist/.gitignore'))).toBe(true);
    }
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Config file#Broken config file]]
  // @lat: [[tests/tg-explorer#Static build#Broken config file]]
  it('names what is wrong in the config file and writes nothing', async () => {
    const root = makeProject();
    for (const [text, problem] of [['{', 'not valid JSON'], ['[]', 'JSON object'], ['{"outDir":"x"}', '"outDir"'], ['{"toString":1}', '"toString"'], ['{"out":1}', '"out" must be'], ['{"out":" "}', '"out" must be'], ['{"out":"."}', 'inside the project'], ['{"out":"../x"}', 'inside the project'], ['{"out":"a/../../x"}', 'inside the project'], [JSON.stringify({ out: join(root, 'x') }), 'inside the project'], ['{"includeDesign":"none"}', '"includeDesign" must be "off"']] as const) {
      write(root, '.tg/explorer.json', text);
      const before = contents(root);
      for (const command of ['dev', 'build', 'preview']) {
        const r = await explore(root, command);
        expect(r).toMatchObject({ exit: 2, out: '' });
        expect(r.err).toContain('.tg/explorer.json: ');
        expect(r.err).toContain(problem);
      }
      expect(contents(root)).toEqual(before);
    }
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Output folder kept safe#Folder with other files]]
  // @lat: [[tests/tg-explorer#Static build#Folder with other files]]
  it('leaves a folder with other files alone', async () => {
    const root = makeProject();
    const before = contents(root);
    for (const out of ['.', 'src', 'lat.md', 'src/auth.ts']) {
      const r = await explore(root, 'build', '--out', out);
      expect(r).toMatchObject({ exit: 2, out: '' });
      expect(r.err).not.toBe('');
    }
    expect(contents(root)).toEqual(before);
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Output folder kept safe#Earlier build replaced]]
  // @lat: [[tests/tg-explorer#Static build#Earlier build replaced]]
  it('drops the data of deleted files and keeps files that no build wrote', async () => {
    const root = makeProject();
    const out = join(root, '.tg/dist/explorer');
    mkdirSync(out, { recursive: true });
    await explore(root, 'build');
    write(out, 'CNAME', 'docs.example\n');
    expect(contents(out)).toHaveProperty(['data/source/src/auth.ts.json']);
    rmSync(join(root, 'src/auth.ts'));
    expect(await explore(root, 'build')).toMatchObject({ exit: 0 });
    expect(contents(out)).not.toHaveProperty(['data/source/src/auth.ts.json']);
    expect(contents(out)).toHaveProperty('CNAME', 'docs.example\n');
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Output folder kept safe#Build inside the project]]
  // @lat: [[tests/tg-explorer#Static build#Build inside the project]]
  it('does not take a build in the project for a part of it', async () => {
    const root = makeProject();
    const trace = async (): Promise<string> => {
      let out = '';
      await run(['trace', '--json'], { cwd: root, out: (t) => (out += t), err: () => {}, env: {}, interactive: false });
      return out;
    };
    const before = await trace();
    expect(before).toContain('src/auth.ts');
    await explore(root, 'build', '--out', 'public/site');
    expect(await trace()).toBe(before);
    const model = new LiveProject(root).model;
    expect(model.files()).toContain('src/auth.ts');
    expect(model.files().filter((f) => f.startsWith('public/'))).toEqual([]);
    expect(model.search('app.js')).toEqual([] satisfies SearchHit[]);
    const first = contents(join(root, 'public/site'));
    await explore(root, 'build', '--out', 'public/site');
    expect(contents(join(root, 'public/site'))).toEqual(first);
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Published content#Ignored file left out]]
  // @lat: [[tests/tg-explorer#Static build#Ignored file left out]]
  it('holds nothing of an ignored file and says who can read the rest', async () => {
    const root = makeProject();
    expect((await explore(root, 'build')).out).toContain('Everyone who can open the site can read them.');
    const site = Object.values(contents(join(root, '.tg/dist/explorer'))).join('\n');
    expect(site).toContain('verifyToken');
    expect(site).not.toContain('hunter2');
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Preview command#Build served]]
  // @lat: [[tests/tg-explorer#Static build#Build served]]
  it('serves the build as a static host does, and nothing outside it', async () => {
    const root = makeProject();
    await explore(root, 'build');
    const r = await explore(root, 'preview');
    if (!('server' in r)) throw new Error(r.err);
    expect(r.out).toContain(`http://localhost:${r.port}/`);
    expect(await ask(r.port, '/')).toMatchObject({ status: 200, text: readFileSync(join(root, '.tg/dist/explorer/index.html'), 'utf8') });
    expect((await ask(r.port, '/app.js?v=1')).headers['content-type']).toContain('text/javascript');
    expect(await ask(r.port, '/docs?id=a%23b')).toMatchObject({ status: 301, headers: { location: 'docs/?id=a%23b' } });
    expect((await ask(r.port, '/docs/?id=a')).status).toBe(200);
    for (const path of ['/nope', '/data/', '/../../src/auth.ts', '/%2e%2e/%2e%2e/src/auth.ts', '/..%2f..%2fsrc/auth.ts', '/%', '/%00']) expect((await ask(r.port, path)).status).toBe(404);
    expect((await ask(r.port, '/', { host: 'evil.example' })).status).toBe(403);
    expect((await ask(r.port, '/', { method: 'POST' })).status).toBe(405);
  });

  // @tg: verifies:: [[openspec:explorer-static-site#Preview command#Nothing built]]
  // @lat: [[tests/tg-explorer#Static build#Nothing built]]
  it('says to build first where there is no build', async () => {
    const root = makeProject();
    for (const argv of [['preview'], ['preview', '--out', 'src']]) {
      const r = await explore(root, ...argv);
      expect(r).toMatchObject({ exit: 2, out: '' });
      expect(r.err).toContain('Run the build command first');
    }
  });

  // @lat: [[tests/tg-explorer#Static build#Data file names]]
  it('gives every name a path that hosts and file systems take', () => {
    expect(dataPath('source', 'src/auth.ts')).toBe('source/src/auth.ts.json');
    expect(dataPath('source', 'a/.env x/[id].ts')).toBe('source/a/~2e~env~20~x/~5b~id~5d~.ts.json');
    const names = ['a b', 'a~20~b', 'a%20b', 'a/b', 'a~2f~b', '.a', '~2e~a', 'ä?', 'ä#', '../a'];
    expect(new Set(names.map((n) => dataPath('source', n))).size).toBe(names.length);
    for (const n of names) expect(dataPath('source', n)).not.toMatch(/\/\.|[ #?%]/);
    expect(MARKER.startsWith('.')).toBe(false);
  });
});
