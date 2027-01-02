import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { symbolFingerprint } from '@typedgraph/core';
import { afterEach, describe, expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { createTgMcpServer } from '../src/commands/mcp-server.mjs';
import { computeDrift, driftSchema, untilEnd, type Drift } from '../src/drift.mjs';
import { Project } from '../src/project.mjs';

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

async function driftJson(cwd: string, ...args: string[]): Promise<{ code: number; r: Drift }> {
  const x = await tg(cwd, 'drift', '--json', '--as-of', '2026-12-08', ...args);
  expect(x.err).toBe('');
  return { code: x.code, r: driftSchema.parse(JSON.parse(x.out)) };
}

const git = (dir: string, ...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });

/** Commit everything with a fixed author and committer date, so ages are deterministic. */
function commit(dir: string, date: string, message = date): void {
  git(dir, 'add', '-A');
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', message], { cwd: dir, stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: `${date}T12:00:00Z`, GIT_COMMITTER_DATE: `${date}T12:00:00Z` } });
}

function write(dir: string, files: Record<string, string>): void {
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), text);
  }
}

function edit(dir: string, path: string, from: string, to: string): void {
  const text = readFileSync(join(dir, path), 'utf8');
  if (!text.includes(from)) throw new Error(`${path} has no ${from}`);
  writeFileSync(join(dir, path), text.replace(from, to));
}

const DECISIONS = `---
type: Decision
---
# Decisions

Choices we made, with their reasons.

## Short-lived access tokens

Access tokens expire after 15 minutes.

## Long-lived sessions

Sessions used to last a day.
`;

const TOKEN_TS = `// ${TG} implements:: [[decisions#Short-lived access tokens]]
export function refresh(): number {
  return 1;
}
`;

function project(extra: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-drift-'));
  dirs.push(dir);
  write(dir, { 'lat.md/lat.md': '# Docs\n\nThe docs.\n\n- [[decisions]]\n', 'lat.md/decisions.md': DECISIONS, 'src/token.ts': TOKEN_TS, ...extra });
  return dir;
}

/** A repository whose first commit (2026-01-01) holds the project. */
function repo(extra: Record<string, string> = {}): string {
  const dir = project(extra);
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Test');
  git(dir, 'config', 'commit.gpgsign', 'false');
  commit(dir, '2026-01-01');
  return dir;
}

const codes = (r: Drift) => r.findings.map((f) => f.code);

describe('tg drift', () => {
  describe('Drift command', () => {
    // @tg: verifies:: [[openspec:tg-drift#Drift command#Clean project]]
    // @lat: [[tests/tg-drift#Drift command]]
    it('prints a one-line summary and exits 0 when nothing drifts', async () => {
      const dir = repo();
      const r = await tg(dir, 'drift', '--as-of', '2026-12-08');
      expect(r.code).toBe(0);
      expect(r.out.trim().split('\n')).toEqual(['No drift: 1 implements edge, 0 doc links and 0 deadlines checked.']);
    });

    // @tg: verifies:: [[openspec:tg-drift#Drift command#Warnings under strict]]
    it('exits 0 on a warning and 1 with --strict', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      commit(dir, '2026-02-01');
      expect((await driftJson(dir)).code).toBe(0);
      expect((await driftJson(dir, '--strict')).code).toBe(1);
    });

    // @tg: verifies:: [[openspec:tg-drift#Drift command#Since keeps expired debt]]
    it('limits warnings to edges changed since the merge base but keeps expired debt', async () => {
      const dir = repo({ 'lat.md/gateway.md': `# Gateway\n\nThe gateway.\n\n## Stateless\n\nThe gateway keeps no state.\n\n- -contradicts:: [[decisions#Short-lived access tokens]] {ticket: "PLAT-481", until: "2026-Q4"}\n` });
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      commit(dir, '2026-02-01');
      git(dir, 'checkout', '-q', '-b', 'feature');
      write(dir, { 'NOTES.txt': 'unrelated\n' });
      commit(dir, '2026-03-01');
      const all = (await driftJson(dir, '--as-of', '2027-01-05')).r;
      expect(codes(all).sort()).toEqual(['contradiction-expired', 'stale-intent']);
      const since = (await driftJson(dir, '--as-of', '2027-01-05', '--since', 'main')).r;
      expect(codes(since)).toEqual(['contradiction-expired']);
      expect(since.base).toMatch(/^[0-9a-f]{40}$/);
    });

    // @tg: verifies:: [[openspec:tg-drift#Drift command#SARIF output]]
    it('writes SARIF with the codes in use as rules and partial fingerprints', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      commit(dir, '2026-02-01');
      const x = await tg(dir, 'drift', '--format', 'sarif', '--as-of', '2026-12-08');
      const log = JSON.parse(x.out);
      expect(log.version).toBe('2.1.0');
      expect(log.runs[0].tool.driver.rules.map((r: { id: string }) => r.id)).toEqual(['stale-intent']);
      const result = log.runs[0].results[0];
      expect(result.ruleId).toBe('stale-intent');
      expect(result.partialFingerprints['tgFinding/v1']).toMatch(/^[0-9a-f]{32}$/);
      expect(result.locations[0].physicalLocation.artifactLocation.uri).toBe('src/token.ts');
    });

    it('rejects a bad --as-of and an unknown ref with exit 2', async () => {
      const dir = repo();
      expect((await tg(dir, 'drift', '--as-of', '2026-13-01')).code).toBe(2);
      expect((await tg(dir, 'drift', '--since', 'no-such-ref')).code).toBe(2);
    });
  });

  describe('Stale intent', () => {
    // @tg: verifies:: [[openspec:tg-drift#Stale intent#Code rewritten, decision untouched]]
    // @lat: [[tests/tg-drift#Stale intent]]
    it('reports code changed after the decision it implements, with both commits', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      commit(dir, '2026-02-01');
      const { r } = await driftJson(dir);
      expect(r.findings).toHaveLength(1);
      const f = r.findings[0]!;
      expect(f).toMatchObject({ code: 'stale-intent', severity: 'warning', file: 'src/token.ts', line: 1, source: 'src/token.ts#refresh', target: 'lat.md/decisions#Decisions#Short-lived access tokens' });
      expect(f.sourceCommit).toMatch(/^[0-9a-f]{40}$/);
      expect(f.targetCommit).toMatch(/^[0-9a-f]{40}$/);
      expect(f.sourceCommit).not.toBe(f.targetCommit);
    });

    // @tg: verifies:: [[openspec:tg-drift#Stale intent#Decision updated after the code]]
    it('reports nothing when the decision changed after the code', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      commit(dir, '2026-02-01');
      edit(dir, 'lat.md/decisions.md', 'after 15 minutes.', 'after 15 minutes, as the code does.');
      commit(dir, '2026-03-01');
      expect((await driftJson(dir)).r.findings).toEqual([]);
    });

    // @tg: verifies:: [[openspec:tg-drift#Stale intent#Link written with the code]]
    it('reports nothing when the implements line was written with the code', async () => {
      const dir = repo();
      write(dir, { 'src/cache.ts': `// ${TG} implements:: [[decisions#Short-lived access tokens]]\nexport function cache(): number {\n  return 1;\n}\n` });
      commit(dir, '2026-02-01');
      expect((await driftJson(dir)).r.findings).toEqual([]);
      write(dir, { 'src/later.ts': `// ${TG} implements:: [[decisions#Short-lived access tokens]]\nexport function later(): number {\n  return 1;\n}\n` });
      expect((await driftJson(dir)).r.findings).toEqual([]);
    });

    it('does not count a blank line a later section brought into the decision', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      commit(dir, '2026-02-01');
      edit(dir, 'lat.md/decisions.md', 'Access tokens expire after 15 minutes.\n', 'Access tokens expire after 15 minutes.\n\n## Cache tokens\n\nTokens are cached.\n');
      commit(dir, '2026-03-01');
      expect((await driftJson(dir)).r.findings.map((f) => `${f.code} ${f.target}`)).toEqual(['stale-intent lat.md/decisions#Decisions#Short-lived access tokens']);
    });

    // @tg: verifies:: [[openspec:tg-drift#Stale intent#Uncommitted edit]]
    it('counts uncommitted lines as newest', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      const f = (await driftJson(dir)).r.findings[0]!;
      expect(f.code).toBe('stale-intent');
      expect(f.sourceCommit).toBe('working tree');
    });

    // @tg: verifies:: [[openspec:tg-drift#Stale intent#Whitespace-only change]]
    it('ignores a whitespace-only change', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', '  return 1;', '      return 1;');
      commit(dir, '2026-02-01');
      expect((await driftJson(dir)).r.findings).toEqual([]);
    });

    it('reads a spec requirement up to the next requirement', async () => {
      const spec = `## Purpose\n\nAuth.\n\n## Requirements\n\n### Requirement: Token expiry\nTokens SHALL expire.\n\n#### Scenario: Expired\n- **WHEN** a token is old\n- **THEN** it is rejected\n\n### Requirement: Logout\nLogout SHALL end the session.\n\n#### Scenario: Out\n- **WHEN** a user logs out\n- **THEN** the session ends\n`;
      const dir = repo({ 'openspec/specs/auth/spec.md': spec, 'src/expiry.ts': `// ${TG} implements:: [[openspec:auth#Token expiry]]\nexport function expire(): boolean {\n  return true;\n}\n` });
      edit(dir, 'src/expiry.ts', 'return true;', 'return false;');
      commit(dir, '2026-02-01');
      // A change to the next requirement does not refresh this one.
      edit(dir, 'openspec/specs/auth/spec.md', 'Logout SHALL end the session.', 'Logout SHALL end every session.');
      commit(dir, '2026-03-01');
      expect((await driftJson(dir)).r.findings.map((f) => f.target)).toEqual(['openspec:auth#Token expiry']);
      edit(dir, 'openspec/specs/auth/spec.md', 'Tokens SHALL expire.', 'Tokens SHALL expire after 15 minutes.');
      commit(dir, '2026-04-01');
      expect((await driftJson(dir)).r.findings).toEqual([]);
    });
  });

  describe('Stale docs', () => {
    // @tg: verifies:: [[openspec:tg-drift#Stale docs#Symbol changed after its description]]
    // @lat: [[tests/tg-drift#Stale docs]]
    it('reports a section that links a symbol changed after it', async () => {
      const dir = repo({ 'lat.md/auth.md': '# Auth\n\nHow sign-in works.\n\n## Tokens\n\nTokens rotate in [[src/token.ts#refresh]].\n' });
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      commit(dir, '2026-02-01');
      const f = (await driftJson(dir)).r.findings.find((x) => x.code === 'stale-doc')!;
      expect(f).toMatchObject({ source: 'lat.md/auth#Auth#Tokens', target: 'src/token.ts#refresh', file: 'lat.md/auth.md', line: 7 });
      expect(f.sourceCommit).not.toBe(f.targetCommit);
    });
  });

  describe('Declaration fingerprint', () => {
    // @tg: verifies:: [[openspec:tg-drift#Declaration fingerprint#Fingerprint ignores formatting]]
    // @lat: [[tests/tg-drift#Declaration fingerprint]]
    it('is unchanged by reindenting and changed by an edit', () => {
      const a = symbolFingerprint(['export function refresh(): number {', '  return 1;', '}']);
      expect(a).toMatch(/^fp:[0-9a-f]{12}$/);
      expect(symbolFingerprint(['export  function refresh():   number {', '\t\treturn 1;', '}'])).toBe(a);
      expect(symbolFingerprint(['export function refresh(): number {', '  return 2;', '}'])).not.toBe(a);
      // SHA-256 of "abc", to pin the hash itself.
      expect(symbolFingerprint(['abc'])).toBe('fp:ba7816bf8f01');
    });

    // @tg: verifies:: [[openspec:tg-drift#Declaration fingerprint#Finding offers the marker]]
    it('shows the annotation with the reviewed marker', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      commit(dir, '2026-02-01');
      const f = (await driftJson(dir)).r.findings[0]!;
      const fp = symbolFingerprint(['export function refresh(): number {', '  return 2;', '}']);
      expect(f.fingerprint).toBe(fp);
      expect(f.suggestion).toBe(`${TG} implements:: [[decisions#Short-lived access tokens]] {reviewed: "${fp}"}`);
      const text = await tg(dir, 'drift', '--as-of', '2026-12-08');
      expect(text.out).toContain(`{reviewed: "${fp}"}`);
    });
  });

  describe('Reviewed marker', () => {
    /** A repo with a stale pair, then the reviewed marker the finding offers pasted in and committed. */
    async function reviewed(): Promise<string> {
      const dir = repo();
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      commit(dir, '2026-02-01');
      const f = (await driftJson(dir)).r.findings[0]!;
      edit(dir, 'src/token.ts', `// ${TG} implements:: [[decisions#Short-lived access tokens]]`, `// ${f.suggestion}`);
      commit(dir, '2026-03-01');
      return dir;
    }

    // @tg: verifies:: [[openspec:tg-drift#Reviewed marker#Reviewed and unchanged]]
    // @lat: [[tests/tg-drift#Reviewed marker]]
    it('suppresses stale-intent while the fingerprint matches', async () => {
      const dir = await reviewed();
      expect((await driftJson(dir)).r.findings).toEqual([]);
    });

    // @tg: verifies:: [[openspec:tg-drift#Reviewed marker#Changed after review]]
    it('reports stale-intent again once the declaration changes', async () => {
      const dir = await reviewed();
      edit(dir, 'src/token.ts', 'return 2;', 'return 3;');
      expect(codes((await driftJson(dir)).r)).toEqual(['stale-intent']);
    });

    // @tg: verifies:: [[openspec:tg-drift#Reviewed marker#Invalid marker]]
    it('reports a marker that is not a fingerprint', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', 'access tokens]]', 'access tokens]] {reviewed: "2026-12-10"}');
      commit(dir, '2026-02-01');
      const f = (await driftJson(dir)).r.findings.find((x) => x.code === 'reviewed-invalid')!;
      expect(f.severity).toBe('warning');
      expect(f.message).toContain('"2026-12-10"');
    });
  });

  describe('Expired contradictions', () => {
    const debt = (until: string) => ({ 'lat.md/gateway.md': `# Gateway\n\nThe gateway.\n\n## Stateless\n\nThe gateway keeps no state.\n\n- -contradicts:: [[decisions#Short-lived access tokens]] {ticket: "PLAT-481", until: "${until}"}\n` });

    // @tg: verifies:: [[openspec:tg-drift#Expired contradictions#Quarter passed]]
    // @lat: [[tests/tg-drift#Expired contradictions]]
    it('reports a quarter that ended as an error with its ticket', async () => {
      const dir = repo(debt('2026-Q4'));
      const { code, r } = await driftJson(dir, '--as-of', '2027-01-05');
      expect(code).toBe(1);
      expect(r.findings).toHaveLength(1);
      expect(r.findings[0]).toMatchObject({ code: 'contradiction-expired', severity: 'error', ticket: 'PLAT-481', until: '2026-Q4', file: 'lat.md/gateway.md', line: 9 });
    });

    // @tg: verifies:: [[openspec:tg-drift#Expired contradictions#Deadline ahead]]
    it('reports nothing before the deadline', async () => {
      const dir = repo(debt('2026-Q4'));
      const { code, r } = await driftJson(dir, '--as-of', '2026-12-08');
      expect(code).toBe(0);
      expect(r.findings).toEqual([]);
      expect(r.checked.contradictions).toBe(1);
    });

    // @tg: verifies:: [[openspec:tg-drift#Expired contradictions#Unreadable deadline]]
    it('warns about an until it cannot read', async () => {
      const dir = repo(debt('after launch'));
      expect(codes((await driftJson(dir)).r)).toEqual(['until-unreadable']);
    });

    it('reads dates, months and quarters, and reads code annotations too', async () => {
      expect(untilEnd('2026-02')).toBe('2026-02-28');
      expect(untilEnd('2028-02')).toBe('2028-02-29');
      expect(untilEnd('2026-Q1')).toBe('2026-03-31');
      expect(untilEnd('2026-12-31')).toBe('2026-12-31');
      expect(untilEnd('2026-02-30')).toBeNull();
      expect(untilEnd('2026-Q5')).toBeNull();
      const dir = repo({ 'src/cache.ts': `// ${TG} -contradicts:: [[decisions#Short-lived access tokens]] {ticket: "PLAT-9", until: "2026-11"}\nexport const cache = new Map();\n` });
      const f = (await driftJson(dir)).r.findings[0]!;
      expect(f).toMatchObject({ code: 'contradiction-expired', file: 'src/cache.ts', line: 1, ticket: 'PLAT-9' });
    });
  });

  describe('Implements a superseded decision', () => {
    // @tg: verifies:: [[openspec:tg-drift#Implements a superseded decision#Code still on the old decision]]
    // @lat: [[tests/tg-drift#Implements a superseded decision]]
    it('names the superseding decision', async () => {
      const dir = repo({
        'lat.md/decisions.md': DECISIONS.replace('after 15 minutes.\n', 'after 15 minutes.\n\n- supersedes:: [[decisions#Long-lived sessions]]\n'),
        'src/legacy.ts': `// ${TG} implements:: [[decisions#Long-lived sessions]]\nexport function keepAlive(): void {}\n`,
      });
      const f = (await driftJson(dir)).r.findings.find((x) => x.code === 'implements-superseded')!;
      expect(f).toMatchObject({ source: 'src/legacy.ts#keepAlive', target: 'lat.md/decisions#Decisions#Long-lived sessions', supersededBy: ['lat.md/decisions#Decisions#Short-lived access tokens'] });
      expect(f.message).toContain('Short-lived access tokens');
    });
  });

  describe('Shallow history', () => {
    // @tg: verifies:: [[openspec:tg-drift#Shallow history#Shallow CI checkout]]
    // @lat: [[tests/tg-drift#Shallow history]]
    it('skips history checks at the cut, keeps the others and hints once', async () => {
      const origin = repo(debtAndInvalid());
      edit(origin, 'src/token.ts', 'return 1;', 'return 2;');
      commit(origin, '2026-02-01');
      const clone = mkdtempSync(join(tmpdir(), 'tg-drift-clone-'));
      dirs.push(clone);
      execFileSync('git', ['clone', '-q', '--depth', '1', `file://${origin}`, clone], { stdio: 'ignore' });
      const { r } = await driftJson(clone, '--as-of', '2027-01-05');
      expect(r.history).toBe('shallow');
      expect(r.skipped).toBeGreaterThan(0);
      expect(codes(r).sort()).toEqual(['contradiction-expired', 'reviewed-invalid']);
      const text = await tg(clone, 'drift', '--as-of', '2027-01-05');
      expect(text.out.split('fetch-depth: 0').length - 1).toBe(1);
    });

    // @tg: verifies:: [[openspec:tg-drift#Shallow history#Summary of a shallow clone]]
    // @lat: [[tests/tg-drift#Shallow history#Shallow summary]]
    it('does not count a skipped edge as checked', async () => {
      const clone = mkdtempSync(join(tmpdir(), 'tg-drift-clone-'));
      dirs.push(clone);
      execFileSync('git', ['clone', '-q', '--depth', '1', `file://${repo()}`, clone], { stdio: 'ignore' });
      const r = await tg(clone, 'drift');
      expect(r.code).toBe(0);
      expect(r.out.trim().split('\n').at(-1)).toBe('No drift found: 0 of 1 edge and 0 deadlines checked.');
    });

    // @tg: verifies:: [[openspec:tg-drift#Shallow history#No repository]]
    it('runs the checks that need no history outside git', async () => {
      const dir = project(debtAndInvalid());
      const { code, r } = await driftJson(dir, '--as-of', '2027-01-05');
      expect(r.history).toBe('none');
      expect(codes(r).sort()).toEqual(['contradiction-expired', 'reviewed-invalid']);
      expect(code).toBe(1);
      expect((await tg(dir, 'drift', '--since', 'main')).code).toBe(2);
    });

    function debtAndInvalid(): Record<string, string> {
      return {
        'lat.md/gateway.md': `# Gateway\n\nThe gateway.\n\n## Stateless\n\nThe gateway keeps no state.\n\n- -contradicts:: [[decisions#Short-lived access tokens]] {ticket: "PLAT-481", until: "2026-Q4"}\n`,
        'src/other.ts': `// ${TG} implements:: [[decisions#Long-lived sessions]] {reviewed: "yesterday"}\nexport function other(): void {}\n`,
      };
    }
  });

  describe('Drift MCP tool', () => {
    // @tg: verifies:: [[openspec:tg-drift#Drift MCP tool#Tool listed]]
    // @lat: [[tests/tg-drift#Drift MCP tool]]
    it('lists tg_drift as read-only with an output schema and returns structured content', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      commit(dir, '2026-02-01');
      const server = createTgMcpServer(dir, { cwd: dir, out: () => undefined, err: () => undefined, env: {}, interactive: false });
      const [a, b] = InMemoryTransport.createLinkedPair();
      await server.connect(a);
      const c = new Client({ name: 'test', version: '1' });
      await c.connect(b);
      const t = (await c.listTools()).tools.find((x) => x.name === 'tg_drift')!;
      expect(t.annotations?.readOnlyHint).toBe(true);
      expect(t.annotations?.openWorldHint).toBe(false);
      expect(t.outputSchema).toBeDefined();
      const res = await c.callTool({ name: 'tg_drift', arguments: { asOf: '2026-12-08' } });
      expect(driftSchema.parse(res.structuredContent).findings.map((f) => f.code)).toEqual(['stale-intent']);
      await c.close();
    });
  });

  describe('Performance', () => {
    // @lat: [[tests/tg-drift#Performance]]
    it('checks 2,000 annotated edges over 200 files in under 5 s', async () => {
      const sections = Array.from({ length: 10 }, (_, i) => `## Rule ${i}\n\nRule ${i} holds.\n`).join('\n');
      const files: Record<string, string> = { 'lat.md/rules.md': `---\ntype: Decision\n---\n# Rules\n\nThe rules.\n\n${sections}` };
      for (let f = 0; f < 200; f++)
        files[`src/m${f}.ts`] = Array.from({ length: 10 }, (_, i) => `// ${TG} implements:: [[rules#Rule ${i}]]\nexport function f${i}(): number {\n  return ${i};\n}\n`).join('\n');
      const dir = repo(files);
      const started = Date.now();
      const r = await computeDrift(new Project(dir), { asOf: '2026-12-08' });
      expect(Date.now() - started).toBeLessThan(5000);
      expect(r.checked.implements).toBe(2001);
      expect(r.findings).toEqual([]);
    }, 20_000);
  });
});
