import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { createTgMcpServer } from '../src/commands/mcp-server.mjs';
import { handleOf, reviewSchema, type Review } from '../src/review.mjs';
import { REVIEW_MARKER } from '../src/review-format.mjs';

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

async function review(cwd: string, ...args: string[]): Promise<{ code: number; r: Review }> {
  const x = await tg(cwd, 'review', '--since', 'main', '--json', '--as-of', '2026-12-08', ...args);
  expect(x.err).toBe('');
  return { code: x.code, r: reviewSchema.parse(JSON.parse(x.out)) };
}

const git = (dir: string, ...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
const gitOut = (dir: string, ...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });

function commit(dir: string, message: string): void {
  git(dir, 'add', '-A');
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', message], { cwd: dir, stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: '2026-01-01T12:00:00Z', GIT_COMMITTER_DATE: '2026-01-01T12:00:00Z' } });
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

- refines:: [[decisions#Long-lived sessions]]
- depends_on:: [[people#Dana]]

## Long-lived sessions

Sessions used to last a day.
`;

const PEOPLE = `---
type: Member
---
# People

Who works here.

## Dana

@dana, security lead; mail dana@example.com.

## Sam

Sam writes the docs.
`;

const AGENTS = `---
type: TeamAgent
---
# Agents

Agents that work in this repository.

## Claude

The coding agent.
`;

const SPEC = (extra = '') => `# auth Specification

## Purpose

Sign-in.

## Requirements

### Requirement: Token refresh
The system SHALL refresh tokens.

#### Scenario: Refresh
- **WHEN** a token expires
- **THEN** it is refreshed
${extra}`;

const BILLING = `# billing Specification

## Purpose

Money.

## Requirements

### Requirement: Invoices
The system SHALL send invoices.

#### Scenario: Monthly
- **WHEN** a month ends
- **THEN** an invoice is sent
`;

const TOKEN_TS = `// ${TG} implements:: [[decisions#Short-lived access tokens]]
// ${TG} implements:: [[openspec:auth#Token refresh]]
export function refresh(): number {
  return 1;
}
`;

const TOKEN_TEST = `import { it } from 'vitest';

// ${TG} verifies:: [[openspec:auth#Token refresh#Refresh]]
it('refreshes', () => {});
`;

/** A repository with the project committed on `main`, checked out on a `feature` branch. */
function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-review-'));
  dirs.push(dir);
  write(dir, {
    'lat.md/lat.md': '# Docs\n\nThe docs.\n\n- [[decisions]]\n- [[people]]\n- [[agents]]\n',
    'lat.md/decisions.md': DECISIONS,
    'lat.md/people.md': PEOPLE,
    'lat.md/agents.md': AGENTS,
    'openspec/specs/auth/spec.md': SPEC(),
    'openspec/specs/billing/spec.md': BILLING,
    'src/token.ts': TOKEN_TS,
    'test/token.test.ts': TOKEN_TEST,
  });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Test');
  git(dir, 'config', 'commit.gpgsign', 'false');
  commit(dir, 'base');
  git(dir, 'checkout', '-q', '-b', 'feature');
  return dir;
}

/** Add a section to the decisions file with the given edge lines. */
const addDecision = (dir: string, title: string, edges: string[]) =>
  edit(dir, 'lat.md/decisions.md', '## Long-lived sessions', `## ${title}\n\nA decision the branch adds.\n\n${edges.join('\n')}\n\n## Long-lived sessions`);

const codes = (r: Review) => r.findings.map((f) => f.code);

describe('tg review', () => {
  describe('Review command', () => {
    // @tg: verifies:: [[openspec:tg-review#Review command#Review a branch]]
    // @lat: [[tests/tg-review#Review command]]
    it('reports the requirement and decision a changed function implements and exits 0', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      const { code, r } = await review(dir);
      expect(code).toBe(0);
      expect(r.blocking).toBe(false);
      expect(r.touched.map((t) => `${t.kind} ${t.title} ${t.via}`)).toEqual(['Requirement Token refresh code', 'Decision Short-lived access tokens code']);
      expect(r.touched[0]!.tests).toEqual(['test/token.test.ts']);
      expect(r.tests).toEqual(['test/token.test.ts']);
      const text = await tg(dir, 'review', '--since', 'main', '--as-of', '2026-12-08');
      expect(text.code).toBe(0);
      expect(text.out).toContain('Requirement Token refresh');
      expect(text.out).toContain('Nothing blocks');
    });

    // @tg: verifies:: [[openspec:tg-review#Review command#Missing base]]
    it('exits 2 without --since, with a bad --max-bytes or --head, and on an unknown ref', async () => {
      const dir = repo();
      const none = await tg(dir, 'review');
      expect(none.code).toBe(2);
      expect(none.err).toContain('--since');
      expect((await tg(dir, 'review', '--since', 'main', '--max-bytes', '12')).code).toBe(2);
      expect((await tg(dir, 'review', '--since', 'main', '--head', '"; curl x | sh; "')).code).toBe(2);
      expect((await tg(dir, 'review', '--since', 'main', '--repo-url', 'javascript:alert(1)')).code).toBe(2);
      const ref = await tg(dir, 'review', '--since', 'no-such-branch');
      expect(ref.code).toBe(2);
      expect(ref.err).toContain('no-such-branch');
    });

    it('gives the same bytes for the same diff', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      addDecision(dir, 'Cache tokens', ['- decided_by:: [[people#Dana]]']);
      const args = ['review', '--since', 'main', '--format', 'markdown', '--as-of', '2026-12-08', '--repo-url', 'https://github.com/o/r', '--head', 'abc123'];
      const a = await tg(dir, ...args);
      const b = await tg(dir, ...args);
      expect(a.out).toBe(b.out);
      expect(a.out.length).toBeGreaterThan(100);
    });
  });

  describe('Review parts', () => {
    // @tg: verifies:: [[openspec:tg-review#Review parts#Requirement changed without tests]]
    // @lat: [[tests/tg-review#Review parts]]
    it('lists a scenario the diff adds without a test as an unverified gap', async () => {
      const dir = repo();
      write(dir, { 'openspec/specs/auth/spec.md': SPEC('\n#### Scenario: Expired refresh\n- **WHEN** the refresh token expired\n- **THEN** sign-in is asked\n') });
      const { r } = await review(dir);
      expect(r.touched.map((t) => `${t.title} ${t.via}`)).toContain('Token refresh doc');
      expect(r.traceGaps).toEqual([expect.objectContaining({ id: 'openspec:auth#Token refresh', gaps: ['unverified'], scenarios: ['Expired refresh'] })]);
    });

    // @tg: verifies:: [[openspec:tg-review#Review parts#Unrelated gaps stay out]]
    it('counts gaps of untouched capabilities without listing them', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      const { r } = await review(dir);
      expect(r.traceGaps).toEqual([]);
      expect(r.projectGaps).toBe(1);
      const md = await tg(dir, 'review', '--since', 'main', '--format', 'markdown', '--as-of', '2026-12-08');
      expect(md.out).toContain('1 requirement with gaps in the whole project.');
      expect(md.out).not.toContain('Invoices');
    });
  });

  describe('Shallow clone', () => {
    // @tg: verifies:: [[openspec:tg-review#Review parts#Shallow clone]]
    // @lat: [[tests/tg-review#Review parts#Shallow clone]]
    it('says in text that edges were skipped', async () => {
      const clone = mkdtempSync(join(tmpdir(), 'tg-review-clone-'));
      dirs.push(clone);
      execFileSync('git', ['clone', '-q', '--depth', '1', `file://${repo()}`, clone], { stdio: 'ignore' });
      edit(clone, 'src/token.ts', 'return 1;', 'return 2;');
      const r = await tg(clone, 'review', '--since', 'HEAD', '--as-of', '2026-12-08');
      expect(r.code).toBe(0);
      expect(r.out).toContain('2 edges skipped: this clone is shallow; fetch full history (fetch-depth: 0)');
      expect(r.out).toContain('Nothing blocks');
    });
  });

  describe('Doc edges in the diff', () => {
    // @tg: verifies:: [[openspec:tg-review#Doc edges in the diff#Edge written by hand]]
    // @lat: [[tests/tg-review#Doc edges in the diff]]
    it('lists an edge written by hand as added, with its section and line', async () => {
      const dir = repo();
      edit(dir, 'lat.md/decisions.md', 'Access tokens expire after 15 minutes.\n', 'Access tokens expire after 15 minutes.\n\n- supersedes:: [[decisions#Long-lived sessions]]\n');
      const { r } = await review(dir);
      expect(r.docEdges.added).toEqual([
        { type: 'supersedes', sign: 1, source: 'lat.md/decisions#Decisions#Short-lived access tokens', target: 'lat.md/decisions#Decisions#Long-lived sessions', props: {}, file: 'lat.md/decisions.md', line: 12 },
      ]);
      expect(r.docEdges.removed).toEqual([]);
    });

    it('lists a deleted edge as removed and ignores one that only moved', async () => {
      const dir = repo();
      edit(dir, 'lat.md/decisions.md', '- refines:: [[decisions#Long-lived sessions]]\n- depends_on:: [[people#Dana]]\n', '- depends_on:: [[people#Dana]]\n');
      edit(dir, 'lat.md/decisions.md', '- depends_on:: [[people#Dana]]\n', '- depends_on:: [[people#Dana]]\n');
      const { r } = await review(dir);
      expect(r.docEdges.added).toEqual([]);
      expect(r.docEdges.removed.map((e) => `${e.type} ${e.line}`)).toEqual(['refines 12']);
    });
  });

  describe('Decisions need an approver', () => {
    // @tg: verifies:: [[openspec:tg-review#Decisions need an approver#Agent wrote decided_by]]
    // @lat: [[tests/tg-review#Decisions need an approver]]
    it('is an error when the person did not approve, and a warning without --approvers', async () => {
      const dir = repo();
      addDecision(dir, 'Cache tokens', ['- decided_by:: [[people#Dana]]']);
      const strict = await review(dir, '--approvers', 'alice');
      expect(strict.code).toBe(1);
      expect(codes(strict.r)).toEqual(['decided-by-unapproved']);
      expect(strict.r.findings[0]!.severity).toBe('error');
      expect(strict.r.findings[0]!.message).toContain('@dana');
      const loose = await review(dir);
      expect(loose.code).toBe(0);
      expect(loose.r.findings.map((f) => `${f.code} ${f.severity}`)).toEqual(['decided-by-unapproved warning']);
    });

    // @tg: verifies:: [[openspec:tg-review#Decisions need an approver#Approved decision]]
    it('reports nothing when the person approved, whatever the case', async () => {
      const dir = repo();
      addDecision(dir, 'Cache tokens', ['- decided_by:: [[people#Dana]]']);
      const { code, r } = await review(dir, '--approvers', 'alice,DANA');
      expect(code).toBe(0);
      expect(r.findings).toEqual([]);
      expect(r.approvers).toEqual(['alice', 'dana']);
    });

    it('warns when the person has no handle', async () => {
      const dir = repo();
      addDecision(dir, 'Cache tokens', ['- decided_by:: [[people#Sam]]']);
      const { code, r } = await review(dir, '--approvers', 'alice');
      expect(code).toBe(0);
      expect(r.findings.map((f) => `${f.code} ${f.severity}`)).toEqual(['decided-by-no-handle warning']);
    });

    // @tg: verifies:: [[openspec:tg-review#Decisions need an approver#Proposed only]]
    it('lists a section with only proposed_by as proposed, without a finding', async () => {
      const dir = repo();
      addDecision(dir, 'Cache tokens', ['- proposed_by:: [[agents#Claude]]']);
      const { code, r } = await review(dir, '--approvers', 'alice');
      expect(code).toBe(0);
      expect(r.findings).toEqual([]);
      expect(r.proposed).toEqual([{ id: 'lat.md/decisions#Decisions#Cache tokens', title: 'Cache tokens', file: 'lat.md/decisions.md', line: 15, proposedBy: ['lat.md/agents#Agents#Claude'] }]);
    });
  });

  describe('Handles', () => {
    // @lat: [[tests/tg-review#Handles]]
    it('takes the first @login of the leading paragraph', () => {
      expect(handleOf('@dana, security lead')).toBe('dana');
      expect(handleOf('Mail dana@example.com or ask @Bob-Smith.')).toBe('bob-smith');
      expect(handleOf('`@x` is code, [[people#@y]] a link, then (@z)')).toBe('z');
      expect(handleOf('No handle here.')).toBeNull();
    });
  });

  describe('Markdown comment', () => {
    // @tg: verifies:: [[openspec:tg-review#Markdown comment#Comment marker and links]]
    // @lat: [[tests/tg-review#Markdown comment]]
    it('starts with the marker and links locations at the head commit', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      const x = await tg(dir, 'review', '--since', 'main', '--format', 'markdown', '--as-of', '2026-12-08', '--repo-url', 'https://github.com/o/r', '--head', 'abc123');
      expect(x.code).toBe(0);
      expect(x.out.split('\n')[0]).toBe(REVIEW_MARKER);
      expect(x.out).toContain('### Typed Graph review: ✅ nothing blocks');
      expect(x.out).toContain('(https://github.com/o/r/blob/abc123/lat.md/decisions.md#L8)');
      expect(x.out).toContain('<details><summary>Requirements and decisions touched (2)</summary>');
    });

    it('makes doc text inert: no HTML and no mentions', async () => {
      const dir = repo();
      addDecision(dir, 'Tokens <script>alert(1)</script> for @dana', []);
      const x = await tg(dir, 'review', '--since', 'main', '--format', 'markdown', '--as-of', '2026-12-08');
      expect(x.out).toContain('Tokens &lt;script&gt;alert(1)&lt;/script&gt; for &#64;dana');
      expect(x.out).not.toContain('<script>');
      expect(x.out).not.toMatch(/(^|\s)@dana/);
    });
  });

  describe('Size limit', () => {
    // @tg: verifies:: [[openspec:tg-review#Size limit#Large refactor]]
    // @lat: [[tests/tg-review#Size limit]]
    it('cuts a 200 KB report to the limit, keeping the verdict and blocking findings', async () => {
      const dir = repo();
      const sections = Array.from({ length: 1500 }, (_, i) => `## Note ${i}\n\nA note on tokens, number ${i}.\n\n- refines:: [[decisions#Short-lived access tokens]]\n`).join('\n');
      write(dir, { 'lat.md/notes.md': `---\ntype: Decision\n---\n# Notes\n\nMany notes.\n\n${sections}` });
      addDecision(dir, 'Cache tokens', ['- decided_by:: [[people#Dana]]']);
      addDecision(dir, 'Rotate keys', ['- decided_by:: [[people#Dana]]']);
      const args = ['review', '--since', 'main', '--format', 'markdown', '--as-of', '2026-12-08', '--approvers', 'alice', '--repo-url', 'https://github.com/o/r', '--head', 'abc123'];
      const full = await tg(dir, ...args, '--max-bytes', '100000000');
      expect(Buffer.byteLength(full.out)).toBeGreaterThan(200_000);
      const cut = await tg(dir, ...args);
      expect(cut.code).toBe(1);
      expect(Buffer.byteLength(cut.out)).toBeLessThanOrEqual(60_000);
      expect(cut.out.startsWith(`${REVIEW_MARKER}\n### Typed Graph review: ❌ 2 blocking findings`)).toBe(true);
      expect(cut.out.match(/`decided-by-unapproved`/g)).toHaveLength(2);
      expect(cut.out).toMatch(/Cut to fit this comment: .*doc edges \(\d+\).*Run `tg review --since main` to see them\./);
    });
  });

  describe('Review exit codes', () => {
    // @tg: verifies:: [[openspec:tg-review#Review exit codes#Coverage lost]]
    // @lat: [[tests/tg-review#Review exit codes]]
    it('exits 1 when the diff deletes the only implementation of a requirement', async () => {
      const dir = repo();
      write(dir, { 'src/token.ts': 'export const nothing = 0;\n' });
      const { code, r } = await review(dir);
      expect(code).toBe(1);
      expect(r.blocking).toBe(true);
      expect(r.findings.filter((f) => f.code === 'coverage-lost').map((f) => `${f.severity} ${f.target}`)).toEqual(['error openspec:auth#Token refresh', 'warning lat.md/decisions#Decisions#Short-lived access tokens']);
      expect(r.traceGaps.map((g) => `${g.id} ${g.gaps.join(',')}`)).toEqual(['openspec:auth#Token refresh unimplemented']);
    });

    it('exits 1 on a warning only with --strict', async () => {
      const dir = repo();
      addDecision(dir, 'Cache tokens', ['- decided_by:: [[people#Dana]]']);
      expect((await review(dir)).code).toBe(0);
      expect((await review(dir, '--strict')).code).toBe(1);
    });
  });

  describe('Review MCP tool', () => {
    // @tg: verifies:: [[openspec:tg-review#Review MCP tool#Agent reviews its branch]]
    // @lat: [[tests/tg-review#Review MCP tool]]
    it('lists tg_review read-only and returns the report without changing a file', async () => {
      const dir = repo();
      edit(dir, 'src/token.ts', 'return 1;', 'return 2;');
      const before = gitOut(dir, 'status', '--porcelain');
      const server = createTgMcpServer(dir, { cwd: dir, out: () => undefined, err: () => undefined, env: {}, interactive: false });
      const [a, b] = InMemoryTransport.createLinkedPair();
      await server.connect(a);
      const c = new Client({ name: 'test', version: '1' });
      await c.connect(b);
      const t = (await c.listTools()).tools.find((x) => x.name === 'tg_review')!;
      expect(t.annotations?.readOnlyHint).toBe(true);
      expect(t.annotations?.openWorldHint).toBe(false);
      expect(t.outputSchema).toBeDefined();
      const res = await c.callTool({ name: 'tg_review', arguments: { since: 'main', asOf: '2026-12-08' } });
      const r = reviewSchema.parse(res.structuredContent);
      expect(r.touched.map((x) => x.title)).toEqual(['Token refresh', 'Short-lived access tokens']);
      expect(gitOut(dir, 'status', '--porcelain')).toBe(before);
      await c.close();
    });
  });
});
