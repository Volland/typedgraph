import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseEdges } from '@typedgraph/core';
import { afterEach, describe, expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';

const ONTOLOGY = join(__dirname, '../templates/ontology');
const bundled = (name: string) => readFileSync(join(ONTOLOGY, name), 'utf8').replaceAll('{{templates-folder}}', 'Templates/').replaceAll('{{schema-folder}}', 'Types/');

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function tg(cwd: string, ...args: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (err += t), env: {}, interactive: false });
  return { code, out, err };
}

const read = (dir: string, p: string) => readFileSync(join(dir, p), 'utf8');

// Built here so the scanner does not read the samples below as annotations of this file.
const TG = ['@', 'tg:'].join('');

const SERVER = `export class App {
  /** Start listening. */
  listen() {
    return 1;
  }
}
`;
const PY = `class App:
    @property
    def port(self):
        return 1
`;
const DEC = '---\ntype: Decision\n---\n# Decisions\n\nChoices.\n\n## Short tokens\n\nShort.\n\n## Other\n\nOther.\n';
const DRAWING = `---

excalidraw-plugin: parsed
type: Decision

---
==Switch to EXCALIDRAW VIEW==


# Excalidraw Data

## Text Elements
- motivated_by:: [[decisions#Other]] ^abcd1234

[[decisions#Short tokens]] ^efgh5678

## Element Links
Q1w2e3r4: [[src/server.ts#App#listen]]

Z9y8x7w6: [[decisions#Gone]]

## Embedded Files
abc: [[dot.png]]

%%
## Drawing
\`\`\`compressed-json
N4IgLgngDgpiBcIYA8DGBDANgSwCYCd0B3EAGhADcZ8BnbAewDsEAmcm
\`\`\`
%%
`;

function project(extra: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-draw-'));
  dirs.push(dir);
  const files: Record<string, string> = {
    'Types/code-types.md': bundled('code-types.md'),
    'Types/core-types.md': bundled('core-types.md'),
    'lat.md/lat.md': '# Docs\n\nThe docs.\n\n- [[decisions]] — decisions\n- [[reqs]] — requirements\n',
    'lat.md/decisions.md': DEC,
    'lat.md/reqs.md': '---\ntype: Requirement\n---\n# Requirements\n\nWhat it must do.\n\n## Token expiry\n\nTokens expire.\n\n## Refresh\n\nTokens refresh.\n',
    'src/server.ts': SERVER,
    'src/app.py': PY,
    ...extra,
  };
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), text);
  }
  return dir;
}

const drawing = () => project({ 'lat.md/arch.excalidraw.md': DRAWING });

// @tg: verifies:: [[openspec:tg-check#Drawings]]
// @lat: [[tg-write#Drawings and code sources#Drawn text is not an edge]]
describe('drawings', () => {
  it('reads no edges from a drawing', () => {
    expect(parseEdges(DRAWING).edges).toEqual([]);
  });

  it('checks only a drawing\'s links: no section rules, no index entry, no asset links', async () => {
    const r = await tg(drawing(), 'check');
    expect(r.out + r.err).toContain('broken link [[decisions#Gone]]');
    expect(r.out + r.err).not.toContain('leading paragraph');
    expect(r.out + r.err).not.toContain('dot.png');
    expect(r.out + r.err).not.toContain('missing entries');
    expect(r.out + r.err).toContain('1 error');
  });

  it('puts one node in the graph with no edges from it', async () => {
    const dir = drawing();
    const nodes = await tg(dir, 'cypher', 'MATCH (n:Decision) WHERE n.file = "lat.md/arch.excalidraw.md" RETURN n.path', '--json=compact');
    expect(JSON.parse(nodes.out).rows).toEqual([['lat.md/arch.excalidraw#arch.excalidraw']]);
    const out = await tg(dir, 'cypher', 'MATCH (n)-[r]->(m) WHERE n.file = "lat.md/arch.excalidraw.md" RETURN type(r)', '--json=compact');
    expect(JSON.parse(out.out).rows).toEqual([]);
  });

  it('is never written to by link', async () => {
    const r = await tg(drawing(), 'link', 'arch.excalidraw', 'cites', 'decisions#Other');
    expect(r.code).toBe(2);
    expect(r.err).toContain('drawing');
  });
});

// @tg: verifies:: [[openspec:tg-write#Code comments]]
// @lat: [[tg-write#Drawings and code sources#Comment attaches to the declaration]]
describe('link from a code symbol', () => {
  it('previews, then writes the comment under the doc comment with its indentation', async () => {
    const dir = project();
    const args = ['link', 'src/server.ts#App#listen', 'implements', 'reqs#Token expiry'];
    const dry = await tg(dir, ...args, '--json');
    expect(dry.code).toBe(0);
    expect(read(dir, 'src/server.ts')).toBe(SERVER);
    const r = JSON.parse(dry.out);
    expect(r.files[0].path).toBe('src/server.ts');
    expect(r.added).toMatchObject([{ type: 'implements', source: 'src/server.ts#App#listen' }]);
    expect((await tg(dir, ...args, '--write', '--base', r.files[0].base)).code).toBe(0);
    expect(read(dir, 'src/server.ts')).toBe(SERVER.replace('  listen() {', `  // ${TG} implements:: [[reqs#Token expiry]]\n  listen() {`));
    expect((await tg(dir, 'check')).code).toBe(0);
    expect((await tg(dir, ...args)).out).toContain('already has');
  });

  it('uses the language comment and goes above decorators', async () => {
    const dir = project();
    expect((await tg(dir, 'link', 'src/app.py#App#port', 'implements', 'reqs#Refresh', '--write')).code).toBe(0);
    expect(read(dir, 'src/app.py')).toBe(PY.replace('    @property', `    # ${TG} implements:: [[reqs#Refresh]]\n    @property`));
  });

  it('refuses an edge type code may not have, a missing target and a missing symbol', async () => {
    const dir = project();
    expect((await tg(dir, 'link', 'src/server.ts#App#listen', 'motivated_by', 'decisions#Other', '--write')).code).toBe(1);
    expect((await tg(dir, 'link', 'src/server.ts#App#listen', 'implements', 'reqs#Nope', '--write')).code).toBe(1);
    expect((await tg(dir, 'link', 'src/server.ts#App#nope', 'implements', 'reqs#Refresh', '--write')).code).toBe(2);
    expect((await tg(dir, 'link', '../outside.ts#f', 'implements', 'reqs#Refresh', '--write')).code).toBe(2);
    expect(read(dir, 'src/server.ts')).toBe(SERVER);
  });

  it('refuses a stale base', async () => {
    const dir = project();
    const r = await tg(dir, 'link', 'src/server.ts#App#listen', 'implements', 'reqs#Refresh', '--write', '--base', 'abc');
    expect(r.code).toBe(1);
    expect(read(dir, 'src/server.ts')).toBe(SERVER);
  });
});

// @tg: verifies:: [[openspec:tg-write#Unlink command]]
// @lat: [[tg-write#Drawings and code sources#Unlink restores the file]]
describe('unlink', () => {
  it('restores a docs file exactly after link', async () => {
    const dir = project();
    for (const section of ['decisions#Short tokens', 'decisions#Other']) {
      await tg(dir, 'link', section, 'cites', 'reqs#Refresh', '--write');
      const dry = await tg(dir, 'unlink', section, 'cites', 'reqs#Refresh');
      expect(dry.code).toBe(0);
      expect(read(dir, 'lat.md/decisions.md')).not.toBe(DEC);
      expect((await tg(dir, 'unlink', section, 'cites', 'reqs#Refresh', '--write')).code).toBe(0);
      expect(read(dir, 'lat.md/decisions.md')).toBe(DEC);
    }
  });

  it('restores a code file exactly after link', async () => {
    const dir = project();
    await tg(dir, 'link', 'src/server.ts#App#listen', 'implements', 'reqs#Refresh', '--write');
    expect((await tg(dir, 'unlink', 'src/server.ts#App#listen', 'implements', 'reqs#Refresh', '--write')).code).toBe(0);
    expect(read(dir, 'src/server.ts')).toBe(SERVER);
  });

  it('keeps the other edges of a shared comment line', async () => {
    const shared = SERVER.replace('  listen() {', `  // ${TG} implements:: [[reqs#Token expiry]] {since: "1", note: "a, b"}, implements:: [[reqs#Refresh]]\n  listen() {`);
    const dir = project({ 'src/server.ts': shared });
    expect((await tg(dir, 'unlink', 'src/server.ts#App#listen', 'implements', 'reqs#Refresh', '--write')).code).toBe(0);
    expect(read(dir, 'src/server.ts')).toBe(shared.replace(', implements:: [[reqs#Refresh]]', ''));
  });

  it('says so when there is no such edge', async () => {
    const r = await tg(project(), 'unlink', 'decisions#Other', 'cites', 'reqs#Refresh', '--write');
    expect(r.code).toBe(0);
    expect(r.out).toContain('has no');
  });

  // @lat: [[tg-write#Drawings and code sources#Unlink in a comment]]
  // @tg: verifies:: [[openspec:tg-write#Unlink in a comment#Comment of one line]] {level: integration}
  // @tg: verifies:: [[openspec:tg-write#Unlink in a comment#Line that opens the comment]] {level: integration}
  it('removes a hidden edge with its comment, and refuses to break a comment open', async () => {
    const args = ['unlink', 'decisions#Other', 'cites', 'reqs#Refresh', '--write'];
    const one = project({ 'lat.md/decisions.md': `${DEC}\n<!-- ${TG} cites:: [[reqs#Refresh]] {since: "1"} -->\nAfter.\n` });
    expect((await tg(one, ...args)).code).toBe(0);
    expect(read(one, 'lat.md/decisions.md')).toBe(`${DEC}\nAfter.\n`);
    for (const comment of [`<!-- ${TG} cites:: [[reqs#Refresh]]\ncites:: [[reqs#Token expiry]] -->`, `<!-- ${TG} cites:: [[reqs#Token expiry]]\ncites:: [[reqs#Refresh]] -->`]) {
      const text = `${DEC}\n${comment}\n`;
      const several = project({ 'lat.md/decisions.md': text });
      const r = await tg(several, ...args);
      expect(r.code).toBe(2);
      expect(r.err).toContain('opens or closes a comment');
      expect(read(several, 'lat.md/decisions.md')).toBe(text);
    }
  });
});
