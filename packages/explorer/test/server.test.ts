import { readdirSync, renameSync, statSync, symlinkSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { run } from '../../cli/src/cli.mjs';
import '../../cli/src/commands/index.mjs';
import { hitIcon, sectionIcon, symbolIcon, typeIcon } from '../src/icons.js';
import { links, parseOptions, start } from '../src/command.mjs';
import { highlightLines, linkComments, markdownLines } from '../src/highlight.mjs';
import { LiveProject } from '../src/live.mjs';
import { renderMarkdown, type LinkTargets } from '../src/markdown.js';
import { kindWord, NameSearch } from '../src/search.js';
import type { CapabilityView, Doc, Index, MarkdownFile, Requirement, SearchGroup, SearchHit, Source, TextHit, WordUse } from '../src/types.js';
import { helpFor } from '../src/help.js';
import { TextSearch, type Passage } from '../src/text.js';
import { linkWords } from '../src/words.js';
import { ask, makeProject, portOf, PROJECT, removeProjects, TG, write } from './support/project.js';

const open: { close(): unknown }[] = [];
afterEach(async () => {
  for (const s of open.splice(0)) await new Promise((done) => (s as Server).close(done));
  removeProjects();
});

async function explore(cwd: string, ...argv: string[]) {
  let out = '';
  let err = '';
  // Port 0 would be chosen by the system; a high first port keeps clear of an explorer that runs here.
  const r = await start(argv, { cwd, out: (t) => (out += t), err: (t) => (err += t), assets: { js: '', css: '' }, version: '1.2.3', defaultPort: 20000 + Math.floor(Math.random() * 30000) });
  if ('server' in r) open.push(r.server);
  return { ...r, out, err };
}

async function serve(cwd: string, ...argv: string[]) {
  const r = await explore(cwd, ...argv);
  if (!('server' in r)) throw new Error(r.err);
  const get = async <T>(path: string): Promise<T> => JSON.parse((await ask(r.port, path)).text) as T;
  return { ...r, get };
}

const CHECK = 'openspec:auth%23Check+token';

/** A server that holds a free port. */
async function takenPort(): Promise<number> {
  const s = createServer();
  open.push(s);
  await new Promise<void>((done) => s.listen(0, '127.0.0.1', done));
  return (s.address() as { port: number }).port;
}

describe('the command', () => {
  // @tg: verifies:: [[openspec:explorer#Start command#Started in a subfolder]]
  // @lat: [[tests/tg-explorer#Command#Started in a subfolder]]
  it('finds the project above the folder it runs in and prints a working link', async () => {
    const root = makeProject();
    const r = await serve(join(root, 'src'));
    expect(r.out).toContain(`http://localhost:${r.port}/`);
    expect((await ask(r.port, '/')).text).toContain('<title>Typed Graph Explorer</title>');
    expect((await ask(r.port, '/')).text).toContain('<div id="app">');
    expect((await r.get<Index>('/api/index')).capabilities.map((c) => c.name)).toEqual(['audit', 'auth']);
  });

  // @tg: verifies:: [[openspec:explorer#Start command#No project]]
  // @lat: [[tests/tg-explorer#Command#No project]]
  it('says to run tg init where there is no project, and exits 2', async () => {
    const r = await explore(tmpdir(), '--dir', tmpdir());
    expect(r).toMatchObject({ exit: 2, out: '' });
    expect(r.err).toContain('tg init');
  });

  // @lat: [[tests/tg-explorer#Command#Options]]
  it('reads its options and names a wrong one', async () => {
    expect(parseOptions(['--host', '--port', '5000'])).toEqual({ command: 'dev', host: '', port: 5000, dir: null, out: null, show: {}, fullText: null });
    expect(parseOptions(['--host=0.0.0.0', '--dir', 'x'])).toEqual({ command: 'dev', host: '0.0.0.0', port: null, dir: 'x', out: null, show: {}, fullText: null });
    expect(parseOptions(['--host', '10.0.0.5'])).toMatchObject({ host: '10.0.0.5' });
    for (const argv of [['--port', 'x'], ['--port', '70000'], ['--port'], ['--nope']]) expect(await explore(tmpdir(), ...argv)).toMatchObject({ exit: 2 });
    expect(await explore(tmpdir(), '--version')).toMatchObject({ exit: 0, out: '1.2.3\n' });
    expect((await explore(tmpdir(), '--help')).out).toContain('--host [address]');
  });

  // @tg: verifies:: [[openspec:explorer#Port choice#Default port in use]]
  // @lat: [[tests/tg-explorer#Command#Default port in use]]
  it('takes the next free port when the default one is in use', async () => {
    const taken = await takenPort();
    let out = '';
    const r = await start([], { cwd: makeProject(), out: (t) => (out += t), err: () => {}, assets: { js: '', css: '' }, version: '', defaultPort: taken });
    if (!('server' in r)) throw new Error('not started');
    open.push(r.server);
    expect(r.port).toBeGreaterThan(taken);
    expect(out).toContain(`:${r.port}/`);
  });

  // @tg: verifies:: [[openspec:explorer#Port choice#Given port in use]]
  // @lat: [[tests/tg-explorer#Command#Given port in use]]
  it('does not replace a given port that is in use', async () => {
    const taken = await takenPort();
    const r = await explore(makeProject(), '--port', String(taken));
    expect(r).toMatchObject({ exit: 2 });
    expect(r.err).toContain(`Port ${taken} is in use`);
  });

  // @tg: verifies:: [[openspec:explorer#Network exposure#Local by default]]
  // @lat: [[tests/tg-explorer#Command#Local by default]]
  it('listens on this machine only without --host', async () => {
    const r = await serve(makeProject());
    expect((r.server.address() as { address: string }).address).toBe('127.0.0.1');
    expect(r.out).not.toMatch(/Network|Warning/);
  });

  // @tg: verifies:: [[openspec:explorer#Network exposure#Shared on the network]]
  // @lat: [[tests/tg-explorer#Command#Shared on the network]]
  it('prints a link per network address and a warning with --host', async () => {
    const address = { address: '192.168.1.5', family: 'IPv4', internal: false } as NonNullable<ReturnType<typeof networkInterfaces>['x']>[number];
    const loop = { ...address, address: '127.0.0.1', internal: true };
    const local6 = { ...address, address: 'fe80::1', family: 'IPv6' } as typeof address;
    expect(links('', 4830, { eth0: [address, local6], lo: [loop] })).toEqual({ local: ['http://localhost:4830/'], network: ['http://192.168.1.5:4830/'] });
    expect(links('10.0.0.5', 4830, {})).toEqual({ local: [], network: ['http://10.0.0.5:4830/'] });
    const r = await serve(makeProject(), '--host');
    expect(['::', '0.0.0.0']).toContain((r.server.address() as { address: string }).address);
    expect(r.out).toContain(`http://localhost:${r.port}/`);
    expect(r.out).toContain('Warning: anyone who can reach this machine');
    expect((await ask(r.port, '/api/index')).status).toBe(200);
    expect((await serve(makeProject(), '--host', 'localhost')).out).not.toContain('Warning');
  });

  // @tg: verifies:: [[openspec:explorer#Colored output#Terminal with color]]
  // @tg: verifies:: [[openspec:explorer#Colored output#Plain output]]
  // @lat: [[tests/tg-explorer#Command#Colored output]]
  it('colors its output only where asked, without changing the text', async () => {
    const root = makeProject();
    const print = async (color: boolean, ...argv: string[]) => {
      const text = { out: '', err: '' };
      const r = await start(argv, { cwd: root, out: (t) => (text.out += t), err: (t) => (text.err += t), assets: { js: '', css: '' }, version: '1.2.3', color: { out: color, err: color }, defaultPort: 20000 + Math.floor(Math.random() * 30000) });
      if ('server' in r) open.push(r.server);
      return { ...text, port: 'server' in r ? r.port : 0 };
    };
    const live = await print(true, '--host');
    expect(live.out).toContain('\x1b[42m\x1b[1m tg-explorer \x1b[22m\x1b[49m \x1b[32mv1.2.3\x1b[39m');
    expect(live.out).toContain(`\x1b[36mhttp://localhost:${live.port}/\x1b[39m`);
    expect(live.out).toContain('\x1b[33mWarning:');
    expect((await print(true, '--nope')).err).toContain('\x1b[31munknown option --nope\x1b[39m');
    const plain = (t: string): string => t.replace(/\x1b\[\d+m/g, '');
    for (const argv of [['--help'], ['--nope'], ['build']]) {
      const [colored, bare] = [await print(true, ...argv), await print(false, ...argv)];
      expect(colored.out + colored.err).toContain('\x1b[');
      expect(bare.out + bare.err).not.toContain('\x1b');
      expect([plain(colored.out), plain(colored.err)]).toEqual([bare.out, bare.err]);
    }
    expect((await print(false, '--host')).out).not.toContain('\x1b');
  });
});

describe('the server', () => {
  // @tg: verifies:: [[openspec:explorer#Foreign requests refused#Rebound name]]
  // @lat: [[tests/tg-explorer#Server#Rebound name]]
  it('refuses a request by a name it was not given', async () => {
    const { port } = await serve(makeProject());
    for (const host of ['evil.example', `evil.example:${port}`, 'localhost.evil.example', '127.0.0.1.evil.example']) {
      const r = await ask(port, '/api/index', { host });
      expect(r.status, host).toBe(403);
      expect(r.text).not.toContain('auth');
    }
    for (const host of [`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`, '192.168.1.5']) expect((await ask(port, '/api/index', { host })).status, host).toBe(200);
  });

  // @tg: verifies:: [[openspec:explorer#Read only#Write request]]
  // @lat: [[tests/tg-explorer#Server#Write request]]
  it('answers only GET and HEAD and changes no file', async () => {
    const root = makeProject();
    const files = (): string[] => (readdirSync(root, { recursive: true }) as string[]).sort().map((f) => `${f} ${statSync(join(root, f)).mtimeMs}`);
    const before = files();
    const { port } = await serve(root);
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) expect((await ask(port, '/api/index', { method })).status, method).toBe(405);
    expect(await ask(port, '/', { method: 'HEAD' })).toMatchObject({ status: 200, text: '' });
    await ask(port, `/api/requirement?id=${CHECK}`);
    expect(files()).toEqual(before);
  });

  // @tg: verifies:: [[openspec:explorer#Served files#Ignored file]]
  // @lat: [[tests/tg-explorer#Server#Ignored file]]
  it('does not serve a file tg does not read', async () => {
    const { port } = await serve(makeProject());
    for (const at of ['.env', '.env:1', './.env', '.gitignore', 'src/none.ts', '']) {
      const r = await ask(port, `/api/source?at=${encodeURIComponent(at)}`);
      expect(r.status, at).toBe(404);
      expect(r.text).not.toContain('hunter2');
    }
    expect((await ask(port, '/api/markdown?at=src/auth.ts:1')).status).toBe(404);
    expect((await ask(port, '/api/source?at=src/auth.ts:3')).status).toBe(200);
  });

  // @tg: verifies:: [[openspec:explorer#Served files#Path outside the project]]
  // @lat: [[tests/tg-explorer#Server#Path outside the project]]
  it('does not leave the project by a path or a link', async () => {
    const outside = makeProject({ 'src/secret.ts': 'export const secret = 1;\n' });
    const root = makeProject();
    symlinkSync(join(outside, 'src/secret.ts'), join(root, 'src/linked.ts'));
    symlinkSync(join(outside, 'src'), join(root, 'src/dir'));
    const { port } = await serve(root);
    const name = outside.split('/').pop();
    for (const at of ['../secret.txt', `../${name}/src/secret.ts`, `src/../../${name}/src/secret.ts`, join(outside, 'src/secret.ts'), 'src/linked.ts', 'src/dir/secret.ts']) expect((await ask(port, `/api/source?at=${encodeURIComponent(at)}`)).status, at).toBe(404);
  });

  // @lat: [[tests/tg-explorer#Server#Unreadable files]]
  it('keeps the last good content and says so when the files cannot be read', () => {
    const root = makeProject();
    const live = new LiveProject(root);
    renameSync(join(root, 'lat.md'), join(root, 'gone'));
    live.check();
    expect(live.error).toBeTruthy();
    expect(live.model.index(live.stamp, live.error).capabilities).toHaveLength(2);
    const stamp = live.stamp;
    live.check();
    expect(live.stamp).toBe(stamp);
    renameSync(join(root, 'gone'), join(root, 'lat.md'));
    live.check();
    expect(live.error).toBeNull();
    expect(live.stamp).toBeGreaterThan(stamp);
  });
});

describe('what the pages show', () => {
  // @tg: verifies:: [[openspec:explorer#Overview page#Same figures as tg trace]]
  // @lat: [[tests/tg-explorer#Content#Same figures as tg trace]]
  it('counts what tg trace counts', async () => {
    const root = makeProject();
    const index = await (await serve(root)).get<Index>('/api/index');
    let json = '';
    await run(['trace', '--json'], { cwd: root, out: (t) => (json += t), err: () => {}, env: {}, interactive: false });
    const all = (JSON.parse(json) as { requirement: { status: string; framework: string; capability: string }; implemented: boolean; scenarios: { verifiedBy: unknown[] }[] }[]).filter((r) => r.requirement.status === 'active' && r.requirement.framework === 'openspec');
    const count = (rows: typeof all) => {
      const tested = (r: (typeof all)[number]): boolean => r.scenarios.every((s) => s.verifiedBy.length > 0);
      const scenarios = rows.flatMap((r) => r.scenarios);
      return {
        requirements: rows.length,
        complete: rows.filter((r) => r.implemented && tested(r)).length,
        codeOnly: rows.filter((r) => r.implemented && !tested(r)).length,
        testsOnly: rows.filter((r) => !r.implemented && tested(r)).length,
        neither: rows.filter((r) => !r.implemented && !tested(r)).length,
        scenarios: scenarios.length,
        testedScenarios: scenarios.filter((s) => s.verifiedBy.length > 0).length,
      };
    };
    expect(index.totals).toEqual(count(all));
    expect(index.totals).toMatchObject({ requirements: 3, codeOnly: 2, neither: 1, scenarios: 5, testedScenarios: 1 });
    for (const c of index.capabilities) expect(c.totals, c.name).toEqual(count(all.filter((r) => r.requirement.capability === c.name)));
    expect(index.changes).toMatchObject([{ name: 'add-x', added: [{ name: 'Remember me' }], modified: [{ name: 'Check token' }], removed: [] }]);
  });

  // @tg: verifies:: [[openspec:explorer#Requirement list#Other framework]]
  // @lat: [[tests/tg-explorer#Content#Other framework]]
  it('leaves out requirements of other frameworks', async () => {
    const root = makeProject();
    let json = '';
    await run(['trace', '--json'], { cwd: root, out: (t) => (json += t), err: () => {}, env: {}, interactive: false });
    expect(json).toContain('adr:');
    const index = await (await serve(root)).get<Index>('/api/index');
    expect(index.capabilities.flatMap((c) => c.items).map((i) => i.id).filter((id) => !id.startsWith('openspec:'))).toEqual([]);
  });

  // @tg: verifies:: [[openspec:explorer#Pending requirements#Modified by a change]]
  // @lat: [[tests/tg-explorer#Content#Modified by a change]]
  it('names the change on the active requirement and shows its pending version', async () => {
    const s = await serve(makeProject());
    const active = await s.get<Requirement>(`/api/requirement?id=${CHECK}`);
    expect(active.changedBy).toEqual([{ change: 'add-x', kind: 'modifies' }]);
    expect(active.html).not.toContain('revoked');
    const pending = await s.get<Requirement>(`/api/requirement?id=${CHECK}&change=add-x`);
    expect(pending).toMatchObject({ change: 'add-x', replacesActive: true, file: 'openspec/changes/add-x/specs/auth/spec.md' });
    expect(pending.html).toContain('revoked');
    expect(pending.scenarios.map((x) => x.name)).toEqual(['Valid token', 'Revoked token']);
  });

  // @tg: verifies:: [[openspec:explorer#Design intent links#Shared declaration]]
  // @lat: [[tests/tg-explorer#Content#Shared declaration]]
  it('finds a section through the function that implements both, and says which', async () => {
    const r = await (await serve(makeProject())).get<Requirement>(`/api/requirement?id=${CHECK}`);
    expect(r.intent.map((i) => ({ title: i.title, direct: i.direct, through: i.through }))).toEqual([{ title: 'Sessions', direct: false, through: ['verifyToken'] }]);
  });

  // @tg: verifies:: [[openspec:explorer#Design intent links#Capability in frontmatter]]
  // @lat: [[tests/tg-explorer#Content#Capability in frontmatter]]
  it('lists a file that names only the capability apart from the design intent', async () => {
    const s = await serve(makeProject({ 'lat.md/precise.md': '---\nopenspec: ["auth#Log out"]\n---\n# Precise\n\nNames one requirement.\n' }));
    const r = await s.get<Requirement>(`/api/requirement?id=${CHECK}`);
    expect(r.capabilityFiles.map((f) => f.file)).toEqual(['lat.md/auth.md']);
    expect(r.files).toEqual([]);
    expect((await s.get<Requirement>('/api/requirement?id=openspec:auth%23Log+out')).files.map((f) => f.file)).toEqual(['lat.md/precise.md']);
  });

  // @tg: verifies:: [[openspec:explorer#Design doc pages#From a section to its requirements]]
  // @lat: [[tests/tg-explorer#Content#From a section to its requirements]]
  it('shows a section with its requirements, code and backlinks', async () => {
    const d = await (await serve(makeProject())).get<Doc>('/api/doc?id=lat.md/auth%23Auth%23Sessions');
    expect(d.requirements.map((r) => [r.name, r.through])).toEqual(expect.arrayContaining([['Check token', ['verifyToken']], ['Refusals logged', ['verifyToken']]]));
    expect(d.code.map((c) => [c.type, c.place.title, c.place.file])).toEqual([['implements', 'verifyToken', 'src/auth.ts']]);
    expect(d.backlinks.map((b) => b.title)).toEqual(expect.arrayContaining(['Auth', 'Audit']));
    expect(d.html).toContain('href="/source?at=src/auth.ts:');
    expect(d.html).toContain('href="/docs?id=lat.md/auth%23Auth%23Audit"');
  });

  // @tg: verifies:: [[openspec:explorer#Capability page#Design docs of a capability]]
  // @lat: [[tests/tg-explorer#Content#Design docs of a capability]]
  it('lists the docs on a capability with how each was found', async () => {
    const s = await serve(makeProject({
      'lat.md/why.md': '# Why\n\nReasons.\n\n## Typed\n\nFor [[openspec:auth#Log out]] and [[openspec:auth#Check token]].\n',
      'lat.md/one.md': '---\nopenspec: ["auth#Log out"]\n---\n# One\n\nOne of them.\n',
    }));
    const c = await s.get<CapabilityView>('/api/capability?id=openspec:auth');
    expect(Object.fromEntries(c.intent.map((i) => [i.title, i.how]))).toEqual({
      Auth: ['Names this capability in its frontmatter'],
      One: ['Names Log out in its frontmatter'],
      Typed: ['Links to Check token', 'Links to Log out'],
    });
    expect(c.explained).toBe(3);
    // Links stand as their name, and the version that a change makes of an active requirement is not listed twice.
    expect(c.requirements.map((r) => [r.name, r.change])).toEqual([['Check token', null], ['Log out', null], ['Remember me', 'add-x']]);
    expect(c.requirements[0]!.about).toBe('The system SHALL refuse a token that has expired, as Sessions explains, and note it in the audit log.');
  });

  // @tg: verifies:: [[openspec:explorer#Design doc pages#Meaning of a link here]]
  // @lat: [[tests/tg-explorer#Content#Meaning of a link here]]
  it('says what the link of each section to this one means', async () => {
    const s = await serve(makeProject({ 'lat.md/why.md': '# Why\n\nReasons.\n\n## Typed\n\nSee also [[auth#Audit]].\n\n- motivated_by:: [[auth#Audit]] {weight: primary, since: "2.3", note: "the `log` needs it"}\n- -contradicts:: [[auth#Audit]]\n\n## Named\n\nAs [[auth#Audit]] says.\n' }));
    const d = await s.get<Doc>('/api/doc?id=lat.md/auth%23Auth%23Audit');
    expect(Object.fromEntries(d.backlinks.map((b) => [b.title, b.how]))).toMatchObject({
      Typed: ['Motivated by this section (primary, since 2.3): the log needs it', 'Contradicts this section'],
      Named: ['Mentions it in the text'],
      Sessions: ['Motivated by this section (primary)'],
    });
  });

  // @tg: verifies:: [[openspec:explorer#Design doc pages#Text around a link]]
  // @lat: [[tests/tg-explorer#Content#Text around a link]]
  it('quotes the text around the link of each section to this one', async () => {
    const s = await serve(makeProject({ 'lat.md/why.md': '# Why\n\nReasons.\n\n## Named\n\nFirst one. We keep `log` lines, as\n[[auth#Audit]] says, **forever**. Last one.\n\n## Typed\n\nTokens end. More.\n\n- motivated_by:: [[auth#Audit]] {note: "it logs"}\n' }));
    const d = await s.get<Doc>('/api/doc?id=lat.md/auth%23Auth%23Audit');
    const quote = (title: string) => d.backlinks.find((b) => b.title === title)!.quote;
    expect(quote('Named')).toEqual([{ text: '… We keep ', as: 'text' }, { text: 'log', as: 'code' }, { text: ' lines, as ', as: 'text' }, { text: 'Audit', as: 'link' }, { text: ' says, forever. …', as: 'text' }]);
    expect(quote('Typed').map((q) => q.text).join('')).toBe('Tokens end. … Motivated by Audit: it logs');
  });

  // @tg: verifies:: [[openspec:explorer#Icons by kind#Kinds apart]]
  // @lat: [[tests/tg-explorer#Content#Kinds apart]]
  it('gives each kind of thing its icon and its name', async () => {
    const s = await serve(makeProject());
    const r = await s.get<Requirement>('/api/requirement?id=openspec:auth%23Check+token');
    expect(r.code.map((c) => symbolIcon(c.kind))).toEqual([{ icon: 'code', label: 'Function' }]);
    expect(r.intent.map((i) => sectionIcon(i.types))).toEqual([{ icon: 'split', label: 'Decision' }]);
    expect(sectionIcon([])).toEqual({ icon: 'file-text', label: 'Section' });
    // A type of the project's own, also one named like a property every object has.
    for (const own of ['Rule', 'constructor']) expect(typeIcon(own)).toEqual({ icon: 'shapes', label: own });
    expect(symbolIcon('constructor').icon).toBe('code');
    const hits = (await s.get<SearchGroup[]>('/api/search?q=token')).flatMap((g) => g.hits);
    expect(new Set(hits.map((h) => `${h.kind} ${hitIcon(h).label}`))).toEqual(new Set(hits.map((h) => `${h.kind} ${{ section: 'Decision', symbol: 'Function', file: 'File', scenario: 'Scenario', requirement: 'Requirement', test: 'Test' }[h.kind]}`)));
    expect((await ask(s.port, '/api/doc?id=lat.md/auth%23Auth%23Sessions')).text).toContain('aria-label=\\"Decision\\"');
  });

  // @lat: [[tests/tg-explorer#Content#Search ranking]]
  it('ranks whole names before beginnings, and beginnings before parts', async () => {
    const hit = (title: string, context = ''): SearchHit => ({ kind: 'file', title, context, href: '', of: null, part: 'Code' });
    const titles = (q: string): string[] => names.find(q).flatMap((g) => g.hits.map((h) => h.title));
    const names = new NameSearch([hit('retrace'), hit('trace-html.mts'), hit('The trace'), hit('trace'), hit('other', 'trace'), hit('traceRequirements', 'core')]);
    expect(titles('trace')).toEqual(['trace', 'trace-html.mts', 'traceRequirements', 'The trace', 'retrace']);
    expect(titles('core requirements')).toEqual(['traceRequirements']);
    expect(names.find(' ')).toEqual([]);
    const s = await serve(makeProject());
    expect((await s.get<SearchGroup[]>('/api/search?q=verifytoken'))[0]!.hits[0]).toMatchObject({ kind: 'symbol', title: 'verifyToken' });
  });

  // @tg: verifies:: [[openspec:explorer#Explorer search#Parts of the project]]
  // @lat: [[tests/tg-explorer#Content#Parts of the project]]
  it('groups what it finds by part, with how many there are', async () => {
    const s = await serve(makeProject(Object.fromEntries(Array.from({ length: 12 }, (_, n) => [`src/token${n}.ts`, ''])) ));
    const groups = await s.get<SearchGroup[]>('/api/search?q=token');
    expect(groups.map((g) => g.name)).toEqual(['Design docs', 'Requirements', 'Code', 'Tests', 'In the text']);
    for (const g of groups.slice(0, 4)) expect(g.hits.every((h) => h.part === g.name)).toBe(true);
    const code = groups[2]!;
    expect(code.found).toBeGreaterThan(12);
    expect(code.hits).toHaveLength(10);
    expect(groups[3]!.hits).toMatchObject([{ kind: 'test', title: 'lets a valid token in' }]);
  });

  // @tg: verifies:: [[openspec:explorer#Search by kind#Only one kind]]
  // @lat: [[tests/tg-explorer#Content#Only one kind]]
  it('looks only at the kinds that the word before a colon stands for', async () => {
    const s = await serve(makeProject({ 'lat.md/plain.md': '# Plain\n\nA file without a type.\n' }));
    const found = async (q: string): Promise<string[]> => (await s.get<SearchGroup[]>(`/api/search?q=${encodeURIComponent(q)}`)).flatMap((g) => g.hits.map((h) => `${kindWord(h)} ${h.title}`));
    expect(await found('function:')).toEqual(['function logOut', 'function verifyToken']);
    expect(await found('func: verify')).toEqual(['function verifyToken']);
    const files = await found('file:');
    expect(files).toEqual(expect.arrayContaining(['file auth.ts', 'file auth.test.ts', 'file auth.md']));
    expect(files.every((f) => f.startsWith('file '))).toBe(true);
    const symbols = await found('symbol:');
    expect(symbols).toEqual(expect.arrayContaining(['function logOut', 'const LIMIT']));
    expect(symbols.some((f) => f.startsWith('file '))).toBe(false);
    const code = await found('code:');
    expect(code).toEqual(expect.arrayContaining([...symbols, 'file auth.ts', 'file auth.test.ts']));
    expect(code).not.toContain('file auth.md');
    const design = await s.get<SearchGroup[]>('/api/search?q=design:');
    expect(design.map((g) => g.name)).toEqual(['Design docs']);
    expect(await found('design:')).toEqual(expect.arrayContaining(['decision Sessions', 'section Plain']));
    // Short forms mean the kinds that are shown, and a word with no kind finds nothing.
    expect(await found('d:')).toEqual(expect.arrayContaining(['decision Sessions']));
    expect(await found('d:')).not.toContain('section Plain');
    expect(await found('zz:')).toEqual([]);
  });

  // A kind named like one of the wider words.
  // @lat: [[tests/tg-explorer#Content#Only one kind]]
  it('takes a type of the project before a word that stands for several kinds', () => {
    const hit = (kind: SearchHit['kind'], title: string, of: string | null): SearchHit => ({ kind, title, context: '', href: '', of, part: 'Design docs' });
    const names = new NameSearch([hit('section', 'Own', 'Design'), hit('section', 'Other', 'Decision')]);
    expect(names.find('design:').flatMap((g) => g.hits.map((h) => h.title))).toEqual(['Own']);
  });

  // @tg: verifies:: [[openspec:explorer#Full-text search#Word in a text]]
  // @lat: [[tests/tg-explorer#Content#Word in a text]]
  it('finds words in the text of documents and not in code', async () => {
    const s = await serve(makeProject({
      'docs/adr/0002-look-back.md': '# 2. Look back\n\n## Status\n\nAccepted\n\n## Context\n\nAn **audit** of [[auth#Sessions|signing in]].\n',
      'openspec/specs/audit/spec.md': '# audit Specification\n\n## Purpose\nLog.\n\n## Requirements\n\n### Requirement: Audit kept\nThe system SHALL keep the audit for a year.\n\n#### Scenario: Kept\n- **WHEN** a year has passed\n- **THEN** the log is there\n',
      'src/note.ts': '// An audit in a comment.\n',
    }));
    const search = (q: string): Promise<SearchGroup[]> => s.get(`/api/search?q=${encodeURIComponent(q)}`);
    const groups = await search('audit');
    const text = groups.at(-1)!;
    expect(text.name).toBe('In the text');
    const hits = text.hits as TextHit[];
    expect(text.found).toBe(hits.length);
    expect(hits.map((h) => `${h.kind} ${h.title} ${h.context}`)).toEqual(['requirement Check token auth', 'section Sessions lat.md/auth.md', 'file 0002-look-back.md docs/adr/0002-look-back.md:7']);
    expect(hits[2]!.text).toEqual([{ text: 'An ', found: false }, { text: 'audit', found: true }, { text: ' of signing in.', found: false }]);
    expect(groups.find((g) => g.name === 'Requirements')!.hits.map((h) => h.title)).toContain('Audit kept');
    // A section by its text, a kind, and the version of a change.
    expect((await search('decision: refused log')).at(-1)).toMatchObject({ name: 'In the text', hits: [{ title: 'Audit' }] });
    expect((await search('or was revoked')).at(-1)).toMatchObject({ hits: [{ title: 'Check token', context: 'auth, pending in add-x' }] });
    expect(await search('zzz')).toEqual([]);
  });

  // @tg: verifies:: [[openspec:explorer#Full-text search#Words apart]]
  // @lat: [[tests/tg-explorer#Content#Words apart]]
  it('puts words in a row first and shows the place with the most words', () => {
    const passage = (title: string, text: string): Passage => ({ text, hit: { kind: 'section', title, context: '', href: title, of: null, part: 'Design docs' } });
    const filler = 'and so on '.repeat(40);
    const search = new TextSearch([passage('Apart', `Cold at first, ${filler}a start that is cold (c++).`), passage('Row', 'A cold start.'), passage('Part', 'A cold day.')]);
    const found = search.find('cold start', () => false);
    expect(found.hits.map((h) => h.title)).toEqual(['Row', 'Apart']);
    const shown = found.hits[1]!.text;
    expect(shown.filter((t) => t.found).map((t) => t.text)).toEqual(['start', 'cold']);
    expect(shown[0]!.text).toMatch(/^…/);
    expect(shown.map((t) => t.text).join('').length).toBeLessThan(160);
    expect(search.find('c++', () => false).found).toBe(1);
    expect(search.find('c', () => false).found).toBe(0);
    expect(search.find('cold', (h) => h.title === 'Row').hits.map((h) => h.title)).toEqual(['Apart', 'Part']);
  });

  // @tg: verifies:: [[openspec:explorer#Search in the help#Words in any order]]
  // @lat: [[tests/tg-explorer#Content#Words in the help]]
  it('finds sections of the help by words in any order', () => {
    const titles = (query: string): string[] | undefined => helpFor(query)?.map((h) => h.title);
    const all = ['Type operators', 'Generic operators', 'Good to know'];
    expect(titles('?')).toEqual(all);
    for (const query of ['?search operators', '?operators search', ' ? OPERATORS']) expect(titles(query)).toEqual(all);
    for (const query of ['?search type operators', '?operators type search']) expect(titles(query)).toEqual(['Type operators']);
    expect(titles('?files')).toEqual(['Generic operators']);
    expect(titles('?zzz')).toEqual([]);
    expect(titles('what?')).toBeUndefined();
    expect(helpFor('?letters first')![0]!.text.filter((t) => t.found).map((t) => t.text)).toEqual(['first', 'letters']);
  });

  // @tg: verifies:: [[openspec:explorer#Full-text search switch#Text search switched off]]
  // @lat: [[tests/tg-explorer#Content#Text search switched off]]
  it('searches names only when the text is switched off', async () => {
    const root = makeProject();
    const inText = async (...argv: string[]): Promise<boolean> => (await (await serve(root, ...argv)).get<SearchGroup[]>('/api/search?q=audit')).some((g) => g.name === 'In the text');
    expect(await inText()).toBe(true);
    expect(await inText('--full-text-search', 'off')).toBe(false);
    write(root, '.tg/explorer.json', '{ "fullTextSearch": "off" }');
    expect(await inText()).toBe(false);
    expect(await inText('--full-text-search=docs')).toBe(true);
  });

  // @tg: verifies:: [[openspec:explorer#Full-text search switch#Level not available yet]]
  // @lat: [[tests/tg-explorer#Content#Level not available yet]]
  it('refuses the levels to come and unknown ones', async () => {
    const root = makeProject();
    for (const [value, problem] of [['code', 'code is not available yet; use off or docs'], ['all', 'all is not available yet'], ['none', 'needs off or docs, not none']] as const) {
      const r = await explore(root, '--full-text-search', value);
      expect(r).toMatchObject({ exit: 2, out: '' });
      expect(r.err).toContain(problem);
    }
    for (const [value, problem] of [['all', 'cannot be "all" yet'], ['none', 'must be "off" or "docs"']] as const) {
      write(root, '.tg/explorer.json', JSON.stringify({ fullTextSearch: value }));
      expect((await explore(root)).err).toContain(`"fullTextSearch" ${problem}`);
    }
  });

  // @tg: verifies:: [[openspec:explorer#Link previews#Code described]]
  // @lat: [[tests/tg-explorer#Content#Code described]]
  it('says what a declaration is, from the comment above it', async () => {
    const s = await serve(makeProject({ 'src/auth.ts': PROJECT['src/auth.ts']!.replace('export function logOut', '/** Ends the `session` at once. More. */\nexport function logOut') }));
    const all = await s.get<Source>('/api/source?at=src/auth.ts&whole=1');
    const line = all.lines.find((l) => l.html.includes('logOut'))!.line;
    expect((await s.get<Source>(`/api/source?at=src/auth.ts:${line}`)).declares).toMatchObject({ kind: 'function', about: expect.stringContaining('Ends the `session` at once.') });
    expect((await s.get<Source>('/api/source?at=src/auth.ts')).declares).toBeNull();
  });
});

const targets: LinkTargets = { wiki: (t) => (t === 'known' ? { href: '/docs?id=known', title: 'Known', code: false, icon: { icon: 'split', label: 'Decision' } } : null), relative: (h) => (h === 'a.md' ? '/docs?id=a' : null) };

describe('text of the project', () => {
  // @tg: verifies:: [[openspec:explorer#Safe pages#Script in a requirement]]
  // @lat: [[tests/tg-explorer#Text#Script in a requirement]]
  it('shows HTML as text and drops links that could run script', async () => {
    const bad = 'Hi <script>alert(1)</script> <img src=x onerror=alert(1)> [run](javascript:alert(1)) [data](data:text/html,x) ![pic](https://e.example/x.png) [[<b>x</b>]] [ok](https://e.example/?a="b)\n\n<div onclick="x()">block</div>\n\n```html\n<script>1</script>\n```\n';
    const lines = markdownLines(bad, targets).join('\n');
    const code = highlightLines('const a = "<script>alert(1)</script>"; // <img src=x>', 'a.ts').join('\n');
    const words = linkWords(renderMarkdown(bad, targets), [{ word: 'alert' }, { word: 'amp' }, { word: 'lt' }]);
    for (const html of [renderMarkdown(bad, targets), lines, code, words, highlightLines(bad, 'x.unknown').join('\n')]) {
      // The box and the button around a code block are the explorer's own.
      expect(html.replaceAll('<div class="block">', '')).not.toMatch(/<(script|img|div|b)\b/i);
      expect(html).not.toMatch(/href="(javascript|data):/i);
      expect(html).toContain('&lt;script&gt;');
    }
    expect(words).not.toMatch(/&<|#word:(amp|lt)/);
    expect(linkWords('<p>R&amp;D or lt</p>', [{ word: 'D' }, { word: 'lt' }])).toBe('<p>R&amp;<a class="word" href="#word:D">D</a> or <a class="word" href="#word:lt">lt</a></p>');
    const s = await serve(makeProject({ 'openspec/specs/evil/spec.md': `# evil\n\n## Requirements\n\n### Requirement: Evil\nIt SHALL ${bad.split('\n')[0]}\n\n#### Scenario: <b>S</b>\n- **WHEN** <script>1</script>\n- **THEN** x\n` }));
    const r = await s.get<Requirement>('/api/requirement?id=openspec:evil%23Evil');
    expect(r.html).toContain('&lt;script&gt;');
    expect(r.html + r.scenarios.map((x) => x.html).join('')).not.toMatch(/<script|<img|href="javascript/i);
    expect(String((await ask(s.port, '/')).headers['content-security-policy'])).toMatch(/default-src 'none'; script-src 'self'/);
  });

  // @tg: verifies:: [[openspec:explorer#Colored code#Comment across lines]]
  // @lat: [[tests/tg-explorer#Text#Comment across lines]]
  it('colors every line of a long comment and keeps the text', () => {
    const text = 'const a = 1;\n/* one\n * two\n */\nconst b = 2;';
    const lines = highlightLines(text, 'src/a.ts');
    expect(lines.map((l) => l.includes('hljs-comment'))).toEqual([false, true, true, true, false]);
    for (const l of lines) expect(l.match(/<span/g)?.length ?? 0).toBe(l.match(/<\/span>/g)?.length ?? 0);
    expect(lines.map((l) => l.replace(/<[^>]+>/g, '')).join('\n')).toBe(text);
    for (const ext of ['tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs', 'py', 'go', 'rs', 'c', 'h']) expect(highlightLines('return "x"', `a.${ext}`)[0], ext).toContain('hljs-');
    expect(highlightLines('a <b>', 'a.unknown')).toEqual(['a &lt;b&gt;']);
  });

  // @lat: [[tests/tg-explorer#Text#Markdown lines]]
  it('colors Markdown line by line and keeps its links and text', () => {
    const text = '---\ntype: X\n---\n# Title [[known]]\n- motivated_by:: [[known|alias]] {a: 1, b: "two"}\n<option id="x">\nSee `[[known]]`, [[gone]], [a](a.md), [b](b.md) and https://e.example/x.\n```ts\n# no [[known]]\n```\n**bold**';
    const lines = markdownLines(text, targets);
    const written = (l: string): string => l.replace(/<[^>]+>/g, '').replace(/&(quot|lt|gt);/g, (_, c: string) => ({ quot: '"', lt: '<', gt: '>' })[c]!);
    expect(lines.map(written).join('\n')).toBe(text);
    expect(lines.map((l) => l.match(/href="[^"]*"/g) ?? [])).toEqual([[], [], [], ['href="/docs?id=known"'], ['href="/docs?id=known"'], [], ['href="/docs?id=a"', 'href="https://e.example/x."'], [], [], [], []]);
    expect(lines[3]).toMatch(/^<span class="md-head">/);
    expect(lines[4]).toContain('<span class="md-edge">motivated_by::</span>');
    expect(lines[4]).toContain('<span class="md-code">&quot;two&quot;</span>');
    expect(lines[5]).toBe('<span class="md-mark">&lt;option id=</span><span class="md-code">&quot;x&quot;</span><span class="md-mark">&gt;</span>');
  });

  const words = (html: string): string => html.replace(/<svg[^>]*aria-label="([^"]*)"[^>]*>/g, ' $1 ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const typed: LinkTargets = { ...targets, elements: new Set(['option', 'consequence', 'non-goal', 'example', 'input']) };

  // @tg: verifies:: [[openspec:explorer#Typed parts of a section#Edges and options]]
  // @lat: [[tests/tg-explorer#Text#Edges and options]]
  it('shows edges as rows and declared elements as parts', () => {
    const html = renderMarkdown(`Lead.\n- motivated_by:: [[known]] {weight: primary, since: "2.3", note: "a \`b\`"}\n- -contradicts:: [[known|other]], [[known]] {ticket: "P-1"}\n\n<!-- tg:evidence\n- evidenced_by:: [[session:claude/1#t2]] {quote: "yes"}\n-->\n\n<option id="redis" outcome="rejected">\n\nToo **big**.\n\n- motivated_by:: [[known]]\n\n</option>\n<consequence kind="bad">Slow.</consequence>\n\n<non-goal>None.</non-goal>\n\n<example>\n    <input>\n\n    Five\n\n    </input>\n</example>\n\n<rule id="lock" strength="must">Lock.</rule>\n`, typed);
    expect(words(html)).toBe('Lead. motivated by Decision Known primary, since 2.3 a b contradicts Decision other ticket P-1 contradicts Decision Known ticket P-1 evidenced by session:claude/1#t2 “yes” Alternatives Rejected redis Too big . motivated by Decision Known Bad consequence Slow. Non-goal None. Example Input Five Rule lock must Lock.');
    expect(html.match(/<ul class="edges"/g)).toHaveLength(3);
    expect(html).toContain('<section id="^redis" class="el bad" aria-label="Rejected redis">');
    expect(html).not.toContain('<pre');
    expect(linkWords(html, [{ word: 'rejected' }, { word: 'big' }, { word: 'contradicts' }]).match(/class="word"/g)).toHaveLength(1);
    expect(renderMarkdown('<option id="<script>x</script>" outcome="<b>">\n</option>\n\n<option id=\'"><img src=x>\'>x</option>', typed)).not.toMatch(/<(script|img|b)\b/);
  });

  // @lat: [[tests/tg-explorer#Text#Text that looks typed]]
  it('keeps the text of what only looks like an edge or element', () => {
    const shown = (md: string): string => words(renderMarkdown(md, typed));
    expect(shown('<details>\nmore\n</details>')).toContain('&lt;details&gt;');
    expect(shown('<option id="x">\n\nnever closed')).toBe('&lt;option id=&quot;x&quot;&gt; never closed');
    expect(shown('- one\n- motivated_by:: [[known]] {weight: primary}')).toBe('one motivated by Known primary');
    expect(shown('- motivated_by:: [[known]] because of this')).toBe('motivated by Known because of this');
    expect(shown('Write `a\n<option id="x">` here </option>')).toContain('here');
  });

  // @lat: [[tests/tg-explorer#Text#Markdown range]]
  it('gives the lines of the shown requirement in its file', async () => {
    const s = await serve(makeProject());
    const r = await s.get<Requirement>(`/api/requirement?id=${CHECK}`);
    const m = await s.get<MarkdownFile>(`/api/markdown?at=${r.file}:${r.line}`);
    const plain = (n: number): string => m.lines[n - 1]!.html.replace(/<[^>]+>/g, '');
    expect([plain(m.from), plain(m.to)]).toEqual(['### Requirement: Check token', '- **THEN** the caller is refused']);
    expect(m.lines.map((l) => l.html).join()).toContain('href="/docs?id=lat.md/auth%23Auth%23Sessions"');
  });

  // @tg: verifies:: [[openspec:explorer#Linked words#Part of a name]]
  // @lat: [[tests/tg-explorer#Text#Part of a name]]
  it('links whole words only, outside links, headings and code blocks', () => {
    const words = [{ word: 'trace', forms: ['tracing'] }, { word: 'tg trace' }];
    const linked = (md: string): string[] => [...linkWords(renderMarkdown(md, targets), words).matchAll(/<a class="word" href="([^"]+)">([^<]+)<\/a>/g)].map((m) => `${m[2]} ${m[1]}`);
    expect(linked('See trace.ts, tg-trace, retrace and [trace](https://e.example/trace).\n\n# trace\n\n```\ntrace\n```\n')).toEqual([]);
    expect(linked('Trace, traces (tracing). Run `tg trace` or a trace.')).toEqual(['Trace #word:trace', 'traces #word:trace', 'tracing #word:trace', 'tg trace #word:tg%20trace', 'trace #word:trace']);
  });

  // @tg: verifies:: [[openspec:explorer#Linked words#No list]]
  // @lat: [[tests/tg-explorer#Text#No list]]
  it('links no words without a list', async () => {
    const s = await serve(makeProject());
    expect((await s.get<Requirement>(`/api/requirement?id=${CHECK}`)).html).not.toContain('class="word"');
    expect((await ask(s.port, '/api/word?word=token')).status).toBe(404);
  });

  // @lat: [[tests/tg-explorer#Text#Uses of a word]]
  it('finds where a word is explained and used', () => {
    const live = new LiveProject(makeProject(), [{ word: 'token', section: 'auth#Sessions' }]);
    const r = live.model.word('Token') as { ok: WordUse };
    expect(r.ok.explained?.title).toBe('Sessions');
    expect(r.ok.requirements.map((q) => `${q.capability} ${q.name} ${q.change ?? ''}`)).toEqual(expect.arrayContaining(['auth Check token ', 'audit Refusals logged ']));
    expect(r.ok.sections.map((s) => s.title)).toEqual(['Audit']);
  });

  // @lat: [[tests/tg-explorer#Text#Source excerpt]]
  it('gives an excerpt around a declaration, or the whole file', async () => {
    const s = await serve(makeProject({ 'src/long.ts': `${'// filler\n'.repeat(200)}// ${TG} implements:: [[openspec:auth#Log out]]\nexport function out() {\n  return 1;\n}\n${'// more\n'.repeat(200)}` }));
    const part = await s.get<Source>('/api/source?at=src/long.ts:201');
    expect(part).toMatchObject({ title: 'out', more: true, marked: [201], links: [{ kind: 'requirement', title: 'Log out' }] });
    expect(part.lines.length).toBeLessThan(60);
    expect(part.lines.some((l) => l.line === 203 && l.html.includes('return'))).toBe(true);
    const all = await s.get<Source>('/api/source?at=src/long.ts:201&whole=1');
    expect(all.lines).toHaveLength(404);
    for (const at of ['201', '202']) expect((await s.get<Source>(`/api/source?at=src/long.ts:${at}&whole=1`)).declares?.lines).toEqual([202, 204]);
  });

  // @tg: verifies:: [[openspec:explorer#Links in comments#Link in an annotation]]
  // @lat: [[tests/tg-explorer#Text#Links in comments]]
  it('links the targets in comments and leaves code alone', () => {
    const source = `// ${TG} implements:: [[known]] {note: "it's"}\n/* see\n * [[known|this]] and [[gone]] */\nconst a = m[[known]], b = '[[known]]';\n/** ${TG} [[known]] */`;
    const lines = linkComments(highlightLines(source, 'a.ts'), targets, new Set([1]));
    expect(lines.map((l) => [...l.matchAll(/\[\[<a href="([^"]*)">([^<]*)<\/a>\]\]/g)].map((m) => `${m[1]} ${m[2]}`))).toEqual([['/docs?id=known known'], [], ['/docs?id=known known|this'], [], ['/docs?id=known known']]);
    const plain = linkComments(highlightLines(`-- ${TG} [[known]]\nx [[known]]`, 'a.unknown'), targets, new Set([1]));
    expect(plain.map((l) => l.includes('<a '))).toEqual([true, false]);
    // A target that holds markup stays text, and one with an apostrophe is found.
    const odd: LinkTargets = { ...targets, wiki: (t) => (t === "it's" ? { href: '/docs?id=a"b', title: '', code: false, icon: { icon: 'split', label: 'Decision' } } : null) };
    expect(linkComments(highlightLines("// [[it's]] [[<img src=x>]]", 'a.ts'), odd, new Set()).join('')).toMatch(/\[\[<a href="\/docs\?id=a&quot;b">it(&#x27;|&#39;)s<\/a>\]\] \[\[&lt;img src=x&gt;\]\]/);
  });
});
