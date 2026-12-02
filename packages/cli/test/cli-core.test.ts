import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { register, run, type Command, type Io } from '../src/cli.mjs';
import { findRoot } from '../src/root.mjs';
import { help } from '../src/commands/help.mjs';

function project(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-'));
  mkdirSync(join(dir, 'lat.md'));
  mkdirSync(join(dir, 'src', 'auth'), { recursive: true });
  return dir;
}

function io(cwd: string): Io & { outs: string[]; errs: string[] } {
  const outs: string[] = [];
  const errs: string[] = [];
  return { cwd, out: (t) => void outs.push(t), err: (t) => void errs.push(t), env: {}, outs, errs };
}

const probe: Command = {
  name: 'probe',
  summary: 'test command',
  run: (ctx, args) => {
    ctx.out(ctx.json ? JSON.stringify({ root: ctx.root, args }) : `root ${ctx.root}\n`);
    return args[0] === 'bad' ? 1 : 0;
  },
};
register(probe);

const flagged: Command = {
  name: 'flagged',
  summary: 'command with options',
  flags: {
    limit: { kind: 'string', default: '5', description: 'number of results' },
    target: { kind: 'string', placeholder: 'dir', description: 'where to write' },
    raw: { kind: 'string' },
    quiet: { kind: 'bool', description: 'say less' },
  },
  run: (ctx, _args, flags) => {
    ctx.out(`limit ${String(flags.get('limit'))}\n`);
    return 0;
  },
};
register(flagged, help);

const echo =
  (name: string): Command['run'] =>
  (ctx, args, flags) => {
    ctx.out(`${name} ${JSON.stringify(args)} ${JSON.stringify([...flags])}\n`);
    return 0;
  };

const parent: Command = {
  name: 'parent',
  summary: 'command with sub-commands',
  noProject: true,
  subCommands: {
    export: { name: 'export', summary: 'export things', args: [{ name: 'out', kind: 'string', required: true }], flags: { base: { kind: 'string', description: 'for export' } }, run: echo('export') },
    import: { name: 'import', summary: 'import things', flags: { force: { kind: 'bool', description: 'for import' } }, run: echo('import') },
  },
};

const fallback: Command = {
  name: 'fallback',
  summary: 'runs itself when no sub-command matches',
  noProject: true,
  flags: { all: { kind: 'bool' } },
  subCommands: {
    group: { name: 'group', summary: 'only groups', subCommands: { leaf: { name: 'leaf', summary: 'a leaf', run: echo('leaf') } } },
  },
  run: echo('fallback'),
};
register(parent, fallback);

// @tg: verifies:: [[tests/cli-core#Project root discovery#Run from a subdirectory]] {since: "2026-10-04", level: unit}
// @lat: [[tests/cli-core#Project root discovery#Run from a subdirectory]]
// @tg: verifies:: [[openspec:tg-cli#Project root discovery#Run from a subdirectory]]
it('finds the root from a subdirectory', () => {
  const dir = project();
  expect(findRoot(join(dir, 'src', 'auth'))).toBe(dir);
});

// @tg: verifies:: [[tests/cli-core#Project root discovery#Explicit directory]] {since: "2026-10-04", level: unit}
// @lat: [[tests/cli-core#Project root discovery#Explicit directory]]
// @tg: verifies:: [[openspec:tg-cli#Project root discovery#Explicit directory]]
it('--dir overrides the working directory', async () => {
  const a = project();
  const b = project();
  const h = io(a);
  const code = await run(['--dir', b, 'probe'], h);
  expect(code).toBe(0);
  expect(h.outs.join('')).toContain(b);
});

// @tg: verifies:: [[tests/cli-core#Project root discovery#No project found]] {since: "2026-10-04", level: unit}
// @lat: [[tests/cli-core#Project root discovery#No project found]]
// @tg: verifies:: [[openspec:tg-cli#Project root discovery#No project found]]
it('exits 2 with an init hint when no project exists', async () => {
  const empty = mkdtempSync(join(tmpdir(), 'tg-empty-'));
  writeFileSync(join(empty, 'x'), '');
  const h = io(empty);
  expect(await run(['probe'], h)).toBe(2);
  expect(h.errs.join('')).toContain('tg init');
});

// @tg: verifies:: [[tests/cli-core#Output and exit codes#Findings]] {since: "2026-10-04", level: unit}
// @lat: [[tests/cli-core#Output and exit codes#Findings]]
// @tg: verifies:: [[openspec:tg-cli#Output and exit codes#Findings]]
it('a command reporting findings exits 1', async () => {
  const dir = project();
  expect(await run(['probe', 'bad'], io(dir))).toBe(1);
});

// @tg: verifies:: [[tests/cli-core#Output and exit codes#JSON output]] {since: "2026-10-04", level: unit}
// @lat: [[tests/cli-core#Output and exit codes#JSON output]]
// @tg: verifies:: [[openspec:tg-cli#Output and exit codes#JSON output]]
it('--json prints one JSON document and nothing else', async () => {
  const dir = project();
  const h = io(dir);
  await run(['probe', 'x', '--json'], h);
  expect(h.outs).toHaveLength(1);
  expect(JSON.parse(h.outs[0]!)).toEqual({ root: dir, args: ['x'] });
});

// @tg: verifies:: [[tests/cli-core#Single bundled package#Clean install]] {since: "2026-10-04", level: unit}
// @lat: [[tests/cli-core#Single bundled package#Clean install]]
// @tg: verifies:: [[openspec:tg-cli#Single bundled package#Clean install]]
it('the bundle has no runtime dependencies on other packages', async () => {
  const { readFileSync } = await import('node:fs');
  const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'));
  expect(pkg.dependencies ?? {}).toEqual({});
  expect(pkg.bin).toEqual({ tg: 'dist/tg.mjs' });
  const h = io(process.cwd());
  expect(await run(['--version'], h)).toBe(0);
  expect(h.outs.join('')).toMatch(/\S/);
});

// @lat: [[tests/cli-core#Help#Command options]]
// @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Command options]] {level: unit}
it('prints a command\'s options and the global options for --help and tg help', async () => {
  const dir = project();
  const viaFlag = io(dir);
  expect(await run(['flagged', '--help'], viaFlag)).toBe(0);
  const viaCommand = io(dir);
  expect(await run(['help', 'flagged'], viaCommand)).toBe(0);
  const text = viaFlag.outs.join('');
  expect(viaCommand.outs.join('')).toBe(text);
  expect(text).toBe(
    [
      'tg flagged: command with options',
      '',
      'Usage: tg flagged [--limit 5] [--target <dir>] [--raw <value>] [--quiet]',
      '',
      'Options:',
      '  --limit 5       number of results',
      '  --target <dir>  where to write',
      '  --raw <value>',
      '  --quiet         say less',
      '',
      'Global options:',
      '  --dir <path>    project root (default: nearest lat.md/, tg.md/ or .tg/ above',
      '                  the cwd)',
      '  --json          machine-readable output',
      '  --no-color      disable color',
      '  --verbose       extra diagnostics',
      '  -V, --version   print the version',
      '  -h, --help      show help',
      '',
    ].join('\n'),
  );
  // The descriptive fields never change how options parse.
  const h = io(dir);
  expect(await run(['flagged', '--limit', '7', '--quiet'], h)).toBe(0);
  expect(h.outs.join('')).toBe('limit 7\n');
});

// @lat: [[tests/cli-core#Help#Unknown command help]]
// @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Unknown command help]] {level: unit}
it('names an unknown command asked for help and exits 2', async () => {
  const dir = project();
  for (const argv of [['help', 'frobnicate'], ['frobnicate', '--help']]) {
    const h = io(dir);
    expect(await run(argv, h)).toBe(2);
    expect(h.outs).toEqual([]);
    expect(h.errs.join('')).toContain('unknown command "frobnicate"');
  }
  const h = io(dir);
  expect(await run(['help'], h)).toBe(0);
  expect(h.outs.join('')).toContain('Usage: tg [options] <command> [args]');
});

// @lat: [[tests/cli-core#Help#Sub-command help lookup]]
// @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Sub-command help]] {level: unit}
// @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Unknown sub-command help]] {level: unit}
it('follows sub-command names in tg help and --help', async () => {
  const dir = project();
  const viaCommand = io(dir);
  expect(await run(['help', 'parent', 'export'], viaCommand)).toBe(0);
  const viaFlag = io(dir);
  expect(await run(['parent', 'export', '--help'], viaFlag)).toBe(0);
  const text = viaCommand.outs.join('');
  expect(viaFlag.outs.join('')).toBe(text);
  expect(text).toContain('tg parent export: export things\n\nUsage: tg parent export <out> [--base <value>]\n');
  expect(text).toContain('Arguments:\n  <out>');
  expect(text).not.toContain('for import');
  const top = io(dir);
  expect(await run(['help', 'parent'], top)).toBe(0);
  expect(top.outs.join('')).toContain('Commands:\n  export         export things\n  import         import things\n');
  const unknown = io(dir);
  expect(await run(['help', 'parent', 'frobnicate'], unknown)).toBe(2);
  expect(unknown.errs.join('')).toContain('unknown command "parent frobnicate"');
  // With --help, words that select no sub-command are the command's arguments.
  const lenient = io(dir);
  expect(await run(['parent', 'frobnicate', '--help'], lenient)).toBe(0);
  expect(lenient.outs.join('')).toContain('tg parent: command with sub-commands');
});

// @lat: [[tests/cli-core#Sub-command dispatch#Runs the selected sub-command]]
// @tg: verifies:: [[openspec:tg-cli#Sub-command dispatch#Sub-command selected]] {level: unit}
it('runs the sub-command the words select, with its own options and the arguments after its name', async () => {
  const h = io(project());
  expect(await run(['parent', '--base', 'x', 'export', 'a.ttl'], h)).toBe(0);
  expect(h.outs.join('')).toBe('export ["a.ttl"] [["base","x"]]\n');
  const nested = io(project());
  expect(await run(['fallback', 'group', 'leaf', 'z'], nested)).toBe(0);
  expect(nested.outs.join('')).toBe('leaf ["z"] []\n');
});

// @lat: [[tests/cli-core#Sub-command dispatch#Options of another sub-command]]
// @tg: verifies:: [[openspec:tg-cli#Sub-command dispatch#Option of a sibling sub-command]] {level: unit}
it("rejects an option that only another sub-command declares", async () => {
  const h = io(project());
  expect(await run(['parent', 'import', '--base', 'x'], h)).toBe(2);
  expect(h.errs.join('')).toContain('unknown option --base');
});

// @lat: [[tests/cli-core#Sub-command dispatch#No sub-command selected]]
// @tg: verifies:: [[openspec:tg-cli#Sub-command dispatch#No sub-command selected]] {level: unit}
it('falls back to the nearest command that runs, else prints usage and exits 2', async () => {
  const usage = io(project());
  expect(await run(['parent', 'frobnicate'], usage)).toBe(2);
  expect(usage.errs.join('')).toBe('usage: tg parent export <out> [--base <value>]\n       tg parent import [--force]\n');
  const self = io(project());
  expect(await run(['fallback', '--all', 'group', 'other'], self)).toBe(0);
  expect(self.outs.join('')).toBe('fallback ["group","other"] [["all",true]]\n');
});
