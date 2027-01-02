import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { createTgMcpServer } from '../src/commands/mcp-server.mjs';
import { impactSchema, type Impact } from '../src/impact.mjs';

// Written from parts so this file's own fixtures are not read as annotations.
const TG = '@' + 'tg:';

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

async function impactJson(cwd: string, ...args: string[]): Promise<Impact> {
  const r = await tg(cwd, 'impact', '--json', ...args);
  expect(r.err).toBe('');
  expect(r.code).toBe(0);
  return impactSchema.parse(JSON.parse(r.out));
}

const git = (dir: string, ...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });

function write(dir: string, files: Record<string, string>): void {
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), text);
  }
}

const TOKEN_TS = `import { clock } from './clock';

export class Session {
  // ${TG} implements:: [[openspec:auth#Token expiry]]
  refresh(): number {
    return 1;
  }
}

// ${TG} implements:: [[openspec:auth#Token expiry]]
export function legacyRefresh(): number {
  return 2;
}
`;

const FILES: Record<string, string> = {
  'lat.md/auth.md': `# Auth

How sign-in works.

## Tokens

Tokens expire after 15 minutes.

- explains:: [[openspec:auth#Token expiry]]
`,
  'lat.md/constraints.md': `---
type: Constraint
---
# Constraints

Rules the code must keep.

## Session limit

A session lasts at most one hour.

- constrains:: [[openspec:auth#Token expiry]] {strength: must}
`,
  'openspec/specs/auth/spec.md': `# auth Specification

## Purpose
Sign-in.

## Requirements

### Requirement: Token expiry
The system SHALL expire tokens.

#### Scenario: Expired token
- **WHEN** a token is expired
- **THEN** it is rejected

### Requirement: Logout
The system SHALL end sessions.

#### Scenario: Logout ends the session
- **WHEN** a user logs out
- **THEN** the session ends
`,
  'src/auth/token.ts': TOKEN_TS,
  'src/docs.ts': `// ${TG} implements:: [[auth#Tokens]]
export function tokenTtl(): number {
  return 15;
}

// ${TG} implements:: [[auth#Tokens]]
export function tokenAge(): number {
  return 0;
}
`,
  'src/billing.ts': `export function bill(): number {
  return 1;
}
`,
  'lib/auth.rb': `# ${TG} implements:: [[openspec:auth#Logout]]
class Auth
  # ${TG} implements:: [[openspec:auth#Token expiry]]
  def logout
  end
end
`,
  'test/token.test.ts': `import { it } from 'vitest';

// ${TG} verifies:: [[openspec:auth#Token expiry#Expired token]]
it('rejects expired tokens', () => {});
`,
  'test/session.test.ts': `import { it } from 'vitest';

// ${TG} verifies:: [[openspec:auth#Token expiry]]
it('refreshes a session', () => {});
`,
};

/** A git repository on `main` holding the fixture project, committed. */
function repo(extra: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-impact-'));
  dirs.push(dir);
  write(dir, { ...FILES, ...extra });
  commitAll(dir);
  return dir;
}

function commitAll(dir: string): void {
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Test');
  git(dir, 'config', 'commit.gpgsign', 'false');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
}

const edit = (dir: string, path: string, from: string, to: string) => writeFileSync(join(dir, path), readFileSync(join(dir, path), 'utf8').replace(from, to));
const unit = (r: Impact, id: string) => r.units.find((u) => u.id === id);

describe('tg impact', () => {
  describe('Impact command', () => {
    // @tg: verifies:: [[openspec:tg-impact#Impact command#Unknown ref]]
    // @lat: [[tests/tg-impact#Impact command]]
    it('rejects a ref git cannot resolve', async () => {
      const r = await tg(repo(), 'impact', '--since', 'no-such-ref');
      expect(r.code).toBe(2);
      expect(r.err).toContain('cannot resolve the ref "no-such-ref"');
    });

    // @tg: verifies:: [[openspec:tg-impact#Impact command#Unknown symbol]]
    it('rejects a symbol the file does not declare', async () => {
      const r = await tg(repo(), 'impact', 'src/auth/token.ts#nope');
      expect(r.code).toBe(2);
      expect(r.err).toContain('symbol "nope" not found');
    });

    it('passes a ref with shell syntax to git as one argument', async () => {
      const dir = repo();
      const r = await tg(dir, 'impact', '--since', 'main; touch pwned');
      expect(r.code).toBe(2);
      expect(existsSync(join(dir, 'pwned'))).toBe(false);
    });
  });

  describe('Folder target', () => {
    // @tg: verifies:: [[openspec:tg-impact#Impact command#Folder]]
    // @lat: [[tests/tg-impact#Folder target]]
    it('covers the annotated files, sections and requirements below it', async () => {
      const dir = repo({ 'util/plain.ts': 'export const a = 1;\n' });
      const src = await impactJson(dir, 'src');
      expect(src.units).toEqual([...(await impactJson(dir, 'src/auth/token.ts')).units, ...(await impactJson(dir, 'src/docs.ts')).units]);
      expect(src.tests).toEqual(['test/session.test.ts', 'test/token.test.ts']);
      expect((await impactJson(dir, 'openspec')).changedIntent.map((c) => c.id)).toEqual(['openspec:auth#Logout', 'openspec:auth#Token expiry']);
      const all = await impactJson(dir, '.');
      expect(all.units.map((u) => u.file)).toContain('lib/auth.rb');
      expect(all.changedIntent.map((c) => c.id)).toContain('lat.md/auth#Auth#Tokens');
      const none = await tg(dir, 'impact', 'util');
      expect([none.code, none.out]).toEqual([0, 'No typed intent in the targets.\n']);
    });
  });

  describe('Target paths', () => {
    // @tg: verifies:: [[openspec:tg-impact#Target paths#Same file, other spelling]]
    // @tg: verifies:: [[openspec:tg-impact#Target paths#Path from a subfolder]]
    // @lat: [[tests/tg-impact#Target paths]]
    it('gives the same impact however the path is written', async () => {
      const dir = repo();
      const plain = await impactJson(dir, 'src/auth/token.ts');
      expect(plain.units[0]!.intents).toHaveLength(1);
      for (const t of ['./src/auth/token.ts', 'src/../src/auth/token.ts', join(dir, 'src/auth/token.ts')]) expect(await impactJson(dir, t)).toEqual(plain);
      for (const t of ['token.ts', './token.ts', '../auth/token.ts', 'src/auth/token.ts']) expect(await impactJson(join(dir, 'src/auth'), t)).toEqual(plain);
      expect((await impactJson(dir, './src/auth/token.ts#Session#refresh')).units.map((u) => u.id)).toEqual(['src/auth/token.ts#Session#refresh']);
      const outside = await tg(join(dir, 'src'), 'impact', '../..');
      expect(outside.code).toBe(2);
      expect(outside.err).toContain('"../.." not found');
    });
  });

  describe('Code to intent', () => {
    // @tg: verifies:: [[openspec:tg-impact#Code to intent#Named symbol]]
    // @lat: [[tests/tg-impact#Code to intent]]
    it('lists the requirement, its scenario with the test, and the docs', async () => {
      const r = await impactJson(repo(), 'src/auth/token.ts#Session#refresh');
      const u = unit(r, 'src/auth/token.ts#Session#refresh')!;
      const req = u.intents.find((i) => i.id === 'openspec:auth#Token expiry')!;
      expect(req.edge).toBe('implements');
      expect(req.scenarios.map((s) => [s.title, s.tests.map((t) => t.file)])).toEqual([['Expired token', ['test/token.test.ts']]]);
      expect(req.docs.map((d) => d.id)).toContain('lat.md/auth#Auth#Tokens');
    });

    // @tg: verifies:: [[openspec:tg-impact#Code to intent#Binding constraint]]
    it('lists the constraint with its strength', async () => {
      const r = await impactJson(repo(), 'src/auth/token.ts#Session#refresh');
      const c = unit(r, 'src/auth/token.ts#Session#refresh')!.constraints;
      expect(c).toEqual([expect.objectContaining({ id: 'lat.md/constraints#Constraints#Session limit', via: 'openspec:auth#Token expiry', props: { strength: 'must' } })]);
    });
    it('resolves a lat.md section target to its graph id, case as written', async () => {
      const r = await impactJson(repo(), 'src/docs.ts#tokenTtl');
      expect(unit(r, 'src/docs.ts#tokenTtl')!.intents.map((i) => i.id)).toEqual(['lat.md/auth#Auth#Tokens']);
    });
  });

  describe('Intent to code', () => {
    // @tg: verifies:: [[openspec:tg-impact#Intent to code#Changed docs section]]
    // @lat: [[tests/tg-impact#Intent to code]]
    it('lists the code that implements a changed section', async () => {
      const dir = repo();
      edit(dir, 'lat.md/auth.md', 'after 15 minutes', 'after 10 minutes');
      const r = await impactJson(dir, '--since', 'main');
      const c = r.changedIntent.find((x) => x.id === 'lat.md/auth#Auth#Tokens')!;
      expect(c.kind).toBe('section');
      expect(c.implementedBy.map((x) => x.symbol)).toEqual(['tokenTtl', 'tokenAge']);
    });
  });

  describe('Removed section', () => {
    // @tg: verifies:: [[openspec:tg-impact#Intent to code#Removed docs section]]
    // @lat: [[tests/tg-impact#Intent to code#Removed section]]
    it('lists removed intent that code still points at', async () => {
      const removed = async (dir: string, ...args: string[]) => (await impactJson(dir, ...args)).changedIntent.filter((c) => c.removed).map((c) => [c.id, c.implementedBy.map((x) => x.symbol)]);
      const tokens = [['lat.md/auth#Auth#Tokens', ['tokenTtl', 'tokenAge']]];
      const file = repo();
      rmSync(join(file, 'lat.md/auth.md'));
      expect(await removed(file, '--since', 'main')).toEqual(tokens);
      expect((await tg(file, 'impact', '--since', 'main')).out).toContain('lat.md/auth#Auth#Tokens  removed section');
      expect(await removed(file, '--staged')).toEqual([]);
      git(file, 'add', '-A');
      expect(await removed(file, '--staged')).toEqual(tokens);
      edit(file, 'src/docs.ts', `// ${TG} implements:: [[auth#Tokens]]\n`, '');
      edit(file, 'src/docs.ts', `// ${TG} implements:: [[auth#Tokens]]\n`, '');
      expect(await removed(file, '--since', 'main')).toEqual([]);

      const section = repo();
      writeFileSync(join(section, 'lat.md/auth.md'), '# Auth\n\nHow sign-in works.\n');
      edit(section, 'openspec/specs/auth/spec.md', 'Requirement: Token expiry', 'Requirement: Token lifetime');
      expect(await removed(section, '--since', 'main')).toEqual([...tokens, ['openspec:auth#Token expiry', ['Session#refresh', 'legacyRefresh']]]);
    });
  });

  describe('Named section or requirement', () => {
    // @tg: verifies:: [[openspec:tg-impact#Intent to code#Named section or requirement]]
    // @lat: [[tests/tg-impact#Intent to code#Named section or requirement]]
    it('lists the code that points at it, and refuses an unknown one', async () => {
      const dir = repo();
      for (const t of ['lat.md/auth.md#Tokens', './lat.md/auth.md#Tokens', 'lat.md/auth#Auth#Tokens', 'auth#Tokens']) {
        const r = await impactJson(dir, t);
        expect(r.units).toEqual([]);
        expect(r.changedIntent.map((c) => [c.id, c.implementedBy.map((x) => x.symbol)])).toEqual([['lat.md/auth#Auth#Tokens', ['tokenTtl', 'tokenAge']]]);
      }
      const req = await impactJson(dir, 'openspec:auth#Token expiry');
      expect(req.changedIntent.map((c) => [c.id, c.kind])).toEqual([['openspec:auth#Token expiry', 'requirement']]);
      expect(req.tests).toEqual(['test/session.test.ts', 'test/token.test.ts']);
      expect((await impactJson(dir, 'openspec:auth#Token expiry#Expired token')).tests).toEqual(['test/token.test.ts']);
      for (const [t, message] of [['lat.md/auth.md#Nope', 'section "Nope" not found in "lat.md/auth.md"'], ['auth#Nope', '"auth#Nope" not found'], ['openspec:auth#Nope', '"openspec:auth#Nope" not found']] as const) {
        const r = await tg(dir, 'impact', t);
        expect(r.code).toBe(2);
        expect(r.err).toContain(message);
      }
    });
  });

  describe('Changed symbols from a diff', () => {
    // @tg: verifies:: [[openspec:tg-impact#Changed symbols from a diff#Hunk inside a method]]
    // @lat: [[tests/tg-impact#Changed symbols from a diff]]
    it('reports the method, not the file', async () => {
      const dir = repo();
      edit(dir, 'src/auth/token.ts', 'return 1;', 'return 3;');
      const r = await impactJson(dir, '--since', 'main');
      expect(r.units.filter((u) => u.file === 'src/auth/token.ts').map((u) => u.id)).toEqual(['src/auth/token.ts#Session#refresh']);
    });

    // @tg: verifies:: [[openspec:tg-impact#Changed symbols from a diff#Hunk at file level]]
    it('reports the file for an import change', async () => {
      const dir = repo();
      edit(dir, 'src/auth/token.ts', "from './clock'", "from './time'");
      const r = await impactJson(dir, '--since', 'main');
      expect(r.units.filter((u) => u.file === 'src/auth/token.ts').map((u) => [u.id, u.symbol, u.wholeFile])).toEqual([['src/auth/token.ts', null, false]]);
    });

    // @tg: verifies:: [[openspec:tg-impact#Changed symbols from a diff#Removed declaration]]
    it('reports a deleted function with the annotations it carried', async () => {
      const dir = repo();
      writeFileSync(join(dir, 'src/auth/token.ts'), TOKEN_TS.slice(0, TOKEN_TS.indexOf(`// ${TG} implements:: [[openspec:auth#Token expiry]]\nexport function`)));
      const r = await impactJson(dir, '--since', 'main');
      const u = r.units.find((x) => x.symbol === 'legacyRefresh')!;
      expect(u.status).toBe('removed');
      expect(u.intents.map((i) => i.id)).toEqual(['openspec:auth#Token expiry']);
    });

    // @tg: verifies:: [[openspec:tg-impact#Changed symbols from a diff#Branch diff]]
    it('diffs from the merge base, not from the tip of main', async () => {
      const dir = repo();
      git(dir, 'checkout', '-q', '-b', 'feature');
      git(dir, 'checkout', '-q', 'main');
      edit(dir, 'src/billing.ts', 'return 1;', 'return 2;');
      git(dir, 'commit', '-q', '-am', 'billing on main');
      git(dir, 'checkout', '-q', 'feature');
      edit(dir, 'src/auth/token.ts', 'return 1;', 'return 3;');
      const r = await impactJson(dir, '--since', 'main');
      const files = [...new Set(r.units.map((u) => u.file))];
      expect(files).toContain('src/auth/token.ts');
      expect(files).not.toContain('src/billing.ts');
    });
  });

  describe('Staged changes', () => {
    // @tg: verifies:: [[openspec:tg-impact#Changed symbols from a diff#Unstaged edits beside staged ones]]
    // @lat: [[tests/tg-impact#Staged changes]]
    it('reads the index, not the working tree', async () => {
      const dir = repo();
      edit(dir, 'src/auth/token.ts', 'return 1;', 'return 3;');
      git(dir, 'add', '-A');
      const clean = await impactJson(dir, '--staged');
      expect(clean.units.map((u) => [u.id, u.intents.map((i) => i.id)])).toEqual([['src/auth/token.ts#Session#refresh', ['openspec:auth#Token expiry']]]);
      edit(dir, 'src/auth/token.ts', `  // ${TG} implements:: [[openspec:auth#Token expiry]]\n`, '');
      edit(dir, 'src/auth/token.ts', 'import', '// a\n// b\n// c\n// d\n// e\n// f\nimport');
      edit(dir, 'lat.md/constraints.md', '- constrains::', '- refines::');
      write(dir, { 'test/new.test.ts': `// ${TG} verifies:: [[openspec:auth#Token expiry]]\nexport const t = 1;\n` });
      expect(await impactJson(dir, '--staged')).toEqual(clean);
    });
  });

  describe('Project in a subfolder', () => {
    // @tg: verifies:: [[openspec:tg-impact#Changed symbols from a diff#Project in a subfolder]]
    // @lat: [[tests/tg-impact#Project in a subfolder]]
    it('reads git paths relative to the project and leaves sibling folders out', async () => {
      const top = mkdtempSync(join(tmpdir(), 'tg-impact-mono-'));
      dirs.push(top);
      const dir = join(top, 'pkg');
      write(dir, FILES);
      write(top, { 'other/a.ts': 'export const a = 1;\n' });
      commitAll(top);
      edit(dir, 'src/auth/token.ts', 'return 1;', 'return 3;');
      edit(top, 'other/a.ts', '1', '2');
      const ids = ['src/auth/token.ts#Session#refresh'];
      const since = await impactJson(dir, '--since', 'main');
      expect(since.units.map((u) => [u.id, u.status])).toEqual(ids.map((id) => [id, 'changed']));
      expect(since.lost).toEqual([]);
      const review = JSON.parse((await tg(dir, 'review', '--since', 'main', '--json')).out) as { lost: unknown[]; touched: { id: string }[] };
      expect(review.lost).toEqual([]);
      expect(review.touched.map((t) => t.id)).toEqual(['openspec:auth#Token expiry']);
      git(top, 'add', '-A');
      const staged = await impactJson(dir, '--staged');
      expect(staged.units.map((u) => u.id)).toEqual(ids);
      expect(staged.lost).toEqual([]);
    });
  });

  describe('Files without reliable symbols', () => {
    // @tg: verifies:: [[openspec:tg-impact#Files without reliable symbols#Unsupported language]]
    // @lat: [[tests/tg-impact#Files without reliable symbols]]
    it('counts a Ruby file whole', async () => {
      const dir = repo();
      edit(dir, 'lib/auth.rb', '  def logout\n', '  def logout\n    true\n');
      const r = await impactJson(dir, '--since', 'main');
      const u = unit(r, 'lib/auth.rb')!;
      expect(u.wholeFile).toBe(true);
      expect(u.intents.map((i) => i.id)).toEqual(['openspec:auth#Logout', 'openspec:auth#Token expiry']);
    });

    // @tg: verifies:: [[openspec:tg-impact#Files without reliable symbols#Unbalanced file]]
    it('counts an unbalanced TypeScript file whole', async () => {
      const broken = `// ${TG} implements:: [[openspec:auth#Logout]]\nexport function logout() {\n  const s = \`open;\n  return s;\n}\n`;
      const dir = repo({ 'src/broken.ts': broken });
      edit(dir, 'src/broken.ts', 'return s;', 'return s + 1;');
      const r = await impactJson(dir, '--since', 'main');
      const u = r.units.filter((x) => x.file === 'src/broken.ts');
      expect(u.map((x) => [x.id, x.wholeFile])).toEqual([['src/broken.ts', true]]);
      expect(u[0]!.intents.map((i) => i.id)).toEqual(['openspec:auth#Logout']);
    });
  });

  describe('Impact without git', () => {
    // @tg: verifies:: [[openspec:tg-impact#Impact without git#Not a repository]]
    // @lat: [[tests/tg-impact#Impact without git]]
    it('needs git for --since but not for targets', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'tg-impact-nogit-'));
      dirs.push(dir);
      write(dir, { 'lat.md/a.md': '# A\n\nDocs.\n', 'src/a.ts': 'export const a = 1;\n' });
      const since = await tg(dir, 'impact', '--since', 'main');
      expect(since.code).toBe(2);
      expect(since.err).toContain('--since needs git');
      expect((await tg(dir, 'impact', 'src/a.ts')).code).toBe(0);
    });
  });

  describe('Lost coverage', () => {
    // @tg: verifies:: [[openspec:tg-impact#Lost coverage#Last test removed]]
    // @lat: [[tests/tg-impact#Lost coverage]]
    it('marks a scenario whose only test was removed as unverified', async () => {
      const dir = repo();
      rmSync(join(dir, 'test/token.test.ts'));
      const r = await impactJson(dir, '--since', 'main');
      expect(r.lost).toEqual([expect.objectContaining({ type: 'verifies', target: 'openspec:auth#Token expiry#Expired token', file: 'test/token.test.ts', nowUncovered: true })]);
    });

    // @tg: verifies:: [[openspec:tg-impact#Lost coverage#Other implementer remains]]
    it('keeps a requirement implemented while another implementer remains', async () => {
      const dir = repo();
      edit(dir, 'src/auth/token.ts', `// ${TG} implements:: [[openspec:auth#Token expiry]]\nexport function`, 'export function');
      const r = await impactJson(dir, '--since', 'main');
      expect(r.lost).toEqual([expect.objectContaining({ type: 'implements', target: 'openspec:auth#Token expiry', symbol: 'legacyRefresh', nowUncovered: false })]);
    });

    it('ignores an annotation quoted in markdown prose when the doc changes', async () => {
      const dir = repo({ 'lat.md/howto.md': `# How to\n\nWrite \`// ${TG} implements:: [[openspec:auth#Token expiry]]\` above the code.\n` });
      edit(dir, 'lat.md/howto.md', '# How to\n', '# How to\n\nA new first line.\n');
      const r = await impactJson(dir, '--since', 'main');
      expect(r.lost).toEqual([]);
    });
  });

  describe('Test selection', () => {
    // @tg: verifies:: [[openspec:tg-impact#Test selection#Tests for a diff]]
    // @lat: [[tests/tg-impact#Test selection]]
    it('prints only the test files, sorted', async () => {
      const dir = repo();
      edit(dir, 'src/auth/token.ts', 'return 1;', 'return 3;');
      const r = await tg(dir, 'impact', '--since', 'main', '--tests');
      expect(r.code).toBe(0);
      expect(r.out).toBe('test/session.test.ts\ntest/token.test.ts\n');
    });
  });

  describe('Stable JSON output', () => {
    // @tg: verifies:: [[openspec:tg-impact#Stable JSON output#Versioned output]]
    // @lat: [[tests/tg-impact#Stable JSON output]]
    it('carries version 1 and matches the schema', async () => {
      const r = await tg(repo(), 'impact', 'src/auth/token.ts', '--json');
      const json = JSON.parse(r.out) as { version: number };
      expect(json.version).toBe(1);
      expect(impactSchema.safeParse(json).success).toBe(true);
    });

    // @tg: verifies:: [[openspec:tg-impact#Stable JSON output#Same input, same bytes]]
    it('gives the same bytes twice', async () => {
      const dir = repo();
      edit(dir, 'src/auth/token.ts', 'return 1;', 'return 3;');
      const a = await tg(dir, 'impact', '--since', 'main', '--json');
      const b = await tg(dir, 'impact', '--since', 'main', '--json');
      expect(a.out).toBe(b.out);
    });
  });

  describe('Impact MCP tool', () => {
    async function client(dir: string): Promise<Client> {
      const server = createTgMcpServer(dir, { cwd: dir, out: () => undefined, err: () => undefined, env: {}, interactive: false });
      const [a, b] = InMemoryTransport.createLinkedPair();
      await server.connect(a);
      const c = new Client({ name: 'test', version: '1' });
      await c.connect(b);
      return c;
    }

    // @tg: verifies:: [[openspec:tg-impact#Impact MCP tool#Tool listed]]
    // @lat: [[tests/tg-impact#Impact MCP tool]]
    it('lists tg_impact as read-only with an output schema', async () => {
      const c = await client(repo());
      const t = (await c.listTools()).tools.find((x) => x.name === 'tg_impact')!;
      expect(t.annotations?.readOnlyHint).toBe(true);
      expect(t.annotations?.openWorldHint).toBe(false);
      expect(t.outputSchema).toBeDefined();
      await c.close();
    });

    // @tg: verifies:: [[openspec:tg-impact#Impact MCP tool#Structured result]]
    it('returns the --json output as structured content', async () => {
      const dir = repo();
      const c = await client(dir);
      const r = await c.callTool({ name: 'tg_impact', arguments: { targets: ['src/auth/token.ts#Session#refresh'] } });
      const cli = await tg(dir, 'impact', '--json', 'src/auth/token.ts#Session#refresh');
      expect(r.structuredContent).toEqual(JSON.parse(cli.out));
      await c.close();
    });
  });
});
