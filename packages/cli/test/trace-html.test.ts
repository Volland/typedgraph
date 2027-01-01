import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { TRACE_MARKER } from '../src/trace-html.mjs';

// jsdom ships no types, and the CLI is typechecked without the DOM library.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { JSDOM } = (await import('jsdom' as string)) as { JSDOM: new (html: string) => { window: { document: any } } };
const TG = '@' + 'tg:';

async function tg(cwd: string, ...args: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (err += t), env: {}, interactive: false });
  return { code, out, err };
}

const AUTH = `# auth Specification

## Purpose
Login.

## Requirements

### Requirement: Login
The system SHALL show <script>alert(1)</script> & "quotes" as text, and quotes \`// ${TG} implements:: [[openspec:auth#Logout]]\`.

#### Scenario: Valid password
- **WHEN** the password matches
- **THEN** a session starts

#### Scenario: Expired <b>token</b>
- **WHEN** the token is expired
- **THEN** login fails

### Requirement: Logout
The system SHALL end the session.
`;

function project(files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'tg-trace-html-'));
  const all: Record<string, string> = {
    'lat.md/lat.md': '# Lat\n\nIndex.\n\n- [[auth]] — auth\n',
    'lat.md/auth.md': '---\nopenspec: [auth]\n---\n# Auth\n\nHow login works.\n',
    'openspec/specs/auth/spec.md': AUTH,
    'openspec/specs/Billing/spec.md': '# billing Specification\n\n## Requirements\n\n### Requirement: Pay\nThe system SHALL charge once.\n',
    'src/auth.ts': `// ${TG} implements:: [[openspec:auth#Login]]\nexport function login() {}\n`,
    'test/auth.test.ts': `// ${TG} verifies:: [[openspec:auth#Login#Valid password]]\nit('logs in', () => {});\n`,
    ...files,
  };
  for (const [p, t] of Object.entries(all)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), t);
  }
  return root;
}

const read = (dir: string): Record<string, string> => Object.fromEntries(readdirSync(dir).sort().map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
const dom = (html: string) => new JSDOM(html).window.document;
const REPO = ['--repo-url', 'https://github.com/o/r/', '--ref', 'abc123'];

describe('HTML report', () => {
  // @tg: verifies:: [[tests/tg-trace#HTML report#Site written]] {level: unit}
  // @lat: [[tests/tg-trace#HTML report#Site written]]
  // @tg: verifies:: [[openspec:tg-trace#HTML report#Site written]]
  it('writes an index, the gaps, a page per capability and the JSON, with links to the code', async () => {
    const root = project();
    const r = await tg(root, 'trace', '--html', 'out', ...REPO, '--title', 'My & trace');
    expect(r).toMatchObject({ code: 0, err: '' });
    const site = read(join(root, 'out'));
    expect(Object.keys(site)).toEqual([TRACE_MARKER, 'capability-auth.html', 'capability-billing.html', 'gaps.html', 'index.html', 'trace.json']);
    const index = dom(site['index.html']!);
    expect(index.querySelector('h1')!.textContent).toBe('My & trace');
    expect([...index.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent))).toEqual(expect.arrayContaining([['auth', '2', '1', '0', '2', '2'], ['Billing', '1', '0', '0', '0', '1']]));
    const auth = dom(site['capability-auth.html']!);
    const hrefs = [...auth.querySelectorAll('article a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('https://github.com/o/r/blob/abc123/src/auth.ts#L1');
    expect(hrefs).toContain('https://github.com/o/r/blob/abc123/test/auth.test.ts#L1');
    expect(hrefs).toContain('https://github.com/o/r/blob/abc123/lat.md/auth.md');
    expect(auth.querySelector('details')!.textContent).toContain('1 of 2 scenarios tested');
    // Every link between pages leads to a page, and to an element of it.
    for (const [file, text] of Object.entries(site).filter(([f]) => f.endsWith('.html'))) {
      for (const a of dom(text).querySelectorAll('a:not([rel])')) {
        const [page, anchor] = a.getAttribute('href')!.split('#');
        expect(site, `${file} links to ${page}`).toHaveProperty([page!]);
        if (anchor) expect(dom(site[page!]!).getElementById(anchor)).not.toBeNull();
      }
    }
    expect(JSON.parse(site['trace.json']!)).toEqual(JSON.parse((await tg(root, 'trace', '--json')).out));
  });

  // @tg: verifies:: [[tests/tg-trace#HTML report#Same bytes]] {level: unit}
  // @lat: [[tests/tg-trace#HTML report#Same bytes]]
  // @tg: verifies:: [[openspec:tg-trace#HTML report#Same bytes]]
  it('gives the same bytes again, also when the first report lies in the project', async () => {
    const root = project();
    await tg(root, 'trace', '--html', 'out', ...REPO);
    const first = read(join(root, 'out'));
    expect((await tg(root, 'trace', '--html', 'out', ...REPO)).code).toBe(0);
    expect(read(join(root, 'out'))).toEqual(first);
    await tg(root, 'trace', '--html', 'other', ...REPO);
    expect(read(join(root, 'other'))).toEqual(first);
    // The quoted annotation in the spec is not picked up from the report.
    expect((JSON.parse(first['trace.json']!) as { requirement: { name: string }; implementedBy: unknown[] }[]).find((x) => x.requirement.name === 'Logout')!.implementedBy).toEqual([]);
  });

  // @tg: verifies:: [[tests/tg-trace#HTML report#Script in a requirement]] {level: unit}
  // @lat: [[tests/tg-trace#HTML report#Script in a requirement]]
  // @tg: verifies:: [[openspec:tg-trace#Safe HTML#Script in a requirement]]
  it('shows markup as text, forbids scripts and links only into the repository', async () => {
    const root = project({ 'src/javascript:alert(1).ts': `// ${TG} implements:: [[openspec:auth#Logout]]\nexport function x() {}\n` });
    await tg(root, 'trace', '--html', 'out', ...REPO, '--title', '</title><script>alert(2)</script>');
    for (const [f, text] of Object.entries(read(join(root, 'out'))).filter(([f]) => f.endsWith('.html'))) {
      const d = dom(text);
      expect(d.querySelectorAll('script, link, img, iframe, b, [onclick], [src]'), f).toHaveLength(0);
      expect(d.querySelector('meta[http-equiv="Content-Security-Policy"]')!.getAttribute('content')).toContain("default-src 'none'");
      for (const a of d.querySelectorAll('a')) expect(a.getAttribute('href')).toMatch(/^(?:[a-z0-9-]+\.html(?:#[a-z0-9-]+)?|https:\/\/github\.com\/o\/r\/blob\/abc123\/[^:]+)$/);
    }
    const auth = dom(read(join(root, 'out'))['capability-auth.html']!);
    expect(auth.body.textContent).toContain('<script>alert(1)</script> & "quotes"');
    expect(auth.body.textContent).toContain('Expired <b>token</b>');
    // Without a repository, locations are plain text.
    await tg(root, 'trace', '--html', 'plain');
    expect(dom(read(join(root, 'plain'))['capability-auth.html']!).querySelectorAll('article a')).toHaveLength(0);
  });

  // @tg: verifies:: [[tests/tg-trace#HTML report#Refused options]] {level: unit}
  // @lat: [[tests/tg-trace#HTML report#Refused options]]
  // @tg: verifies:: [[openspec:tg-trace#HTML report#Ref without a repository]]
  it.each([
    [['--html', 'out', '--repo-url', 'javascript:alert(1)'], '--repo-url must be'],
    [['--html', 'out', '--repo-url', 'https://user:pw@github.com/o/r'], '--repo-url must be'],
    [['--html', 'out', '--repo-url', 'https://github.com/o/r', '--ref', '../../x'], '--ref must be'],
    [['--html', 'out', '--ref', 'abc123'], '--ref needs --repo-url'],
    [['--html', 'out', '--json'], 'leave out --json'],
    [['--html', 'out', '--gaps'], 'leave out --gaps'],
    [['--title', 'x'], '--title needs --html'],
  ])('refuses %j and writes nothing', async (args, message) => {
    const root = project();
    const r = await tg(root, 'trace', ...args);
    expect(r.code).toBe(2);
    expect(r.err).toContain(message);
    expect(existsSync(join(root, 'out'))).toBe(false);
  });

  // @tg: verifies:: [[tests/tg-trace#HTML report#Folder with other files]] {level: unit}
  // @lat: [[tests/tg-trace#HTML report#Folder with other files]]
  // @tg: verifies:: [[openspec:tg-trace#HTML output folder#Folder with other files]]
  it('refuses a folder it did not write, and in its own replaces only its files', async () => {
    const root = project();
    const before = readdirSync(root).sort();
    const r = await tg(root, 'trace', '--html', '.');
    expect(r.code).toBe(2);
    expect(r.err).toContain('is not empty and was not written by tg trace');
    expect(readdirSync(root).sort()).toEqual(before);
    writeFileSync(join(root, 'file'), 'x');
    expect((await tg(root, 'trace', '--html', 'file')).code).toBe(2);

    const out = join(root, 'out');
    await tg(root, 'trace', '--html', 'out');
    writeFileSync(join(out, 'notes.txt'), 'mine');
    // Narrowed to one capability, the other page is stale and goes; a file of someone else stays.
    expect((await tg(root, 'trace', 'auth', '--html', 'out')).code).toBe(0);
    expect(readdirSync(out).sort()).toEqual([TRACE_MARKER, 'capability-auth.html', 'gaps.html', 'index.html', 'notes.txt', 'trace.json']);
    // A name the report needs that someone else took is not overwritten, also through a link.
    symlinkSync(join(root, 'src/auth.ts'), join(out, 'capability-billing.html'));
    const taken = await tg(root, 'trace', '--html', 'out');
    expect(taken.code).toBe(2);
    expect(taken.err).toContain('capability-billing.html');
    expect(readFileSync(join(root, 'src/auth.ts'), 'utf8')).toContain('login');
    // A marker cannot name files outside the folder.
    const evil = join(root, 'evil');
    mkdirSync(evil);
    writeFileSync(join(evil, TRACE_MARKER), JSON.stringify({ files: ['../file', '/etc/hosts'] }));
    expect((await tg(root, 'trace', '--html', 'evil')).code).toBe(0);
    expect(existsSync(join(root, 'file'))).toBe(true);
  });
});
