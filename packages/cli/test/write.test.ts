import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { keepsEveryLine } from '@typedgraph/core';
import { afterEach, describe, expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { teamAgent, withMcp } from '../src/commands/init.mjs';
import { createTgMcpServer } from '../src/commands/mcp-server.mjs';
import { writeSchema, type WriteResult } from '../src/write.mjs';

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

async function json(cwd: string, ...args: string[]): Promise<{ code: number; r: WriteResult }> {
  const x = await tg(cwd, ...args, '--json');
  expect(x.err).toBe('');
  return { code: x.code, r: writeSchema.parse(JSON.parse(x.out)) };
}

function write(dir: string, files: Record<string, string>): void {
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), text);
  }
}

const read = (dir: string, p: string) => readFileSync(join(dir, p), 'utf8');

const DECISIONS = `---
type: Decision
---
# Decisions

Choices we made, with their reasons.

## Long-lived sessions

Sessions used to last a day.
`;

function project(extra: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-write-'));
  dirs.push(dir);
  write(dir, {
    'Types/code-types.md': bundled('code-types.md'),
    'Types/core-types.md': bundled('core-types.md'),
    'Types/team-types.md': bundled('team-types.md'),
    'Templates/Decision.md': bundled('templates/Decision.md'),
    'Templates/Concept.md': bundled('templates/Concept.md'),
    'lat.md/lat.md': '# Docs\n\nThe docs.\n\n- [[decisions]] — decisions\n- [[constraints]] — constraints\n- [[agents]] — agents\n- [[people]] — people\n',
    'lat.md/decisions.md': DECISIONS,
    'lat.md/constraints.md': '---\ntype: Constraint\n---\n# Constraints\n\nRules the code must keep.\n\n## Session limit\n\nA session lasts at most one hour.\n',
    'lat.md/agents.md': '---\ntype: TeamAgent\n---\n# Agents\n\nThe agents that work here.\n\n## Claude\n\nClaude Code, the coding agent.\n',
    'lat.md/people.md': '---\ntype: Member\n---\n# People\n\nThe people who work here.\n\n## Dana\n\n@dana, tech lead.\n',
    ...extra,
  });
  return dir;
}

/** `tg check` and `tg ontology check` both pass. */
async function clean(dir: string): Promise<void> {
  const c = await tg(dir, 'check');
  expect(c.out).toContain('All checks passed');
  const o = await tg(dir, 'ontology', 'check');
  expect(o.out).toContain('All typed edges agree');
}

const RECORD = ['record', 'Decision', '--title', 'Cache tokens in memory', '--summary', 'Tokens are cached per process.'];

async function mcpClient(dir: string, proposedBy?: string): Promise<Client> {
  const server = createTgMcpServer(dir, { cwd: dir, out: () => undefined, err: () => undefined, env: {}, interactive: false }, { proposedBy });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const c = new Client({ name: 'test', version: '1' });
  await c.connect(b);
  return c;
}

describe('tg record and tg link', () => {
  it('starts from a clean fixture', async () => {
    await clean(project());
  });

  describe('Record command', () => {
    // @tg: verifies:: [[openspec:tg-write#Record command#Record a decision]]
    // @lat: [[tests/tg-write#Record command]]
    it('appends a decision with its summary, the template headings and the edge, and the project stays clean', async () => {
      const dir = project();
      const { code, r } = await json(dir, ...RECORD, '--edge', 'motivated_by:: [[constraints#Session limit]]', '--write');
      expect(code).toBe(0);
      expect(r.applied).toBe(true);
      expect(r.section).toBe('lat.md/decisions#Decisions#Cache tokens in memory');
      const text = read(dir, 'lat.md/decisions.md');
      expect(text.startsWith(DECISIONS)).toBe(true);
      expect(text).toContain('\n## Cache tokens in memory\n\nTokens are cached per process.\n\n- motivated_by:: [[constraints#Session limit]]\n\n### Context\n');
      expect(text).toContain('### Consequences');
      expect(text).not.toMatch(/^- supersedes::\s*$/m);
      expect(r.added).toEqual([{ type: 'motivated_by', sign: 1, source: 'lat.md/decisions#Decisions#Cache tokens in memory', target: 'lat.md/constraints#Constraints#Session limit', props: {} }]);
      await clean(dir);
    });
  });

  describe('Section placement', () => {
    // @tg: verifies:: [[openspec:tg-write#Section placement#Several candidate files]]
    // @lat: [[tests/tg-write#Section placement]]
    it('asks for --file when several files have the type', async () => {
      const dir = project({ 'lat.md/more-decisions.md': DECISIONS.replace('Long-lived sessions', 'Other') });
      const x = await tg(dir, ...RECORD);
      expect(x.code).toBe(2);
      expect(x.err).toContain('lat.md/decisions.md');
      expect(x.err).toContain('lat.md/more-decisions.md');
    });

    // @tg: verifies:: [[openspec:tg-write#Section placement#No file of the type]]
    it('creates <docs>/<plural>.md for a type without a file', async () => {
      const dir = project();
      const { code } = await json(dir, 'record', 'Concept', '--title', 'Ledger', '--summary', 'The record of every charge.', '--write');
      expect(code).toBe(0);
      const text = read(dir, 'lat.md/concepts.md');
      expect(text.startsWith('---\ntype: Concept\n---\n# Concepts\n')).toBe(true);
      expect(text).toContain('## Ledger\n\nThe record of every charge.\n');
      await clean(dir);
    });

    // @tg: verifies:: [[openspec:tg-write#Section placement#File given by its absolute path]]
    it('takes --file as an absolute path', async () => {
      const dir = project();
      const { code, r } = await json(dir, ...RECORD, '--file', join(dir, 'lat.md/decisions.md'), '--write');
      expect(code).toBe(0);
      expect(r.files.map((f) => [f.path, f.created])).toEqual([['lat.md/decisions.md', false]]);
      expect(read(dir, 'lat.md/decisions.md')).toContain('## Cache tokens in memory');
      const outside = await tg(dir, ...RECORD, '--file', join(dir, '../decisions.md'));
      expect(outside.code).toBe(2);
      expect(outside.err).toContain('writes are limited to the docs folder');
    });

    it('names the plural file of a type', async () => {
      const { pluralFileStem } = await import('@typedgraph/core');
      expect(['Decision', 'Policy', 'Day', 'Process', 'Box', 'Batch'].map(pluralFileStem)).toEqual(['decisions', 'policies', 'days', 'processes', 'boxes', 'batches']);
    });
  });

  describe('Link command', () => {
    // @tg: verifies:: [[openspec:tg-write#Link command#Add an edge]]
    // @lat: [[tests/tg-write#Link command]]
    it('adds one edge line after the leading paragraph and changes nothing else', async () => {
      const dir = project();
      await json(dir, ...RECORD, '--body', 'More detail.', '--write');
      const before = read(dir, 'lat.md/decisions.md');
      const { code, r } = await json(dir, 'link', 'decisions#Cache tokens in memory', 'supersedes', 'decisions#Long-lived sessions', '--write');
      expect(code).toBe(0);
      expect(r.applied).toBe(true);
      const after = read(dir, 'lat.md/decisions.md');
      expect(after.split('\n').length - before.split('\n').length).toBe(2);
      expect(after).toContain('Tokens are cached per process.\n\n- supersedes:: [[decisions#Long-lived sessions]]\n\nMore detail.');
      expect(keepsEveryLine(before, after)).toBe(true);
      // A second edge goes after the first one.
      await json(dir, 'link', 'decisions#Cache tokens in memory', 'motivated_by', 'constraints#Session limit', '--props', '{weight: primary}', '--write');
      expect(read(dir, 'lat.md/decisions.md')).toContain('- supersedes:: [[decisions#Long-lived sessions]]\n- motivated_by:: [[constraints#Session limit]] {weight: primary}\n');
      await clean(dir);
    });

    // @tg: verifies:: [[openspec:tg-write#Link command#Edge already there]]
    it('reports an edge already there as a no-op', async () => {
      const dir = project();
      await json(dir, ...RECORD, '--write');
      const args = ['link', 'decisions#Cache tokens in memory', 'supersedes', 'decisions#Long-lived sessions', '--write'];
      await json(dir, ...args);
      const before = read(dir, 'lat.md/decisions.md');
      const x = await tg(dir, ...args);
      expect(x.code).toBe(0);
      expect(x.out).toContain('already has supersedes:: [[decisions#Long-lived sessions]]; nothing to write.');
      expect(read(dir, 'lat.md/decisions.md')).toBe(before);
    });

    // @tg: verifies:: [[openspec:tg-write#Link command#Edge already there under another spelling]]
    it('reports an edge whose target is spelled another way as a no-op, and tells code symbols apart by case', async () => {
      const dir = project({ 'src/token.ts': 'export class Token {}\nexport function token() {}\n' });
      const source = 'constraints#Session limit';
      await json(dir, 'link', source, 'contradicts', 'decisions#Long-lived sessions', '--negative', '--write');
      for (const target of ['lat.md/decisions#Decisions#Long-lived sessions', 'decisions#long-lived sessions']) {
        const { code, r } = await json(dir, 'link', source, 'contradicts', target, '--negative', '--write');
        expect([code, r.applied, r.noop?.includes('already has')], target).toEqual([0, false, true]);
      }
      await json(dir, 'link', source, 'constrains', 'src/token.ts#Token', '--write');
      expect((await json(dir, 'link', source, 'constrains', 'src/token.ts#token', '--write')).r.applied).toBe(true);
    });

    it('keeps a new edge out of an element and writes a negative edge', async () => {
      const dir = project({ 'lat.md/decisions.md': `${DECISIONS}\n<option id="day" outcome="chosen">\n\nA day.\n\n- motivated_by:: [[constraints#Session limit]]\n\n</option>\n` });
      const before = read(dir, 'lat.md/decisions.md');
      await json(dir, 'link', 'decisions#Long-lived sessions', 'contradicts', 'constraints#Session limit', '--negative', '--props', '{ticket: PLAT-1}', '--write');
      const after = read(dir, 'lat.md/decisions.md');
      expect(after).toContain('Sessions used to last a day.\n\n- -contradicts:: [[constraints#Session limit]] {ticket: "PLAT-1"}\n\n<option');
      expect(keepsEveryLine(before, after)).toBe(true);
    });
  });

  describe('Hardened inputs', () => {
    // @tg: verifies:: [[openspec:tg-write#Hardened inputs#Edge smuggled into the summary]]
    // @lat: [[tests/tg-write#Hardened inputs]]
    it('refuses a summary with an edge line', async () => {
      const dir = project();
      const x = await tg(dir, 'record', 'Decision', '--title', 'T', '--summary', 'Cached.\n- decided_by:: [[people#Dana]]', '--write');
      expect(x.code).toBe(2);
      expect(x.err).toContain('the summary must be one paragraph without edge lines');
      expect(read(dir, 'lat.md/decisions.md')).toBe(DECISIONS);
    });

    // @tg: verifies:: [[openspec:tg-write#Hardened inputs#Nested props]]
    it('refuses props that are not flat', async () => {
      const dir = project();
      const x = await tg(dir, 'link', 'decisions#Long-lived sessions', 'supersedes', 'decisions#Long-lived sessions', '--props', '{a: {b: 1}}', '--write');
      expect(x.code).toBe(2);
      expect(x.err).toContain('props must be flat');
      expect(read(dir, 'lat.md/decisions.md')).toBe(DECISIONS);
    });

    it('refuses titles with link brackets, a leading # or a line break', async () => {
      const dir = project();
      for (const title of ['A [[link]]', '# Heading', 'two\nlines', 'x'.repeat(121)]) {
        const x = await tg(dir, 'record', 'Decision', '--title', title, '--summary', 'S.');
        expect(x.code).toBe(2);
      }
    });
  });

  describe('Validated before writing', () => {
    // @tg: verifies:: [[openspec:tg-write#Validated before writing#Edge not allowed]]
    // @lat: [[tests/tg-write#Validated before writing]]
    it('reports an edge the ontology does not allow and writes nothing', async () => {
      const dir = project({ 'lat.md/concepts.md': '---\ntype: Concept\n---\n# Concepts\n\nTerms.\n\n## Ledger\n\nThe record of charges.\n', 'lat.md/lat.md': '# Docs\n\nThe docs.\n\n- [[decisions]] — decisions\n- [[constraints]] — constraints\n- [[agents]] — agents\n- [[people]] — people\n- [[concepts]] — concepts\n' });
      const before = read(dir, 'lat.md/concepts.md');
      const { code, r } = await json(dir, 'link', 'concepts#Ledger', 'supersedes', 'decisions#Long-lived sessions', '--write');
      expect(code).toBe(1);
      expect(r.applied).toBe(false);
      expect(r.findings.map((f) => f.kind)).toEqual(['wrong-source']);
      expect(read(dir, 'lat.md/concepts.md')).toBe(before);
    });

    // @tg: verifies:: [[openspec:tg-write#Validated before writing#Unresolved target]]
    it('reports a broken link and writes nothing', async () => {
      const dir = project();
      const { code, r } = await json(dir, ...RECORD, '--edge', 'motivated_by:: [[constraints#No such constraint]]', '--write');
      expect(code).toBe(1);
      expect(r.findings.some((f) => f.message.includes('No such constraint'))).toBe(true);
      expect(read(dir, 'lat.md/decisions.md')).toBe(DECISIONS);
    });

    // @tg: verifies:: [[openspec:tg-write#Validated before writing#Summary too long]]
    it('reports a leading paragraph over 250 characters', async () => {
      const dir = project();
      const { code, r } = await json(dir, 'record', 'Decision', '--title', 'Long', '--summary', `${'word '.repeat(60)}end.`, '--write');
      expect(code).toBe(1);
      expect(r.findings.some((f) => f.message.includes('leading paragraph'))).toBe(true);
      expect(read(dir, 'lat.md/decisions.md')).toBe(DECISIONS);
    });

    it('reports an undeclared type and a title already in the file', async () => {
      const dir = project();
      expect((await json(dir, 'record', 'Widget', '--title', 'W', '--summary', 'S.', '--file', 'lat.md/widgets.md')).r.findings.map((f) => f.kind)).toContain('unknown-type');
      expect((await json(dir, 'record', 'Decision', '--title', 'Long-lived sessions', '--summary', 'Again.')).r.findings.map((f) => f.kind)).toEqual(['duplicate-title']);
    });
  });

  describe('Added edges from the parse', () => {
    // @tg: verifies:: [[openspec:tg-write#Added edges from the parse#Edge inside the body]]
    // @lat: [[tests/tg-write#Added edges from the parse]]
    it('refuses a decided_by edge hidden in the body through MCP', async () => {
      const dir = project();
      const c = await mcpClient(dir);
      const res = await c.callTool({ name: 'tg_record', arguments: { type: 'Decision', title: 'Cache', summary: 'Cached.', body: 'Why.\n\n- decided_by:: [[people#Dana]]', apply: true } });
      expect(res.isError).toBe(true);
      expect(JSON.stringify(res.content)).toContain('only people decide');
      expect(read(dir, 'lat.md/decisions.md')).toBe(DECISIONS);
      await c.close();
    });

    // @tg: verifies:: [[openspec:tg-write#Added edges from the parse#Body edge checked against the ontology]]
    it('checks an edge in the body against the ontology', async () => {
      const dir = project();
      const { code, r } = await json(dir, ...RECORD, '--body', 'Why.\n\n- supersedes:: [[constraints#Session limit]]', '--write');
      expect(code).toBe(1);
      expect(r.findings.map((f) => f.kind)).toEqual(['wrong-target']);
      expect(r.added.map((e) => e.type)).toEqual(['supersedes']);
      expect(read(dir, 'lat.md/decisions.md')).toBe(DECISIONS);
    });
  });

  describe('Dry run and base hash', () => {
    // @tg: verifies:: [[openspec:tg-write#Dry run and base hash#Dry run]]
    // @lat: [[tests/tg-write#Dry run and base hash]]
    it('prints the diff and base and writes nothing', async () => {
      const dir = project();
      const x = await tg(dir, ...RECORD);
      expect(x.code).toBe(0);
      expect(x.out).toContain('+## Cache tokens in memory');
      expect(x.out).toMatch(/base lat\.md\/decisions\.md [0-9a-f]{64}/);
      expect(x.out).toContain('Dry run: nothing written.');
      expect(read(dir, 'lat.md/decisions.md')).toBe(DECISIONS);
    });

    // @tg: verifies:: [[openspec:tg-write#Dry run and base hash#File changed since dry run]]
    it('refuses --base after the file changed', async () => {
      const dir = project();
      const { r } = await json(dir, ...RECORD);
      const base = r.files[0]!.base;
      write(dir, { 'lat.md/decisions.md': `${DECISIONS}\n## Edited meanwhile\n\nBy a person.\n` });
      const edited = read(dir, 'lat.md/decisions.md');
      const again = await json(dir, ...RECORD, '--write', '--base', base);
      expect(again.code).toBe(1);
      expect(again.r.findings[0]!.message).toContain('changed since dry run');
      expect(read(dir, 'lat.md/decisions.md')).toBe(edited);
      // The base of the current text applies.
      expect((await json(dir, ...RECORD, '--write', '--base', (await json(dir, ...RECORD)).r.files[0]!.base)).r.applied).toBe(true);
    });
  });

  describe('Atomic writes', () => {
    // @tg: verifies:: [[openspec:tg-write#Atomic writes#Concurrent MCP writes]]
    // @lat: [[tests/tg-write#Atomic writes]]
    it('applies one of two concurrent writes with the same base', async () => {
      const dir = project();
      const c = await mcpClient(dir);
      const dry = await c.callTool({ name: 'tg_record', arguments: { type: 'Decision', title: 'A', summary: 'First.' } });
      const base = writeSchema.parse(dry.structuredContent).files[0]!.base;
      const [x, y] = await Promise.all([
        c.callTool({ name: 'tg_record', arguments: { type: 'Decision', title: 'A', summary: 'First.', apply: true, base } }),
        c.callTool({ name: 'tg_record', arguments: { type: 'Decision', title: 'B', summary: 'Second.', apply: true, base } }),
      ]);
      const rs = [x, y].map((t) => writeSchema.parse(t.structuredContent));
      expect(rs.map((r) => r.applied).sort()).toEqual([false, true]);
      expect(rs.find((r) => !r.applied)!.findings[0]!.message).toContain('changed since dry run');
      expect(readFileSync(join(dir, 'lat.md/decisions.md'), 'utf8').match(/^## [AB]$/gm)).toHaveLength(1);
      await c.close();
    });
  });

  describe('Write scope', () => {
    // @tg: verifies:: [[openspec:tg-write#Write scope#File outside the docs folder]]
    // @lat: [[tests/tg-write#Write scope]]
    it('refuses a file outside the docs folder', async () => {
      const dir = project();
      const x = await tg(dir, ...RECORD, '--file', 'src/notes.md', '--write');
      expect(x.code).toBe(2);
      expect(x.err).toContain('writes are limited to the docs folder');
    });

    // @tg: verifies:: [[openspec:tg-write#Write scope#Symlink out of the docs folder]]
    it('refuses a symlink that resolves outside the docs folder', async () => {
      const dir = project();
      rmSync(join(dir, 'lat.md/decisions.md'));
      write(dir, { 'src/decisions.md': DECISIONS });
      symlinkSync('../src/decisions.md', join(dir, 'lat.md/decisions.md'));
      const x = await tg(dir, ...RECORD, '--write');
      expect(x.code).toBe(2);
      expect(x.err).toContain('outside the docs folder');
      expect(read(dir, 'src/decisions.md')).toBe(DECISIONS);
    });

    // @tg: verifies:: [[openspec:tg-write#Write scope#Existing text untouched]]
    it('keeps every earlier line in order for random successful writes, and never writes an unvalidated edge', async () => {
      const dir = project();
      // A fixed-seed generator: the same inputs every run.
      let seed = 42;
      const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
      const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;
      const pieces = ['Cache', 'tokens', '[[x]]', '#', '\n', '- decided_by:: [[people#Dana]]', '- supersedes:: [[decisions#Long-lived sessions]]', '{a: 1}', '`code`', '<option outcome="chosen">', '</option>', '## Sub', 'é', '  ', '- motivated_by:: [[constraints#Session limit]]'];
      const text = (n: number) => Array.from({ length: 1 + Math.floor(rnd() * n) }, () => pick(pieces)).join(pick([' ', '\n', '']));
      let applied = 0;
      for (let i = 0; i < 25; i++) {
        const before = read(dir, 'lat.md/decisions.md');
        const args = ['record', 'Decision', '--title', `${text(3)} ${i}`, '--summary', text(4), '--body', text(6), '--no-decided-by', '--write', '--json'];
        const x = await tg(dir, ...args);
        const after = read(dir, 'lat.md/decisions.md');
        expect(keepsEveryLine(before, after)).toBe(true);
        if (x.code !== 0) {
          expect(after).toBe(before);
          continue;
        }
        applied++;
        const r = writeSchema.parse(JSON.parse(x.out));
        expect(r.added.some((e) => e.type === 'decided_by')).toBe(false);
      }
      expect(applied).toBeGreaterThan(0);
      await clean(dir);
    }, 60_000);
  });

  describe('Docs index entry', () => {
    // @tg: verifies:: [[openspec:tg-write#Docs index entry#New file listed]]
    // @lat: [[tests/tg-write#Docs index entry]]
    it('lists a new file in the docs index and nothing else changes there', async () => {
      const dir = project();
      const index = read(dir, 'lat.md/lat.md');
      const { r } = await json(dir, 'record', 'Concept', '--title', 'Ledger', '--summary', 'The record of every charge.', '--write');
      expect(r.files.map((f) => [f.path, f.created])).toEqual([['lat.md/concepts.md', true], ['lat.md/lat.md', false]]);
      expect(read(dir, 'lat.md/lat.md')).toBe(`${index}- [[concepts]] — Concept sections\n`);
      await clean(dir);
      expect((await tg(dir, 'check', 'index')).code).toBe(0);
    });
  });

  describe('Proposed by agents', () => {
    // @tg: verifies:: [[openspec:tg-write#Proposed by agents#Agent provenance]]
    // @lat: [[tests/tg-write#Proposed by agents]]
    it('adds proposed_by to sections an agent records through MCP', async () => {
      const dir = project();
      const c = await mcpClient(dir, '[[agents#Claude]]');
      const res = await c.callTool({ name: 'tg_record', arguments: { type: 'Decision', title: 'Cache tokens in memory', summary: 'Tokens are cached per process.', apply: true } });
      expect(writeSchema.parse(res.structuredContent).applied).toBe(true);
      expect(read(dir, 'lat.md/decisions.md')).toContain('Tokens are cached per process.\n\n- proposed_by:: [[agents#Claude]]\n');
      await c.close();
      await clean(dir);
    });

    // @tg: verifies:: [[openspec:tg-write#Proposed by agents#Proposer must be an agent note]]
    it('refuses to start tg mcp for a proposer that is not a TeamAgent', async () => {
      const dir = project();
      const x = await tg(dir, 'mcp', '--proposed-by', '[[people#Dana]]');
      expect(x.code).toBe(2);
      expect(x.err).toContain('must be a TeamAgent');
    });

    // @tg: verifies:: [[openspec:tg-write#Proposed by agents#Agent cannot decide]]
    it('refuses tg_link with decided_by', async () => {
      const dir = project();
      const c = await mcpClient(dir);
      const res = await c.callTool({ name: 'tg_link', arguments: { section: 'decisions#Long-lived sessions', edgeType: 'decided_by', target: 'people#Dana', apply: true } });
      expect(res.isError).toBe(true);
      expect(JSON.stringify(res.content)).toContain('only people decide');
      expect(read(dir, 'lat.md/decisions.md')).toBe(DECISIONS);
      await c.close();
    });

    it('lets a person write decided_by on the command line', async () => {
      const dir = project();
      expect((await json(dir, 'link', 'decisions#Long-lived sessions', 'decided_by', 'people#Dana', '--props', '{role: driver}', '--write')).r.applied).toBe(true);
    });

    it('has tg init name the one TeamAgent in the MCP entry', () => {
      const dir = project();
      expect(teamAgent(dir, 'lat.md', 'Types/')).toBe('agents#Claude');
      expect(withMcp({}, false, 'agents#Claude')).toEqual({ mcpServers: { tg: { command: 'tg', args: ['mcp', '--proposed-by', '[[agents#Claude]]'] } } });
      write(dir, { 'lat.md/agents.md': '---\ntype: TeamAgent\n---\n# Agents\n\nThe agents.\n\n## Claude\n\nOne.\n\n## Codex\n\nTwo.\n' });
      expect(teamAgent(dir, 'lat.md', 'Types/')).toBeNull();
    });
  });

  describe('Write MCP tools', () => {
    // @tg: verifies:: [[openspec:tg-write#Write MCP tools#Dry run through MCP]]
    // @lat: [[tests/tg-write#Write MCP tools]]
    it('returns the diff and base without writing', async () => {
      const dir = project();
      const c = await mcpClient(dir);
      const res = await c.callTool({ name: 'tg_record', arguments: { type: 'Decision', title: 'Cache', summary: 'Cached.' } });
      const r = writeSchema.parse(res.structuredContent);
      expect(r.applied).toBe(false);
      expect(r.files[0]!.diff).toContain('+## Cache');
      expect(read(dir, 'lat.md/decisions.md')).toBe(DECISIONS);
      await c.close();
    });

    // @tg: verifies:: [[openspec:tg-write#Write MCP tools#Apply through MCP]]
    it('writes with apply and the base, and lists the changed file', async () => {
      const dir = project();
      const c = await mcpClient(dir);
      const args = { type: 'Decision', title: 'Cache', summary: 'Cached.' };
      const base = writeSchema.parse((await c.callTool({ name: 'tg_record', arguments: args })).structuredContent).files[0]!.base;
      const r = writeSchema.parse((await c.callTool({ name: 'tg_record', arguments: { ...args, apply: true, base } })).structuredContent);
      expect(r.applied).toBe(true);
      expect(r.files.map((f) => f.path)).toEqual(['lat.md/decisions.md']);
      expect(read(dir, 'lat.md/decisions.md')).toContain('## Cache');
      await c.close();
    });

    // @tg: verifies:: [[openspec:tg-agent-integration#MCP server#Write tools marked]]
    it('marks the write tools not read-only and every other tool read-only', async () => {
      const c = await mcpClient(project());
      const tools = (await c.listTools()).tools;
      for (const t of tools) {
        const writes = t.name === 'tg_record' || t.name === 'tg_link';
        expect(t.annotations?.readOnlyHint, t.name).toBe(!writes);
        expect(t.annotations?.destructiveHint ?? false, t.name).toBe(false);
      }
      expect(tools.find((t) => t.name === 'tg_link')!.annotations?.idempotentHint).toBe(true);
      expect(tools.find((t) => t.name === 'tg_record')!.outputSchema).toBeDefined();
      await c.close();
    });
  });
});
