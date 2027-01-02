import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { markerOf } from '@typedgraph/core';
import { run, type Io } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { createRoleMcpServer } from '../src/commands/mcp-server.mjs';
import { servedRole, type RoleScope } from '../src/role-scope.mjs';

const TG = '@' + 'tg:';
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const write = (root: string, files: Record<string, string>) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
};

const TYPES = `---
schemas:
  Decision:
    template: "[[Templates/Decision]]"
    description: "A choice, as in [[decisions#Zebratitle tokens]]"
  Constraint: {elements: {verdict: {type: Decision, description: A choice inside a rule}}}
  Requirement: {}
  Scenario: {}
edgeTypes:
  constrains: {}
  motivated_by: {}
  supersedes: {}
  implements: {}
---
# Types
`;

// "zebra" words are planted in what the roles hide; "yakparent" is the hidden parent of a visible section.
const FILES: Record<string, string> = {
  'Types/types.md': TYPES,
  'lat.md/lat.md': '# Index\n\nEverything.\n\n- [[decisions]]\n- [[constraints]]\n- [[notes]]\n',
  'lat.md/decisions.md': `---
type: Decision
---
# Decisions

Choices.

## Zebratitle tokens

Zebratext expires quickly, by [[constraints#Session limit]].

- motivated_by:: [[constraints#Session limit]] {ticket: "zebraticket"}
- supersedes:: [[decisions#Zebratitle cookies]]

## Zebratitle cookies

Zebratext in cookies.
`,
  'lat.md/constraints.md': `---
type: Constraint
---
# Constraints

Rules.

## Session limit

One hour, see [[decisions#Zebratitle tokens|zebraalias]] and [it](decisions.md#zebratitle-tokens).

- constrains:: [[decisions#Zebratitle tokens]] {strength: must, reason: "zebrareason"}
- constrains:: [[openspec:auth#Login]]

## Rate limit

<verdict id="quagga">

Quaggatext was chosen.

- constrains:: [[openspec:auth#Login]] {reason: "quaggareason"}

</verdict>

Ten calls a minute.
`,
  'lat.md/notes.md': `# Notes

Loose notes.

## Yakparent

Zebratext of the parent.

### Kept child

Child text about tokens.
`,
  'openspec/specs/auth/spec.md': `# auth

## Requirements

### Requirement: Login
The system SHALL log in, as [[decisions#Zebratitle tokens]] says.

#### Scenario: Good password
- **WHEN** the password is marmalade
- **THEN** the user is in
`,
  'src/auth.ts': `// ${TG} implements:: [[decisions#Zebratitle tokens]]
// ${TG} implements:: [[openspec:auth#Login]]
export function login() {}
`,
};
const HIDDEN = 'lat.md/decisions#Decisions#Zebratitle tokens';
const LIMIT = 'lat.md/constraints#Constraints#Session limit';
const CHILD = 'lat.md/notes#Notes#Yakparent#Kept child';

const SELECT = ['MATCH (c:Constraint) RETURN c', 'MATCH (r:Requirement) RETURN r', "MATCH (s:Section {title: 'Kept child'}) RETURN s"];
const role = (extra: object = {}) => ({ purpose: 'Review designs', select: SELECT, budget: 4000, ...extra });

function project(reviewer: object = role(), files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'tg-role-mcp-'));
  dirs.push(root);
  write(root, { ...FILES, '.tg/config.json': JSON.stringify({ sessions: { enabled: true }, roles: { reviewer, quiet: { purpose: 'Hide', exclude: { types: ['Decision'] } } } }), ...files });
  return root;
}

const ioFor = (root: string, extra: Partial<Io> = {}): Io => ({ cwd: root, out: () => undefined, err: () => undefined, env: {}, interactive: false, ...extra });

async function tg(root: string, args: string[], extra: Partial<Io> = {}): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await run(args, ioFor(root, { ...extra, out: (t) => (out += t), err: (t) => (err += t) }));
  return { code, out, err };
}

interface Result { text: string; isError: boolean; structured?: Record<string, unknown> }

async function connect(root: string, scope: RoleScope = servedRole(root, 'reviewer'), extra: Partial<Io> = {}) {
  const server = createRoleMcpServer(root, ioFor(root, extra), scope);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 't', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<Result> => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean; structuredContent?: Record<string, unknown> };
    return { text: r.content[0]!.text, isError: r.isError === true, structured: r.structuredContent };
  };
  return { client, call, scope };
}

describe('commands behind a role', () => {
  // @lat: [[tests/tg-roles#Role results#Command without role support]]
  it('refuses a command that does not support roles', async () => {
    const root = project();
    const scope = servedRole(root, 'reviewer');
    for (const args of [['check'], ['ontology', 'check'], ['trace'], ['role', 'show', 'reviewer']]) {
      const r = await tg(root, args, { role: scope });
      expect([r.code, r.out], args.join(' ')).toEqual([2, '']);
      expect(r.err).toContain('cannot run behind the role "reviewer"');
    }
    expect((await tg(root, ['check'])).err).not.toContain('role');
    expect((await tg(root, ['cypher', '--sessions', 'MATCH (n) RETURN n'], { role: scope })).code).toBe(2);
  });

  // @lat: [[tests/tg-roles#Role results#Hidden section by id]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role results#Hidden section by id]] {level: integration}
  it('answers a hidden id with its marker, or its title where the role shows titles', async () => {
    const marker = markerOf('reviewer', HIDDEN);
    const { call } = await connect(project());
    expect((await call('tg_section', { query: HIDDEN })).text).toBe(`${marker} (Decision)\nHidden from the role "reviewer".\n`);
    expect((await call('tg_locate', { query: HIDDEN })).text).toBe(`${marker} (Decision)\nHidden from the role "reviewer".\n`);
    expect((await call('tg_refs', { query: HIDDEN })).text).toContain(marker);
    expect((await call('tg_expand', { text: `see [[${HIDDEN}]]` })).text).toContain(`see ${marker} (Decision)`);
    const titled = await connect(project(role({ outside: 'title' })));
    expect((await titled.call('tg_section', { query: HIDDEN })).text).toBe('Decision: Zebratitle tokens\nHidden from the role "reviewer".\n');
    // An excluded one stays a marker.
    const excluded = await connect(project(role({ outside: 'title', exclude: { types: ['Decision'] } })));
    expect((await excluded.call('tg_section', { query: HIDDEN })).text).toContain(`${marker} (Decision)`);
  });

  // @lat: [[tests/tg-roles#Role results#Hidden section behind a silent role]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role results#Hidden section behind a silent role]] {level: integration}
  it('answers a silently hidden id like one that does not exist', async () => {
    const { call } = await connect(project({ ...role({ outside: 'silent' }), select: SELECT.slice(0, 1) }));
    const unknown = 'lat.md/decisions#Decisions#Quite another thing';
    for (const [hidden, missing] of [[HIDDEN, unknown], ['openspec:auth#Login', 'openspec:auth#Logon']] as const) {
      for (const name of ['tg_section', 'tg_locate', 'tg_refs']) {
        const [a, b] = [await call(name, { query: hidden }), await call(name, { query: missing })];
        expect(a.text.replaceAll(hidden, 'X'), name).toBe(b.text.replaceAll(missing, 'X'));
      }
      const [a, b] = [await call('tg_context', { targets: [hidden] }), await call('tg_context', { targets: [missing] })];
      expect(a.text.replaceAll(hidden, 'X')).toBe(b.text.replaceAll(missing, 'X'));
      const [c, d] = [await call('tg_expand', { text: `[[${hidden}]]` }), await call('tg_expand', { text: `[[${missing}]]` })];
      expect(c.text.replaceAll(hidden, 'X')).toBe(d.text.replaceAll(missing, 'X'));
    }
  });

  // @lat: [[tests/tg-roles#Role results#References of a requirement]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role requirement lookup#References of a requirement behind a role]] {level: integration}
  it('finds references of a visible requirement and expands its id, and gives a hidden one as its marker', async () => {
    const login = 'openspec:auth#Login';
    const open = await connect(project());
    const refs = (await open.call('tg_refs', { query: login })).text;
    expect(refs).toContain(`[[${LIMIT}]]`);
    expect(refs).toContain('* src/auth.ts:2');
    const expanded = (await open.call('tg_expand', { text: `see [[${login}]]` })).text;
    expect(expanded).toContain('openspec/specs/auth/spec.md:5-6');
    expect(expanded).not.toMatch(/zebra/i);
    const closed = await connect(project({ ...role(), select: SELECT.slice(0, 1) }));
    const marker = `${markerOf('reviewer', login)} (Requirement)`;
    expect((await closed.call('tg_refs', { query: login })).text).toBe(`${marker}\nHidden from the role "reviewer".\n`);
    const hidden = (await closed.call('tg_expand', { text: `see [[${login}]]` })).text;
    expect(hidden).toContain(`see ${marker}`);
    expect(hidden).not.toContain('spec.md');
    // The section that links to it lists the marker.
    const linking = (await closed.call('tg_section', { query: LIMIT })).text;
    expect(linking.slice(linking.indexOf('## This section references:'))).toContain(`* ${marker}\n`);
    expect(linking).not.toContain(login);
  });

  // @lat: [[tests/tg-roles#Role results#Link in a hidden element]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role results#Link in a hidden element]] {level: integration}
  it('does not count a link in a hidden element as a reference', async () => {
    const files = { 'lat.md/constraints.md': FILES['lat.md/constraints.md']!.replace('Quaggatext was chosen.', 'Quaggatext was chosen, as [[constraints#Session limit]] allows.') };
    const from = '[[lat.md/constraints#Constraints#Rate limit]]';
    const text = async (reviewer: object, name: string, query: string) => (await (await connect(project(reviewer, files))).call(name, { query })).text;
    const hiding = role({ exclude: { types: ['Decision'] } });
    for (const query of ['openspec:auth#Login', LIMIT]) for (const name of ['tg_refs', 'tg_section']) expect(await text(hiding, name, query), `${name} ${query}`).not.toContain(from);
    expect(await text(hiding, 'tg_section', 'constraints#Rate limit')).not.toContain('This section references');
    const showing = role({ select: [...SELECT, 'MATCH (e:Element) RETURN e'] });
    expect(await text(showing, 'tg_refs', LIMIT)).toContain(from);
  });

  // @lat: [[tests/tg-roles#Role results#Hidden element by id]]
  it('answers the id of a hidden element like that of a hidden section, and does not count links to it', async () => {
    const files = { 'lat.md/notes.md': `${FILES['lat.md/notes.md']}\nSee [[constraints#^quagga]].\n`, 'src/b.ts': `// ${TG} implements:: [[constraints#^quagga]]\nexport function b() {}\n` };
    const id = 'lat.md/constraints#^quagga';
    for (const outside of ['marker', 'silent']) {
      const { call } = await connect(project(role({ outside, exclude: { types: ['Element'] } }), files));
      for (const name of ['tg_locate', 'tg_section', 'tg_refs']) {
        const { text } = await call(name, { query: id });
        if (outside === 'marker') expect(text, name).toMatch(/^\[?hidden:.*\nHidden from the role "reviewer"\.\n$/);
        else expect(text.replaceAll(id, 'X'), name).toBe((await call(name, { query: 'lat.md/constraints#^nope' })).text.replaceAll('lat.md/constraints#^nope', 'X'));
      }
      const refs = (await call('tg_refs', { query: 'constraints#Rate limit' })).text;
      expect(refs).toContain('No references found.');
    }
    const open = await connect(project(role({ select: [...SELECT, 'MATCH (e:Element) RETURN e'] }), files));
    const refs = (await open.call('tg_refs', { query: 'constraints#Rate limit' })).text;
    expect(refs).toContain(`[[${CHILD}]]`);
    expect(refs).toContain('* src/b.ts:1');
  });

  // @lat: [[tests/tg-roles#Role results#Markdown notes]]
  it.each(['marker', 'silent'] as const)('shows visible Markdown notes and hides the others, with outside %s', async (outside) => {
    const select = ["MATCH (c:Chapter) RETURN c", 'MATCH (c:Constraint) RETURN c'];
    const root = project(role(), {
      'Types/types.md': TYPES.replace('  Requirement: {}\n', '  Requirement: {}\n  Chapter: {}\n  Idea: {}\n'),
      '.tg/config.json': JSON.stringify({ notes: ['book'], roles: { reviewer: role({ select, outside }) } }),
      // `constraints` is also a docs file: a link written in a note means the note.
      'book/intro.md': '---\ntype: Chapter\n---\n# Intro\n\nOpening about walrus, see [[Zebranote|zebraalias]], [it](ideas/Zebranote.md), [[Zebranote#Zebrapart]] and [[constraints|zebraalias]].\n\n## Part\n\nMore walrus.\n',
      'book/ideas/Zebranote.md': '---\ntype: Idea\n---\n# Zebraheading\n\nZebratext walrus.\n\n## Zebrapart\n\nZebratext.\n',
      'book/ideas/constraints.md': '---\ntype: Idea\n---\nZebratext walrus.\n',
      'lat.md/constraints.md': '---\ntype: Constraint\n---\n# Constraints\n\nRules.\n\n## Session limit\n\nOne hour, see [[Zebranote|zebraalias]].\n',
      'lat.md/decisions.md': '# Decisions\n\nChoices.\n',
      'src/auth.ts': 'export function login() {}\n',
      'openspec/specs/auth/spec.md': '# auth\n',
    });
    const { call } = await connect(root);
    const seen = [
      await call('tg_section', { query: 'book/intro#Intro' }),
      await call('tg_section', { query: LIMIT }),
      await call('tg_search', { query: 'walrus' }),
      await call('tg_locate', { query: 'Intro' }),
      await call('tg_cypher', { query: 'MATCH (c:Chapter)-[r]->(x) RETURN c, r, x' }),
      await call('tg_cypher', { query: 'MATCH (i:Idea) RETURN i' }),
      await call('tg_context', { targets: ['book/intro'] }),
    ].map((r) => r.text);
    for (const at of [0, 2, 3]) expect(seen[at]).toContain('book/intro');
    expect(seen[0]).toContain('Opening about walrus');
    expect(seen[6]).toContain('"items"');
    for (const text of seen) expect(text).not.toMatch(/zebra/i);
    if (outside === 'silent') for (const text of seen) expect(text).not.toMatch(/hidden:|matched and/);
    else expect(seen[0]).toContain(markerOf('reviewer', 'book/ideas/Zebranote.md'));
    for (const target of ['book/ideas/Zebranote', 'book/ideas/Zebranote.md', 'book/ideas/Zebranote#Zebraheading#Zebrapart']) {
      const r = await call('tg_context', { targets: [target] });
      expect(r.isError, target).toBe(true);
      expect(r.text.replaceAll(target, '')).not.toMatch(/zebra/i);
      for (const name of ['tg_section', 'tg_refs']) expect((await call(name, { query: target })).text.replaceAll(target, ''), name).not.toMatch(/zebra/i);
    }
    const content = (await tg(root, ['role', 'show', 'reviewer', '--content'])).out;
    expect(content).toContain('More walrus.');
    expect(content).not.toMatch(/zebra/i);
  });

  // @lat: [[tests/tg-roles#Role results#Search with hidden matches]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role results#Search with hidden matches]] {level: integration}
  it('returns the visible matches of a search and counts the hidden ones by type', async () => {
    const files = {
      'lat.md/decisions.md': '---\ntype: Decision\n---\n# Decisions\n\nChoices.\n\n## Zebra one\n\nAbout walrus.\n\n## Zebra two\n\nAbout walrus.\n\n## Zebra three\n\nAbout walrus.\n',
      'lat.md/constraints.md': '---\ntype: Constraint\n---\n# Constraints\n\nRules.\n\n## First\n\nA walrus rule.\n\n## Second\n\nA walrus limit.\n',
    };
    const { call } = await connect(project(role(), files));
    const r = await call('tg_search', { query: 'walrus' });
    expect(r.text).toContain('[[lat.md/constraints#Constraints#First]]');
    expect(r.text).toContain('[[lat.md/constraints#Constraints#Second]]');
    expect(r.text).toContain('3 Decisions matched and are hidden');
    expect(r.text).not.toMatch(/zebra/i);
    const titled = await connect(project(role({ outside: 'title' }), files));
    expect((await titled.call('tg_search', { query: 'walrus' })).text).toContain('Hidden Decision: Zebra two');
    const silent = await connect(project(role({ outside: 'silent' }), files));
    expect((await silent.call('tg_search', { query: 'walrus' })).text).not.toMatch(/hidden/i);
  });

  // @lat: [[tests/tg-roles#Role results#Search finds a requirement]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role requirement lookup#Search finds a requirement]] {level: integration}
  it('finds a scenario by a word of its steps, and prints it by that id', async () => {
    const { call } = await connect(project());
    const id = 'openspec:auth#Login#Good password';
    expect((await call('tg_search', { query: 'marmalade' })).text).toContain(`[[${id}]]`);
    expect((await call('tg_section', { query: id })).text).toContain('the password is marmalade');
    const login = (await call('tg_section', { query: 'openspec:auth#Login' })).text;
    expect(login).toContain(`The system SHALL log in, as ${markerOf('reviewer', HIDDEN)} (Decision) says.`);
    expect(login).toContain('* src/auth.ts:2');
    expect((await call('tg_locate', { query: 'Login' })).text).toContain('* Requirement: [[openspec:auth#Login]]');
  });

  // @lat: [[tests/tg-roles#Role results#Search behind a narrow role]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role search cache#Search behind a narrow role]] {level: integration}
  it('keeps every section in the embedding cache', async () => {
    let embedded = 0;
    const fetch = (async (_url: unknown, init: { body: string }) => {
      const { input } = JSON.parse(init.body) as { input: string[] };
      embedded += input.length;
      return new Response(JSON.stringify({ embeddings: input.map((t) => [t.length, 1, 2]) }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof globalThis.fetch;
    const env = { TG_EMBED_PROVIDER: 'ollama' };
    const root = project();
    expect((await tg(root, ['reindex'], { env, fetch })).out).toMatch(/Indexed \d+ sections/);
    const all = embedded;
    expect(all).toBeGreaterThan(5);
    const { call } = await connect(root, undefined, { env, fetch });
    embedded = 0;
    const r = await call('tg_search', { query: 'tokens' });
    expect(r.text).toContain('hybrid match');
    expect(r.text).not.toMatch(/zebra/i);
    expect(embedded).toBe(1);
    expect((await tg(root, ['reindex'], { env, fetch })).out).toContain(`0 embedded, ${all} reused`);
  });
});

describe('context behind a role', () => {
  // @lat: [[tests/tg-roles#Role context#Hidden decision binds the code]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role context#Hidden decision binds the code]] {level: integration}
  it('says that a hidden decision binds the code, without its text or title', async () => {
    const { call } = await connect(project());
    const r = await call('tg_context', { targets: ['src/auth.ts'] });
    const items = r.structured!.items as { id: string; kind: string; title: string; text: string; file: string | null; supersededBy: string | null }[];
    const marker = markerOf('reviewer', HIDDEN);
    expect(items.find((i) => i.id === marker)).toMatchObject({ kind: 'decision', title: 'Decision', text: '', file: null, props: {} });
    // The decision it supersedes is hidden too, and names it by its marker.
    expect(items.find((i) => i.supersededBy !== null)!.supersededBy).toBe(marker);
    expect(items.map((i) => i.id)).toContain('openspec:auth#Login');
    expect(r.text).not.toMatch(/zebra/i);
    const silent = await connect(project(role({ outside: 'silent' })));
    const quiet = await silent.call('tg_context', { targets: ['src/auth.ts'] });
    expect(quiet.text).not.toMatch(/zebra|hidden/i);
    expect(quiet.text).toContain('openspec:auth#Login');
  });

  // @lat: [[tests/tg-roles#Role context#Hidden target]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role context#Hidden target behind a silent role]] {level: integration}
  it('refuses a hidden target before walking from it', async () => {
    const silent = await connect(project(role({ outside: 'silent' })));
    expect(await silent.call('tg_context', { targets: [HIDDEN] })).toMatchObject({ isError: true, text: `unknown target "${HIDDEN}"\n` });
    const { call } = await connect(project());
    expect(await call('tg_context', { targets: [HIDDEN] })).toMatchObject({ isError: true, text: `${markerOf('reviewer', HIDDEN)} (Decision)\nHidden from the role "reviewer".\n` });
  });

  // @lat: [[tests/tg-roles#Role context#Edge of a hidden node]]
  it('leaves out the properties of an edge that a hidden node wrote', async () => {
    for (const outside of ['marker', 'silent']) {
      const { call } = await connect(project(role({ outside })));
      const r = await call('tg_context', { targets: ['src/auth.ts'] });
      expect((r.structured!.items as { id: string; props: object }[]).find((i) => i.id === LIMIT)).toMatchObject({ props: {} });
      expect(r.text).not.toContain('zebraticket');
    }
  });

  // @lat: [[tests/tg-roles#Role context#Hidden AsciiDoc note]]
  it('refuses a hidden AsciiDoc note as a target, and redacts links to one without sections', async () => {
    const config = (outside: string) => JSON.stringify({ notes: ['notes/**/*.adoc'], roles: { reviewer: role({ outside }) } });
    const files = (outside: string) => ({
      '.tg/config.json': config(outside),
      'notes/plan.adoc': '= Plan\n\n== Body\n\nText.\n',
      'notes/bare.adoc': '= Bare\n\nText.\n',
      'lat.md/more.md': '---\ntype: Constraint\n---\n# More\n\nMore rules.\n\n## Bound\n\nBinds notes.\n\n- constrains:: [[notes/plan.adoc#Body]]\n- constrains:: [[notes/bare.adoc]]\n',
    });
    const silent = await connect(project(role(), files('silent')));
    for (const t of ['notes/plan.adoc', 'notes/plan.adoc#Body', './notes/plan.adoc']) expect(await silent.call('tg_context', { targets: [t] })).toMatchObject({ isError: true, text: `unknown target "${t}"\n` });
    const bound = (await silent.call('tg_section', { query: 'more#Bound' })).text;
    expect(bound).toContain('Binds notes');
    expect(bound).not.toMatch(/adoc|constrains/);
    const { call } = await connect(project(role(), files('marker')));
    const refused = await call('tg_context', { targets: ['notes/plan.adoc#Body'] });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain(markerOf('reviewer', 'notes/plan.adoc'));
    expect((await call('tg_section', { query: 'more#Bound' })).text).toContain(markerOf('reviewer', 'notes/bare.adoc'));
  });

  // @lat: [[tests/tg-roles#Role context#Omitted items]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role context#Omitted items]] {level: integration}
  it('names omitted hidden items by their marker', async () => {
    const { call } = await connect(project());
    const r = await call('tg_context', { targets: ['src/auth.ts'], budget: 50 });
    const omitted = r.structured!.omitted as { id: string }[];
    expect(omitted.map((o) => o.id)).toContain(markerOf('reviewer', HIDDEN));
    expect(r.text).not.toMatch(/zebra/i);
  });

  // @lat: [[tests/tg-roles#Role context#Budget cap]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role context#Budget cap]] {level: integration}
  it('takes the budget of the role as the default and the most', async () => {
    const { call } = await connect(project());
    for (const [asked, given] of [[20000, 4000], [undefined, 4000], [300, 300]]) {
      expect((await call('tg_context', { targets: ['src/auth.ts'], ...(asked ? { budget: asked } : {}) })).structured!.budget).toBe(given);
    }
  });
});

describe('role server', () => {
  // @lat: [[tests/tg-roles#Role server#Tools behind a role]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role server#Tools behind a role]] {level: integration}
  it('lists the eight read tools, also with sessions enabled, and takes no role argument', async () => {
    const { client } = await connect(project());
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['tg_context', 'tg_cypher', 'tg_expand', 'tg_locate', 'tg_ontology', 'tg_refs', 'tg_search', 'tg_section']);
    for (const t of tools) {
      expect(t.annotations?.readOnlyHint, t.name).toBe(true);
      expect(Object.keys(t.inputSchema.properties ?? {}), t.name).not.toEqual(expect.arrayContaining([expect.stringMatching(/role|sessions|episodes|check/)]));
    }
    expect(client.getInstructions()).toContain('Review designs');
    expect(client.getInstructions()).toContain('may be hidden');
  });

  // @lat: [[tests/tg-roles#Role server#Silent role]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role server#Silent role]] {level: integration}
  it('does not say that a silent role hides anything', async () => {
    const { client } = await connect(project(role({ outside: 'silent' })));
    expect(client.getInstructions()).toContain('Review designs');
    expect(client.getInstructions()).not.toMatch(/hid/i);
  });

  // @lat: [[tests/tg-roles#Role server#Ontology without findings]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role ontology listing#Ontology without findings]] {level: integration}
  it('lists the ontology without anything outside the schema folder', async () => {
    const { call } = await connect(project());
    const r = await call('tg_ontology');
    expect(r.isError).toBe(false);
    expect(JSON.parse(r.text).types.map((t: { type: string }) => t.type)).toContain('Decision');
    expect(r.text).not.toMatch(/zebra|Templates|lat\.md/i);
  });

  // @lat: [[tests/tg-roles#Role server#Unknown role]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role server start#Unknown role]] {level: integration}
  it('refuses an unknown or broken role, and one that would also write', async () => {
    const root = project();
    expect(await tg(root, ['mcp', '--role', 'nobody'])).toEqual({ code: 2, out: '', err: 'no role "nobody". Declared roles: reviewer, quiet\n' });
    expect((await tg(root, ['mcp', '--role', 'reviewer', '--proposed-by', '[[team#Bot]]'])).err).toContain('cannot be used with --proposed-by');
    const broken = await tg(project(role({ select: ['MATCH (n) RETURN n.title'] })), ['mcp', '--role', 'reviewer']);
    expect(broken.code).toBe(2);
    expect(broken.err).toContain('must return nodes or paths');
  });

  // @lat: [[tests/tg-roles#Role server#Role that only hides]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role server start#Role that only hides]] {level: integration}
  it('refuses a role without a select', async () => {
    const r = await tg(project(), ['mcp', '--role', 'quiet']);
    expect([r.code, r.out]).toEqual([2, '']);
    expect(r.err).toContain('role "quiet" has no "select"');
  });

  // @lat: [[tests/tg-roles#Role server#Config edited while running]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role server start#Config edited while running]] {level: integration}
  it('keeps the role as it was at the start', async () => {
    const root = project(role({ select: ['MATCH (n) RETURN n'], exclude: { types: ['Decision'] } }));
    const { call } = await connect(root);
    write(root, { '.tg/config.json': JSON.stringify({ roles: { reviewer: { purpose: 'All', select: ['MATCH (n) RETURN n'] } } }) });
    expect((await call('tg_section', { query: HIDDEN })).text).toContain('(Decision)\nHidden');
  });

  // @lat: [[tests/tg-roles#Role server#Docs edited while running]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role server start#Docs edited while running]] {level: integration}
  it('reads docs as they are at each call, and builds the graph only after a change', async () => {
    const root = project();
    const { call, scope } = await connect(root);
    for (let i = 0; i < 5; i++) await call(i % 2 ? 'tg_section' : 'tg_locate', { query: LIMIT });
    write(root, { 'lat.md/constraints.md': `${FILES['lat.md/constraints.md']}\n## Added rule\n\nFresh.\n` });
    for (let i = 0; i < 5; i++) expect((await call('tg_section', { query: 'constraints#Constraints#Added rule' })).text).toContain('Fresh.');
    expect(scope.builds).toBe(2);
    // A new spec counts as a change as well.
    write(root, { 'openspec/specs/pay/spec.md': '# pay\n\n## Requirements\n\n### Requirement: Paying\nIt SHALL pay.\n' });
    expect((await call('tg_section', { query: 'openspec:pay#Paying' })).text).toContain('It SHALL pay.');
    expect(scope.builds).toBe(3);
  });

  // @lat: [[tests/tg-roles#Role server#Ignored files edited while running]]
  it('reads an ignored source file again at each call', async () => {
    const root = project(role(), { '.gitignore': 'build/\n', 'build/gen.ts': 'export const A = 1;\n', 'lat.md/gen.md': '---\ntype: Constraint\n---\n# Gen\n\nGenerated.\n\n## Output\n\nSee [[build/gen.ts#A]].\n' });
    const { call } = await connect(root);
    expect((await call('tg_section', { query: 'gen#Output' })).text).toContain('A = 1');
    write(root, { 'build/gen.ts': 'export const A = 2;\n' });
    expect((await call('tg_section', { query: 'gen#Output' })).text).toContain('A = 2');
  });

  // @lat: [[tests/tg-roles#Role server#Role that fails later]]
  it('gives an error and no content from every tool once a query of the role fails', async () => {
    const root = project(role({ select: ['MATCH (c:Constraint) RETURN c', "MATCH (n:Section {title: 'Trap'}) RETURN n.title"] }));
    // A query that returns no row fails only when it finds something.
    const { client, call } = await connect(root);
    write(root, { 'lat.md/notes.md': '# Notes\n\nLoose.\n\n## Trap\n\nNow it matches.\n' });
    const args: Record<string, Record<string, unknown>> = { tg_expand: { text: `[[${LIMIT}]]` }, tg_cypher: { query: 'MATCH (n) RETURN n' }, tg_context: { targets: ['src/auth.ts'] }, tg_ontology: {} };
    for (const { name } of (await client.listTools()).tools) {
      const r = await call(name, args[name] ?? { query: LIMIT });
      expect(r.isError, name).toBe(true);
      expect(r.text, name).toContain('role "reviewer" cannot be used');
      expect(r.text, name).not.toMatch(/One hour|Constraint"/);
    }
  });
});

describe('leaks', () => {
  const words = ['tokens', 'expires quickly', 'cookies', 'Zebratitle tokens', 'zebratitel tokens', 'zebratext', 'decisions', 'Decisions', 'notes', 'Yakparent', 'Session limit', 'Login', 'Good password', 'Kept child', HIDDEN, LIMIT, CHILD, 'openspec:auth#Login', 'openspec:auth#Zebratitle', 'Rate limit', 'chosen', 'lat.md/constraints#^quagga'];
  const queries = ['MATCH (n) RETURN n', 'MATCH (a)-[r]->(b) RETURN a, r, b', 'MATCH p = (:Constraint)-[*1..2]-() RETURN p', 'MATCH (n) RETURN collect(properties(n))', "MATCH (n) WHERE toLower(n.summary) CONTAINS 'zeb' + 'ra' RETURN n.summary"];
  const targets = [['src/auth.ts'], ['src/auth.ts#login'], [LIMIT], ['openspec:auth#Login'], [CHILD], [HIDDEN]];

  // @lat: [[tests/tg-roles#Leaks#No tool gives hidden text]]
  it.each((['marker', 'title', 'silent'] as const).flatMap((outside) => [true, false].map((excluded) => ({ outside, excluded }))))('gives no hidden text or title with $outside, excluded: $excluded', async ({ outside, excluded }) => {
    const root = project(role({ outside, ...(excluded ? { exclude: { types: ['Decision'] } } : {}) }));
    const { call, scope } = await connect(root);
    const outputs: { from: string; asked: string; text: string }[] = [];
    const add = (from: string, asked: string, text: string) => outputs.push({ from, asked, text });
    const cli = async (asked: string, ...args: string[]) => {
      const r = await tg(root, args, { role: scope });
      add(args.slice(0, 2).join(' '), asked, r.out + r.err);
    };
    for (const w of words) {
      for (const name of ['tg_locate', 'tg_section', 'tg_refs', 'tg_search']) add(name, w, (await call(name, { query: w })).text);
      add('tg_expand', w, (await call('tg_expand', { text: `see [[${w}]]` })).text);
      for (const cmd of ['locate', 'section', 'refs', 'search', 'expand']) await cli(w, cmd, '--json', '--', cmd === 'expand' ? `[[${w}]]` : w);
    }
    for (const q of queries) {
      add('tg_cypher', '', (await call('tg_cypher', { query: q })).text);
      await cli('', 'cypher', q);
    }
    for (const t of targets) {
      for (const budget of [undefined, 60]) add('tg_context', t[0]!, (await call('tg_context', { targets: t, ...(budget ? { budget } : {}) })).text);
      await cli(t[0]!, 'context', '--', ...t);
      await cli(t[0]!, 'context', '--budget', '60', '--', ...t);
    }
    add('tg_ontology', '', (await call('tg_ontology')).text);
    await cli('', 'ontology');

    expect(outputs.length).toBeGreaterThan(200);
    // The Decision's own words, and what the hidden parent of a visible section says.
    const titlesShown = outside === 'title';
    for (const { from, asked, text } of outputs) {
      // A tool may repeat what it was asked, and the id of a visible section holds the title of its parent.
      const said = [CHILD, asked].filter(Boolean).reduce((t, x) => t.replaceAll(x, ''), text);
      const where = `${from} ${asked}\n${text}`;
      expect(said, where).not.toMatch(/zebratext/i);
      expect(said, where).not.toMatch(/zebraticket/i);
      // The properties of an edge line are the visible section's own text; the graph leaves them out.
      if (/cypher|context/.test(from)) expect(said, where).not.toMatch(/zebrareason/i);
      if (!titlesShown || excluded) expect(said, where).not.toMatch(/zebraalias/i);
      if (!titlesShown || excluded) expect(said, where).not.toMatch(/zebratitle/i);
      if (!titlesShown) expect(said, where).not.toMatch(/yakparent/i);
      // An excluded element is cut out of the visible section around it, with its edges.
      if (excluded) expect(said, where).not.toMatch(/quagga/i);
      if (outside === 'silent') expect(said, where).not.toMatch(/hidden:|matched and|"hidden":/i);
    }
    // The test would pass on a server that says nothing.
    const all = outputs.map((o) => o.text).join('\n');
    if (!excluded) expect(all).toContain('Quaggatext');
    for (const seen of ['One hour', 'Ten calls a minute', 'the password is marmalade', 'Child text about tokens']) expect(all).toContain(seen);
    if (outside === 'title' && !excluded) expect(all).toContain('Hidden Decision: Zebratitle tokens');
  });
});

describe('the ontology behind a role', () => {
  // Decision is a kind of Record, so a join has an inferred tgs:instance_of to check.
  const types = TYPES.replace('  Decision:\n', '  Record: {}\n  Decision:\n    is: Record\n');
  const DUMP = ['MATCH (n) RETURN n', 'MATCH (a)-[r]->(b) RETURN a, r, b', 'MATCH (n) RETURN properties(n)'];
  const joined = async (root: string, scope: RoleScope | undefined, query: string) => {
    const r = await tg(root, ['cypher', '--ontology', '--json', query], scope ? { role: scope } : {});
    expect([r.code, r.err], query).toEqual([0, '']);
    return { text: r.out, rows: (JSON.parse(r.out) as { rows: unknown[][] }).rows };
  };
  const INSTANCES = "MATCH (n)-[i:`tgs:instance_of`]->(t:`tgs:SchemaType`) WHERE t.name IN ['Decision', 'Record'] RETURN t.name, i.inferred, n.title, n.hidden ORDER BY t.name";

  // @lat: [[tests/tg-roles#Role results#Ontology join behind a role]]
  // @tg: verifies:: [[openspec:schema-graph#Joined behind a role#Hidden nodes stay hidden]] {level: integration}
  it.each(['silent', 'marker'] as const)('joins the ontology to the limited graph only, with outside %s', async (outside) => {
    const root = project(role({ outside, exclude: { types: ['Decision'] } }), { 'Types/types.md': types });
    const scope = servedRole(root, 'reviewer');
    // Without the role the join does reach what the role hides, so finding none of it below means something.
    expect((await joined(root, undefined, DUMP[0]!)).text).toMatch(/zebratext/i);
    for (const query of DUMP) expect((await joined(root, scope, query)).text, query).not.toMatch(/zebratext|zebraticket|zebrareason|quagga/i);
    const instances = (await joined(root, scope, INSTANCES)).rows;
    if (outside === 'silent') expect(instances).toEqual([]);
    else {
      // A marker keeps its labels, so its tgs:instance_of says no more than they do.
      expect(instances.length).toBeGreaterThan(0);
      for (const [name, inferred, title, hidden] of instances) expect([name, inferred, title, hidden]).toEqual([name, name === 'Record', null, true]);
    }
    // The schema half is what `tg ontology` lists to a role: redacted texts and no template link.
    const decision = (await joined(root, scope, "MATCH (t:`tgs:SchemaType` {name: 'Decision'}) RETURN t.description, t.template")).rows;
    expect(decision[0]![1]).toBeNull();
    expect(decision[0]![0]).toContain('A choice, as in');
    expect(decision[0]![0]).not.toMatch(/zebra/i);
  });

  // @lat: [[tests/tg-roles#Role results#Ontology query behind a role]]
  // @tg: verifies:: [[openspec:schema-graph#Ontology behind a role#Ontology alone behind a role]] {level: integration}
  it('queries the whole ontology tg ontology lists, redacted the same way', async () => {
    const root = project(role({ outside: 'marker', exclude: { types: ['Decision'] } }), { 'Types/types.md': types });
    const scope = servedRole(root, 'reviewer');
    const { client, call } = await connect(root, scope);
    const rows = (text: string) => (JSON.parse(text) as { rows: unknown[][] }).rows;
    const listed = JSON.parse((await call('tg_ontology')).text) as { types: { type: string; description: string | null }[]; edgeTypes: { type: string }[] };
    const names = (label: string) => `MATCH (n:\`tgs:${label}\`) WHERE n.declared AND NOT coalesce(n.inverse, false) RETURN n.name, n.description, n.template ORDER BY n.name`;
    const DECISION = "MATCH (t:`tgs:SchemaType` {name: 'Decision'}) RETURN t.description";

    const only = async (query: string) => {
      const r = await tg(root, ['ontology', 'cypher', '--json', query], { role: scope });
      expect([r.code, r.err], query).toEqual([0, '']);
      // The role server runs the same query.
      expect(rows((await call('tg_cypher', { query, ontology: 'only' })).text), query).toEqual(rows(r.out));
      return rows(r.out);
    };
    const found = await only(names('SchemaType'));
    expect(found.map((r) => r[0])).toEqual(listed.types.map((t) => t.type).sort());
    expect(found.map((r) => r[0])).toContain('Decision');
    expect(found.map((r) => r[1])).toEqual([...listed.types].sort((a, b) => (a.type < b.type ? -1 : 1)).map((t) => t.description ?? null));
    expect(found.every((r) => r[2] === null)).toBe(true);
    expect((await only(names('SchemaEdgeType'))).map((r) => r[0])).toEqual(listed.edgeTypes.map((t) => t.type).sort());
    expect(await only('MATCH (s:Section) RETURN count(s)')).toEqual([[0]]);
    // Without the role the description does name the hidden section, so its absence means something.
    expect((await tg(root, ['ontology', 'cypher', '--json', DECISION])).out).toMatch(/zebra/i);
    for (const query of DUMP) expect(JSON.stringify(await only(query)), query).not.toMatch(/zebra|quagga/i);

    // `join` is `tg cypher --ontology`, and without the argument there are no schema nodes.
    expect(rows((await call('tg_cypher', { query: INSTANCES, ontology: 'join' })).text)).toEqual((await joined(root, scope, INSTANCES)).rows);
    expect(rows((await call('tg_cypher', { query: 'MATCH (t:`tgs:SchemaType`) RETURN count(t)' })).text)).toEqual([[0]]);
    const cypher = (await client.listTools()).tools.find((t) => t.name === 'tg_cypher')!;
    expect(Object.keys(cypher.inputSchema.properties ?? {})).toEqual(['query', 'ontology']);
  });
});
