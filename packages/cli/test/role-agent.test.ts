import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function project(files: Record<string, string> = {}, docs = 'lat.md'): string {
  const root = mkdtempSync(join(tmpdir(), 'tg-guard-'));
  dirs.push(root);
  const all: Record<string, string> = {
    [`${docs}/${docs}`]: '# Index\n\nEverything.\n\n- [[decisions]]\n',
    [`${docs}/decisions.md`]: '# Decisions\n\nChoices.\n',
    'src/auth.ts': 'export {};\n',
    'openspec/specs/auth/spec.md': '# auth\n\n## Requirements\n\n### Requirement: Login\nIt SHALL.\n',
    'openspec/changes/add-login/design.md': '# Design\n',
    'openspec/changes/add-login/specs/auth/spec.md': '## ADDED Requirements\n\n### Requirement: More\nIt SHALL.\n',
    'openspec/changes/archive/2026-01-01-old/design.md': '# Old\n',
    'docs/adr/0001-first.md': '# First\n\n## Status\n\nAccepted\n',
    'docs/guide.md': '# Guide\n',
    'notes/plan.adoc': '= Plan\n',
    '.tg/config.json': JSON.stringify({
      notes: ['notes/**/*.adoc'],
      roles: { reviewer: { purpose: 'Review "designs": all of them', select: ['MATCH (n) RETURN n'] }, quiet: { purpose: 'Hide', exclude: { types: ['Decision'] } } },
    }),
    ...files,
  };
  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

async function tg(root: string, args: string[], stdin?: string): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await run(args, { cwd: root, out: (t) => (out += t), err: (t) => (err += t), env: {}, interactive: false, ...(stdin === undefined ? {} : { stdin: () => stdin }) });
  return { code, out, err };
}

const guard = (root: string, tool: string, input: object, extra: object = {}) => tg(root, ['hook', 'claude', 'PreToolUse', '--role', 'reviewer'], JSON.stringify({ tool_name: tool, tool_input: input, cwd: root, ...extra }));
const ALLOWED = { code: 0, out: '', err: '' };

describe('read guard', () => {
  // @lat: [[tests/tg-roles#Read guard#Read a docs file]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role read guard#Read a docs file]] {level: integration}
  it('blocks docs, specs, notes and .tg, however the path is written', async () => {
    const root = project();
    symlinkSync(join(root, 'lat.md'), join(root, 'src/linked'));
    symlinkSync(join(root, 'lat.md/decisions.md'), join(root, 'src/linked.md'));
    mkdirSync(join(root, 'lat.md/sub'));
    symlinkSync(join(root, 'lat.md/sub'), join(root, 'src/deep'));
    for (const file of ['lat.md/decisions.md', join(root, 'lat.md/decisions.md'), 'src/../lat.md/decisions.md', './lat.md/decisions.md', 'LAT.md/Decisions.md', 'src/linked/decisions.md', 'src/linked.md', 'src/deep/../decisions.md', 'lat.md/not-there.md', 'openspec/specs/auth/spec.md', 'openspec/config.yaml', 'docs/adr/0001-first.md', 'notes/plan.adoc', '.tg/config.json']) {
      const r = await guard(root, 'Read', { file_path: file });
      expect([r.code, r.out], file).toEqual([2, '']);
      expect(r.err, file).toContain('tg_section');
    }
    // The tool's working folder counts, not the one the hook runs in.
    expect((await guard(root, 'Read', { file_path: 'decisions.md' }, { cwd: join(root, 'lat.md') })).code).toBe(2);
    expect((await guard(root, 'Grep', { pattern: 'x', path: 'lat.md' })).code).toBe(2);
    for (const input of [{ pattern: '*.md', path: 'lat.md' }, { pattern: 'lat.md/**/*.md' }, { pattern: `${root}/openspec/specs/**` }]) expect((await guard(root, 'Glob', input)).code, JSON.stringify(input)).toBe(2);
    const other = project({}, 'tg.md');
    expect((await guard(other, 'Read', { file_path: 'tg.md/decisions.md' })).code).toBe(2);
  });

  // @lat: [[tests/tg-roles#Read guard#Search the whole project]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role read guard#Search the whole project]] {level: integration}
  it('blocks a search over any folder that holds docs', async () => {
    const root = project();
    for (const input of [{ pattern: 'x' }, { pattern: 'x', path: '.' }, { pattern: 'x', path: root }, { pattern: 'x', path: dirname(root) }, { pattern: 'x', path: 'docs' }]) {
      const r = await guard(root, 'Grep', input);
      expect(r.code, JSON.stringify(input)).toBe(2);
      expect(r.err).toContain('give it a source folder');
    }
  });

  // @lat: [[tests/tg-roles#Read guard#Read source code]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role read guard#Read source code]] {level: integration}
  it('allows source code, other documents and file names', async () => {
    const root = project();
    for (const file of ['src/auth.ts', join(root, 'src/auth.ts'), 'docs/guide.md', 'src/new.ts', 'README.md']) expect(await guard(root, 'Read', { file_path: file }), file).toEqual(ALLOWED);
    expect(await guard(root, 'Grep', { pattern: 'x', path: 'src' })).toEqual(ALLOWED);
    expect(await guard(root, 'Glob', { pattern: '**/*.ts' })).toEqual(ALLOWED);
  });

  // @lat: [[tests/tg-roles#Read guard#Unreadable input]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role read guard#Unreadable input]] {level: integration}
  it('blocks what it cannot judge, unlike the edit hook', async () => {
    const root = project();
    for (const input of ['not json', '', '{}', 'null', '{"tool_name":"Read"}', '{"tool_name":"Read","tool_input":{"file_path":3}}', '{"tool_name":"Glob","tool_input":{}}', '{"tool_name":"Read","tool_input":{"file_path":" src/auth.ts"}}']) {
      const r = await tg(root, ['hook', 'claude', 'PreToolUse', '--role', 'reviewer'], input);
      expect(r.code, input).toBe(2);
      expect(r.err, input).toContain('blocked');
    }
    expect((await tg(root, ['hook', 'claude', 'PreToolUse', '--role', 'reviewer'])).code).toBe(2);
    const nowhere = mkdtempSync(join(tmpdir(), 'tg-nowhere-'));
    dirs.push(nowhere);
    expect((await guard(nowhere, 'Read', { file_path: 'a.ts' })).code).toBe(2);
    expect(await tg(root, ['hook', 'claude', 'PreToolUse'], 'not json')).toEqual(ALLOWED);
  });

  // @lat: [[tests/tg-roles#Read guard#Git worktree]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Read guard in worktrees#Read docs in a worktree]] {level: integration}
  it('blocks the docs of a git worktree, whichever project the hook starts in', async () => {
    const root = project();
    const tree = join(root, '.claude/worktrees/w1');
    for (const f of ['lat.md/lat.md', 'openspec/changes/add-login/design.md', 'src/auth.ts']) {
      mkdirSync(dirname(join(tree, f)), { recursive: true });
      writeFileSync(join(tree, f), 'x\n');
    }
    const inTree = { cwd: tree };
    expect((await guard(root, 'Read', { file_path: 'lat.md/lat.md' }, inTree)).code).toBe(2);
    expect((await guard(root, 'Read', { file_path: join(tree, 'lat.md/lat.md') })).code).toBe(2);
    expect((await guard(root, 'Grep', { pattern: 'x' }, inTree)).code).toBe(2);
    for (const path of ['.claude', '.claude/worktrees', tree]) expect((await guard(root, 'Grep', { pattern: 'x', path })).code, path).toBe(2);
    for (const file of ['src/auth.ts', 'openspec/changes/add-login/design.md']) expect(await guard(root, 'Read', { file_path: file }, inTree), file).toEqual(ALLOWED);
    expect(await guard(root, 'Grep', { pattern: 'x', path: 'src' }, inTree)).toEqual(ALLOWED);
  });

  // @lat: [[tests/tg-roles#Read guard#Broken config]]
  it('blocks every call while the config cannot be read, since it names the notes', async () => {
    const root = project({ '.tg/config.json': '{broken' });
    for (const file of ['notes/plan.adoc', 'src/auth.ts']) {
      const r = await guard(root, 'Read', { file_path: file });
      expect(r.code, file).toBe(2);
      expect(r.err, file).toContain('config.json');
    }
  });

  // @lat: [[tests/tg-roles#Read guard#Excluded folder]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role read guard#Excluded folder]] {level: integration}
  it('blocks the folders the role excludes, except the draft', async () => {
    const roles = { reviewer: { purpose: 'Review', select: ['MATCH (n) RETURN n'], exclude: { folders: ['docs/private', 'openspec'] } }, open: { purpose: 'All', select: ['MATCH (n) RETURN n'] } };
    const root = project({ 'docs/private/plan.md': '# Plan\n', 'docs/adr/0001-first.md': '# First\n', '.tg/config.json': JSON.stringify({ roles }) });
    symlinkSync(join(root, 'docs/private'), join(root, 'src/linked'));
    for (const file of ['docs/private/plan.md', join(root, 'docs/private/plan.md'), 'docs/Private/plan.md', 'src/linked/plan.md']) expect((await guard(root, 'Read', { file_path: file })).code, file).toBe(2);
    for (const path of ['docs/private', 'src/linked']) expect((await guard(root, 'Grep', { pattern: 'x', path })).code, path).toBe(2);
    expect((await guard(root, 'Glob', { pattern: 'docs/private/*.md' })).code).toBe(2);
    rmSync(join(root, 'docs/adr'), { recursive: true });
    const above = await guard(root, 'Grep', { pattern: 'x', path: 'docs' });
    expect(above.code).toBe(2);
    expect(above.err).not.toContain('private');
    for (const file of ['docs/guide.md', 'openspec/changes/add-login/design.md']) expect(await guard(root, 'Read', { file_path: file }), file).toEqual(ALLOWED);
    const asOpen = JSON.stringify({ tool_name: 'Read', tool_input: { file_path: 'docs/private/plan.md' }, cwd: root });
    expect(await tg(root, ['hook', 'claude', 'PreToolUse', '--role', 'open'], asOpen)).toEqual(ALLOWED);
  });

  // @lat: [[tests/tg-roles#Read guard#Excluded folder in a worktree]]
  it('blocks an excluded folder in a worktree, whichever of the two declares the role', async () => {
    const reviewer = { purpose: 'Review', select: ['MATCH (n) RETURN n'], exclude: { folders: ['docs/private'] } };
    for (const declares of ['main', 'tree']) {
      const config = (here: string) => JSON.stringify({ roles: here === declares ? { reviewer } : {} });
      const root = project({ '.tg/config.json': config('main') });
      const tree = join(root, '.claude/worktrees/w1');
      for (const [f, text] of Object.entries({ 'lat.md/lat.md': 'x\n', 'docs/private/plan.md': 'x\n', 'src/auth.ts': 'x\n', '.tg/config.json': config('tree') })) {
        mkdirSync(dirname(join(tree, f)), { recursive: true });
        writeFileSync(join(tree, f), text);
      }
      expect((await guard(root, 'Read', { file_path: 'docs/private/plan.md' }, { cwd: tree })).code, declares).toBe(2);
      expect(await guard(root, 'Read', { file_path: 'src/auth.ts' }, { cwd: tree }), declares).toEqual(ALLOWED);
    }
  });

  // @lat: [[tests/tg-roles#Read guard#Guard for an unknown role]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role read guard#Guard for an unknown role]] {level: integration}
  it('blocks every call for an unknown or broken role', async () => {
    const broken = project({ '.tg/config.json': JSON.stringify({ roles: { reviewer: { purpose: 'Review', exclud: {} } } }) });
    for (const [root, name, says] of [[project(), 'nobody', 'no role "nobody"'], [broken, 'reviewer', 'role "reviewer": unknown key "exclud"']] as const) {
      for (const [tool, tool_input] of [['Read', { file_path: 'src/auth.ts' }], ['Grep', { pattern: 'x', path: 'src' }], ['Glob', { pattern: '**/*.ts' }]] as const) {
        const r = await tg(root, ['hook', 'claude', 'PreToolUse', '--role', name], JSON.stringify({ tool_name: tool, tool_input, cwd: root }));
        expect(r.code, `${name} ${tool}`).toBe(2);
        expect(r.err).toContain(says);
      }
    }
  });

  // @lat: [[tests/tg-roles#Read guard#Read the draft under review]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Draft readable behind a role#Read the draft under review]] {level: integration}
  it('allows the files of an active change', async () => {
    const root = project();
    const change = 'openspec/changes/add-login';
    for (const file of [`${change}/design.md`, `${change}/specs/auth/spec.md`, join(root, change, 'design.md')]) expect(await guard(root, 'Read', { file_path: file }), file).toEqual(ALLOWED);
    const capitals = project({ 'openspec/changes/Add-Login/design.md': '# Design\n' });
    expect(await guard(capitals, 'Read', { file_path: 'openspec/changes/Add-Login/design.md' })).toEqual(ALLOWED);
    expect(await guard(root, 'Grep', { pattern: 'x', path: change })).toEqual(ALLOWED);
    expect(await guard(root, 'Glob', { pattern: `${change}/**/*.md` })).toEqual(ALLOWED);
  });

  // @lat: [[tests/tg-roles#Read guard#Read an archived change]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Draft readable behind a role#Read an archived change]] {level: integration}
  it('blocks archived changes, the changes folder, and links out of an active change', async () => {
    const root = project();
    symlinkSync(join(root, 'lat.md'), join(root, 'openspec/changes/add-login/docs'));
    symlinkSync(join(root, 'openspec/changes/archive'), join(root, 'openspec/changes/older'));
    for (const file of ['openspec/changes/archive/2026-01-01-old/design.md', 'openspec/changes/add-login/../archive/2026-01-01-old/design.md', 'openspec/changes/add-login/docs/decisions.md', 'openspec/changes/older/2026-01-01-old/design.md', 'openspec/changes/missing/design.md']) expect((await guard(root, 'Read', { file_path: file })).code, file).toBe(2);
    for (const path of ['openspec/changes', 'openspec/changes/archive', 'openspec']) expect((await guard(root, 'Grep', { pattern: 'x', path })).code, path).toBe(2);
  });
});

describe('tg role agent', () => {
  // @lat: [[tests/tg-roles#Agent file#Print the file]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role agent file#Print the file]] {level: integration}
  it('prints an agent with the read tools and the role server only, and writes nothing', async () => {
    const root = project();
    const r = await tg(root, ['role', 'agent', 'reviewer']);
    expect(r.code).toBe(0);
    const [, yaml, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(r.out)!;
    expect(parse(yaml!)).toEqual({
      name: 'tg-reviewer',
      description: 'Review "designs": all of them',
      tools: 'Read, Grep, Glob, mcp__tg-reviewer__*',
      omitClaudeMd: true,
      mcpServers: [{ 'tg-reviewer': { type: 'stdio', command: 'tg', args: ['mcp', '--role', 'reviewer'] } }],
      hooks: { PreToolUse: [{ matcher: 'Read|Grep|Glob', hooks: [{ type: 'command', command: 'tg hook claude PreToolUse --role reviewer' }] }] },
    });
    expect(body).toContain('openspec/changes/<change>/');
    expect(body).toMatch(/tg tools are missing.*stop/);
    expect(r.err).toMatch(/trust/);
    expect(r.err).toContain('2.1.271');
    expect(existsSync(join(root, '.claude'))).toBe(false);
  });

  // @lat: [[tests/tg-roles#Agent file#Role the server refuses]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role agent file#Role the server refuses]] {level: integration}
  it('makes no file for a role the server would refuse', async () => {
    const root = project();
    const served = await tg(root, ['mcp', '--role', 'quiet']);
    for (const args of [['quiet'], ['quiet', '--write']]) expect(await tg(root, ['role', 'agent', ...args])).toEqual({ code: 2, out: '', err: served.err });
    expect((await tg(root, ['role', 'agent', 'nobody'])).code).toBe(2);
    expect(existsSync(join(root, '.claude'))).toBe(false);
  });

  // @lat: [[tests/tg-roles#Agent file#Edited file]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role agent file#Edited file]] {level: integration}
  it('replaces the file it wrote, and never one changed by hand', async () => {
    const root = project();
    const path = join(root, '.claude/agents/tg-reviewer.md');
    const write = () => tg(root, ['role', 'agent', 'reviewer', '--write']);
    expect((await write()).out).toContain('Wrote .claude/agents/tg-reviewer.md');
    const first = readFileSync(path, 'utf8');
    expect((await write()).code).toBe(0);
    writeFileSync(join(root, '.tg/config.json'), JSON.stringify({ roles: { reviewer: { purpose: 'Another purpose', select: ['MATCH (n) RETURN n'] } } }));
    expect((await write()).code).toBe(0);
    expect(readFileSync(path, 'utf8')).toContain('Another purpose');
    // A checkout with other line ends is not an edit.
    writeFileSync(path, first.replaceAll('\n', '\r\n'));
    expect((await write()).code).toBe(0);
    const edited = readFileSync(path, 'utf8').replace('Read, Grep, Glob', 'Read, Grep, Glob, Bash');
    writeFileSync(path, edited);
    const r = await write();
    expect(r.code).toBe(1);
    expect(r.out).toContain('-tools: Read, Grep, Glob, Bash');
    expect(r.out).toContain('+tools: Read, Grep, Glob, mcp__');
    expect(readFileSync(path, 'utf8')).toBe(edited);
    writeFileSync(path, 'mine\n');
    expect((await write()).code).toBe(1);
    expect(readFileSync(path, 'utf8')).toBe('mine\n');
  });
});
