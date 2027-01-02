import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { expect, it } from 'vitest';
import { command, expandGlobalAlias, flags, formatFlag, jsonFlag, outputFormat, register, run, toJson, type Command, type Io } from '../src/cli.mjs';
import { parseArgs, type ArgInfo, type ParsedFlags } from '../src/cli/args.mjs';
import { findRoot } from '../src/root.mjs';
import { globalRegistry } from '../src/cli/registry.mjs';
import { help } from '../src/commands/help.mjs';
import { allowClosedPipe } from '../src/closed-pipe.mjs';
import '../src/commands/index.mjs';

function project(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-'));
  mkdirSync(join(dir, 'lat.md'));
  mkdirSync(join(dir, 'src', 'auth'), { recursive: true });
  return dir;
}

function io(cwd: string): Io & { outs: string[]; errs: string[] } {
  const outs: string[] = [];
  const errs: string[] = [];
  return { cwd, out: (t) => void outs.push(t), err: (t) => void errs.push(t), env: {}, interactive: false, outs, errs };
}

/** Any words, for test commands that print the arguments they get. */
const WORDS: ArgInfo[] = [{ name: 'word', kind: 'string', variadic: true }];

const probe: Command = {
  name: 'probe',
  summary: 'test command',
  args: WORDS,
  flags: { json: jsonFlag('pretty') },
  run: (ctx, args) => {
    ctx.out(ctx.json ? JSON.stringify({ root: ctx.root, args }) : `root ${ctx.root}\n`);
    return args[0] === 'bad' ? 1 : 0;
  },
};
register(probe);

const jsonProbe: Command = {
  name: 'json-probe',
  summary: 'prints a JSON document',
  flags: { json: jsonFlag('pretty') },
  run: (ctx) => {
    ctx.out(`${toJson({ json: ctx.json, format: ctx.jsonFormat, list: [1, 2], messageParts: ['dropped'] }, ctx.jsonFormat)}\n`);
    return 0;
  },
};
const minifyProbe = command({
  name: 'minify-probe',
  summary: 'prints a JSON document, minified by default',
  flags: { json: jsonFlag('minify') },
  run: (ctx, _args, flags) => {
    const given: 'pretty' | 'compact' | 'minify' | undefined = flags.get('json');
    ctx.out(`${toJson({ json: ctx.json, format: ctx.jsonFormat, given: given ?? null }, ctx.jsonFormat)}\n`);
    return 0;
  },
});
const formatProbe = command({
  name: 'format-probe',
  summary: 'prints text or a JSON document, chosen with --format',
  flags: { json: jsonFlag('pretty'), format: formatFlag(['text', 'json'], 'output format') },
  run: (ctx, _args, flags) => {
    const [format, jsonFormat] = outputFormat(ctx, flags.get('format'), 'text');
    ctx.out(format === 'json' ? `${toJson({ format: jsonFormat, list: [1, 2] }, jsonFormat)}\n` : 'text\n');
    return 0;
  },
});
register(jsonProbe, minifyProbe, formatProbe);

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
  subCommands: {
    '': { name: '', summary: 'the main command', args: WORDS, flags: { all: { kind: 'bool' } }, run: echo('fallback') },
    group: { name: 'group', summary: 'only groups', subCommands: { leaf: { name: 'leaf', summary: 'a leaf', args: WORDS, run: echo('leaf') } } },
  },
};
const aliased: Command = {
  name: 'aliased',
  aliases: ['al', 'a2'],
  summary: 'command with aliases',
  noProject: true,
  subCommands: {
    leaf: { name: 'leaf', aliases: ['lf'], summary: 'a leaf with an alias', args: WORDS, run: echo('leaf') },
    other: { name: 'other', summary: 'another leaf', run: echo('other') },
  },
};
const shortcut: Command = {
  name: 'shortcut',
  summary: 'command with global aliases',
  noProject: true,
  subCommands: {
    '': { name: '', summary: 'the main command', globalAliases: ['scm'], args: WORDS, run: echo('shortcut') },
    deep: {
      name: 'deep',
      summary: 'only groups',
      subCommands: { leaf: { name: 'leaf', summary: 'a deep leaf', globalAliases: ['deepleaf', 'al'], args: WORDS, flags: { all: { kind: 'bool' } }, run: echo('deep leaf') } },
    },
  },
};
register(parent, fallback, aliased, shortcut);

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

// @lat: [[tests/cli-core#Output and exit codes#No JSON output]]
// @tg: verifies:: [[openspec:tg-cli#Output and exit codes#No JSON output]] {level: unit}
it('rejects --json, in any of its formats, for a command that does not print JSON', async () => {
  const dir = project();
  for (const json of ['--json', '--json=minify', '--json=false']) {
    const h = io(dir);
    expect(await run(['flagged', json], h)).toBe(2);
    expect(h.outs).toEqual([]);
    expect(h.errs.join('')).toBe('tg flagged does not print JSON; leave out --json\n');
  }
  // Before the command, too, and next to another usage error.
  const h = io(dir);
  expect(await run(['--json', 'flagged', '--nope'], h)).toBe(2);
  expect(h.errs.join('')).toBe('tg flagged does not print JSON; leave out --json\nunknown option --nope\n');
});

// @lat: [[tests/cli-core#Output and exit codes#JSON formats]]
// @tg: verifies:: [[openspec:tg-cli#Output and exit codes#JSON formats]] {level: unit}
it('pretty-prints --json and --json=pretty, and prints --json=compact and --json=minify on one line without whitespace', async () => {
  const dir = project();
  const out = async (...argv: string[]) => {
    const h = io(dir);
    const code = await run(['json-probe', ...argv], h);
    return { code, out: h.outs.join(''), err: h.errs.join('') };
  };
  const pretty = '{\n  "json": true,\n  "format": "pretty",\n  "list": [\n    1,\n    2\n  ]\n}\n';
  expect(await out('--json')).toEqual({ code: 0, out: pretty, err: '' });
  expect(await out('--json=pretty')).toEqual({ code: 0, out: pretty, err: '' });
  expect(await out('--json=true')).toEqual({ code: 0, out: pretty, err: '' });
  expect(await out('--json=minify')).toEqual({ code: 0, out: '{"json":true,"format":"minify","list":[1,2]}\n', err: '' });
  // Compact is minified for now.
  expect(await out('--json=compact')).toEqual({ code: 0, out: '{"json":true,"format":"compact","list":[1,2]}\n', err: '' });
  // Without --json, or with --json=false, it is off and the format is the default.
  expect((await out()).out).toBe('{\n  "json": false,\n  "format": "pretty",\n  "list": [\n    1,\n    2\n  ]\n}\n');
  expect((await out('--json', '--json=off')).out).toContain('"json": false');
  // `--json` alone never takes the next word, and an unknown format is a usage error.
  expect(await out('--json', 'minify')).toMatchObject({ code: 2, out: '', err: expect.stringContaining('unexpected argument "minify"') });
  expect(await out('--json=yaml')).toEqual({ code: 2, out: '', err: 'invalid value "yaml" for --json; expected one of pretty, compact, minify\n' });
});

// @lat: [[tests/cli-core#Output and exit codes#JSON formats in --format]]
// @tg: verifies:: [[openspec:tg-cli#Output and exit codes#JSON formats in --format]] {level: unit}
it('reads --format json:<format> as JSON in that format, and rejects a different --json=<format> beside it', async () => {
  const dir = project();
  const out = async (...argv: string[]) => {
    const h = io(dir);
    const code = await run(['format-probe', ...argv], h);
    return { code, out: h.outs.join(''), err: h.errs.join('') };
  };
  const pretty = '{\n  "format": "pretty",\n  "list": [\n    1,\n    2\n  ]\n}\n';
  expect(await out('--format', 'json')).toEqual({ code: 0, out: pretty, err: '' });
  expect(await out('--format=json:pretty')).toEqual({ code: 0, out: pretty, err: '' });
  expect(await out('--format', 'json:minify')).toEqual({ code: 0, out: '{"format":"minify","list":[1,2]}\n', err: '' });
  expect(await out('--format', 'json:compact')).toEqual({ code: 0, out: '{"format":"compact","list":[1,2]}\n', err: '' });
  // `--json=<format>` still lays out `--format json`; beside `json:<format>` it must name the same layout.
  expect((await out('--format', 'json', '--json=minify')).out).toBe('{"format":"minify","list":[1,2]}\n');
  expect(await out('--format', 'json:pretty', '--json=minify')).toEqual({ code: 2, out: '', err: '--json=minify and --format json:pretty ask for different JSON layouts; give one of them\n' });
  expect(await out('--json=minify', '--format=json:compact')).toEqual({ code: 2, out: '', err: '--json=minify and --format json:compact ask for different JSON layouts; give one of them\n' });
  expect((await out('--json=minify', '--format', 'json:minify')).out).toBe('{"format":"minify","list":[1,2]}\n');
  // `--json` alone, or `--json=true`, names no layout, so it goes with any; the last `--json` counts.
  expect((await out('--json', '--format', 'json:minify')).out).toBe('{"format":"minify","list":[1,2]}\n');
  expect((await out('--json=true', '--format', 'json:minify')).out).toBe('{"format":"minify","list":[1,2]}\n');
  expect((await out('--json=pretty', '--json', '--format', 'json:minify')).out).toBe('{"format":"minify","list":[1,2]}\n');
  expect((await out('--json', '--json=minify', '--format', 'json:pretty')).code).toBe(2);
  // `--json` beside a `--format` that is not JSON asks for two outputs.
  expect(await out('--format', 'text', '--json')).toEqual({ code: 2, out: '', err: '--json and --format text ask for different output; give one of them\n' });
  expect(await out('--json=minify', '--format=text')).toEqual({ code: 2, out: '', err: '--json and --format text ask for different output; give one of them\n' });
  expect((await out('--json', '--format', 'json')).out).toBe(pretty);
  expect((await out('--json=false', '--format', 'text')).out).toBe('text\n');
  // An unknown JSON format is a usage error naming the formats `json` takes.
  expect(await out('--format', 'json:yaml')).toEqual({ code: 2, out: '', err: 'unknown format "json:yaml"; expected text or json[:pretty|compact|minify]\n' });
  // Help names `json:<format>` but does not list each one among the choices.
  const help = await out('--help');
  expect(help.out).toContain('--format text|json');
  expect(help.out).not.toContain('json:minify');
  expect(help.out).toMatch(/json:<format>\s+lays\s+JSON\s+out\s+as\s+--json=<format>\s+does/);
  expect(outputFormat<string>({ json: false, jsonFormat: 'minify' }, 'sarif', 'text')).toEqual(['sarif', 'minify']);
  expect(outputFormat<string>({ json: false, jsonFormat: 'pretty' }, 'json:compact', 'text')).toEqual(['json', 'compact']);
  expect(outputFormat<string>({ json: true, jsonFormat: 'minify' }, undefined, 'text')).toEqual(['json', 'minify']);
  expect(outputFormat<string>({ json: false, jsonFormat: 'pretty' }, undefined, 'text')).toEqual(['text', 'pretty']);
});

// @lat: [[tests/cli-core#Output and exit codes#Minified by default]]
// @tg: verifies:: [[openspec:tg-cli#Output and exit codes#Minified by default]] {level: unit}
it('reads --json alone as minify for a command that declares jsonFlag(\'minify\'), and lists it among its options', async () => {
  const dir = project();
  const out = async (...argv: string[]) => {
    const h = io(dir);
    expect(await run(['minify-probe', ...argv], h)).toBe(0);
    return h.outs.join('');
  };
  expect(await out('--json')).toBe('{"json":true,"format":"minify","given":"minify"}\n');
  expect(await out()).toBe('{"json":false,"format":"minify","given":null}\n');
  expect(await out('--json=pretty')).toBe('{\n  "json": true,\n  "format": "pretty",\n  "given": "pretty"\n}\n');
  const help = await out('--help');
  expect(help).toContain('Options:\n   --json[=<format>]   machine-readable JSON output: minify (the default),\n');
  expect(help.split('Global options:')[1]).not.toContain('--json');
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
      'Usage: tg flagged [--limit 5] [--target <dir>] [--raw <value>] [--quiet]',
      '',
      'command with options',
      '',
      'Options:',
      '   --limit 5           number of results',
      '   --target <dir>      where to write',
      '   --raw <value>',
      '   --quiet             say less',
      '',
      'Global options:',
      '   --dir <path>        project root (default: nearest lat.md/, tg.md/ or .tg/',
      '                       above the cwd)',
      '   --[no-]interactive  ask questions in the terminal (default: when stdin and',
      '                       stdout are a terminal)',
      '   --[no-]color        color output, over NO_COLOR and FORCE_COLOR (default:',
      '                       only at a terminal)',
      '   --theme <name>      color theme: default, monochrome, bright, nocturne,',
      '                       daylight, pastel, signal (default: default), or the path',
      '                       of a theme file (./my-theme.json)',
      '   --verbose           print more, such as every warning',
      '   -V, --version       print the version',
      '   -h, --help          show help',
      '',
    ].join('\n'),
  );
  // The descriptive fields never change how options parse.
  const h = io(dir);
  expect(await run(['flagged', '--limit', '7', '--quiet'], h)).toBe(0);
  expect(h.outs.join('')).toBe('limit 7\n');
});

// @lat: [[tests/cli-core#Help#Topic text]]
// @tg: verifies:: [[openspec:tg-cli#Help topics#Topic text]] {level: unit}
it('prints a help topic by its name or alias, after the commands, and refuses words after it', async () => {
  const dir = project();
  const guide = command({ name: 'guide', aliases: ['guides'], summary: 'how to', help: () => 'the guide\n' });
  help.subCommands!.guide = guide;
  try {
    for (const argv of [['help', 'guide'], ['help', 'guides'], ['help', 'help', 'guide']]) {
      const h = io(dir);
      expect(await run(argv, h)).toBe(0);
      expect(h.outs.join('')).toBe('Topic: guide\n\nthe guide\n');
    }
    const overview = io(dir);
    expect(await run(['help'], overview)).toBe(0);
    expect(overview.outs.join('')).toMatch(/Run tg help <command> or tg <command> --help for its options\.\n\nAdditional help topics:\n(?: {3}.*\n)* {3}guide +how to\n[\s\S]*Run tg help <topic> to show one of the additional help topics\.\n$/);
    const extra = io(dir);
    expect(await run(['help', 'guide', 'extra'], extra)).toBe(2);
    expect(extra.errs.join('')).toContain('unknown command "guide extra"');
    const near = io(dir);
    expect(await run(['help', 'guid'], near)).toBe(2);
    expect(near.errs.join('')).toContain('The most similar command is\n   guide\n');
  } finally {
    delete help.subCommands!.guide;
  }
});

// @lat: [[tests/cli-core#Help#Unknown command]]
// @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Unknown command]] {level: unit}
it('reports an unknown command with the tg: prefix and exits 2', async () => {
  const h = io(project());
  expect(await run(['frobnicate'], h)).toBe(2);
  expect(h.outs).toEqual([]);
  expect(h.errs.join('')).toBe('tg: unknown command "frobnicate"; run tg --help\n');
});

// @lat: [[tests/cli-core#Sub-command dispatch#Option value that repeats a command name]]
// @tg: verifies:: [[openspec:tg-cli#Sub-command dispatch#Option value that repeats a command name]] {level: unit}
it('finds the command after a --dir or --theme value of the same name', async () => {
  const cwd = project();
  mkdirSync(join(cwd, 'probe', 'lat.md'), { recursive: true });
  const h = io(cwd);
  expect(await run(['--dir', 'probe', 'probe'], h)).toBe(0);
  expect(h.outs.join('')).toBe(`root ${join(cwd, 'probe')}\n`);
  mkdirSync(join(cwd, 'scm', 'lat.md'), { recursive: true });
  expect(expandGlobalAlias(['--dir', 'scm', 'scm'])).toEqual(['--dir', 'scm', 'shortcut']);
});

// @lat: [[tests/cli-core#Help#Unexpected argument]]
// @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Unexpected argument]] {level: unit}
it('refuses arguments a command does not declare with its usage and exits 2', async () => {
  const dir = project();
  const refused: [argv: string[], err: string][] = [
    [['bare', 'x'], 'unexpected argument "x"\nusage: tg bare\n'],
    [['parent', 'import', 'a', '--force', 'b'], 'unexpected arguments "a", "b"\nusage: tg parent import [--force]\n'],
    [['parent', 'export', 'a.ttl', '--', '-b'], 'unexpected argument "-b"\nusage: tg parent export <out> [--base <value>]\n'],
  ];
  for (const [argv, err] of refused) {
    const h = io(dir);
    expect(await run(argv, h), argv.join(' ')).toBe(2);
    expect(h.outs).toEqual([]);
    expect(h.errs.join('')).toBe(err);
  }
  // Each of these dropped its last word without telling.
  for (const argv of [['check', 'index', 'md'], ['drift', 'x'], ['edges', 'implements'], ['gen', 'claude.md', 'skill.md'], ['harvest', 'dismis', 'h-1'], ['import', 'a', 'b'], ['mcp', 'qa'], ['okf', 'check', '.', 'b'], ['ontology', 'check', 'x'], ['upgrade', 'a', 'b'], ['completion', 'bash', 'x']]) {
    const h = io(dir);
    expect(await run(argv, h), argv.join(' ')).toBe(2);
    expect(h.errs.join(''), argv.join(' ')).toMatch(/^unexpected arguments? ".*"\nusage: tg /);
  }
});

// @lat: [[tests/cli-core#Help#Missing argument]]
// @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Missing argument]] {level: unit}
it('names a required argument that is missing or blank, with its description and the usage, and exits 2', async () => {
  const dir = project();
  const missing: [argv: string[], err: string][] = [
    [['refs'], 'missing argument <query...>: '],
    [['refs', ''], 'missing argument <query...>: '],
    [['section', ' '], 'missing argument <query...>: '],
    [['harvest', 'dismiss'], 'missing argument <id...>: '],
    [['sessions', 'show'], 'missing argument <anchor>: '],
    [['sessions', 'search'], 'missing argument <query...>: '],
    [['link', 'a', 'refines'], 'missing argument <target>: '],
  ];
  for (const [argv, err] of missing) {
    const h = io(dir);
    expect(await run(argv, h), argv.join(' ')).toBe(2);
    expect(h.outs).toEqual([]);
    expect(h.errs.join('').startsWith(err), h.errs.join('')).toBe(true);
    expect(h.errs.join('')).toContain(`\nusage: tg ${argv[0]} `);
  }
});

// @lat: [[tests/cli-core#Help#Similar commands]]
// @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Similar commands]] {level: unit}
it('lists the most similar commands and sub-commands after an unknown one', async () => {
  const dir = project();
  const top = io(dir);
  expect(await run(['parnet'], top)).toBe(2);
  expect(top.errs.join('')).toBe('tg: unknown command "parnet"; run tg --help\n\nThe most similar command is\n   parent\n');
  const sub = io(dir);
  expect(await run(['help', 'parent', 'exprt'], sub)).toBe(2);
  expect(sub.errs.join('')).toBe('tg: unknown command "parent exprt"; run tg --help\n\nThe most similar command is\n   parent export\n');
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
  expect(h.outs.join('')).toContain('Usage: tg [<options>] <command> [<args>]');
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
  expect(text).toContain('Usage: tg parent export <out> [--base <value>]\n\nexport things\n');
  expect(text).toContain('Arguments:\n   <out>');
  expect(text).not.toContain('for import');
  const top = io(dir);
  expect(await run(['help', 'parent'], top)).toBe(0);
  expect(top.outs.join('')).toContain('Subcommands:\n   parent export       export things\n   parent import       import things\n');
  const unknown = io(dir);
  expect(await run(['help', 'parent', 'frobnicate'], unknown)).toBe(2);
  expect(unknown.errs.join('')).toContain('unknown command "parent frobnicate"');
  // With --help, words that select no sub-command are the command's arguments.
  const lenient = io(dir);
  expect(await run(['parent', 'frobnicate', '--help'], lenient)).toBe(0);
  expect(lenient.outs.join('')).toContain('\n\ncommand with sub-commands\n');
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

// @lat: [[tests/cli-core#Sub-command dispatch#Main command]]
// @tg: verifies:: [[openspec:tg-cli#Sub-command dispatch#Main command]] {level: unit}
it("runs subCommands[''] without a sub-command, lists it first in help with its options, and refuses run beside subCommands", async () => {
  const main = io(project());
  expect(await run(['fallback', '--all'], main)).toBe(0);
  expect(main.outs.join('')).toBe('fallback [] [["all",true]]\n');
  // An empty word names no sub-command, so the main command gets it as an argument.
  const empty = io(project());
  expect(await run(['fallback', ''], empty)).toBe(0);
  expect(empty.outs.join('')).toBe('fallback [""] []\n');
  const h = io(project());
  expect(await run(['help', 'fallback'], h)).toBe(0);
  const text = h.outs.join('');
  expect(text).toContain('Usage: tg fallback [<word...>] [--all]\n       tg fallback group leaf [<word...>]\n');
  expect(text).toMatch(/\nSubcommands:\n   fallback +the main command\n   fallback group +only groups\n/);
  expect(text).toMatch(/\nOptions:\n   --all\n/);
  expect(() => command({ name: 'both', summary: 'both', subCommands: {}, run: () => 0 })).toThrow(
    `command "both" declares both run and subCommands; declare its main command as subCommands['']`,
  );
});

// @lat: [[tests/cli-core#Sub-command dispatch#Command aliases]]
// @tg: verifies:: [[openspec:tg-cli#Sub-command dispatch#Command aliases]] {level: unit}
it('runs and shows help for a command and a sub-command by their aliases, naming them by their names', async () => {
  const ran = io(project());
  expect(await run(['al', 'lf', 'x'], ran)).toBe(0);
  expect(ran.outs.join('')).toBe('leaf ["x"] []\n');
  const top = io(project());
  expect(await run(['help', 'a2'], top)).toBe(0);
  expect(top.outs.join('')).toContain('Usage: tg aliased leaf [<word...>]\n       tg aliased other\nAliases: tg al, tg a2\n\ncommand with aliases\n\nSubcommands:\n');
  const leaf = io(project());
  expect(await run(['al', 'lf', '--help'], leaf)).toBe(0);
  expect(leaf.outs.join('')).toContain('Usage: tg aliased leaf [<word...>]\nAliases: tg aliased lf\n\na leaf with an alias\n');
  const usage = io(project());
  expect(await run(['al'], usage)).toBe(2);
  expect(usage.errs.join('')).toContain('usage: tg aliased leaf [<word...>]\n');
});

// @lat: [[tests/cli-core#Sub-command dispatch#Global aliases]]
// @tg: verifies:: [[openspec:tg-cli#Sub-command dispatch#Global aliases]] {level: unit}
it('runs and shows help for a sub-command by a global alias, naming it by its path', async () => {
  const ran = io(project());
  expect(await run(['deepleaf', '--all', 'x'], ran)).toBe(0);
  expect(ran.outs.join('')).toBe('deep leaf ["x"] [["all",true]]\n');
  const main = io(project());
  expect(await run(['scm', 'y'], main)).toBe(0);
  expect(main.outs.join('')).toBe('shortcut ["y"] []\n');
  for (const argv of [['help', 'deepleaf'], ['deepleaf', '--help']]) {
    const help = io(project());
    expect(await run(argv, help)).toBe(0);
    expect(help.outs.join('')).toContain('Usage: tg shortcut deep leaf [<word...>] [--all]\nAliases: tg deepleaf, tg al\n\na deep leaf\n');
  }
  const parent = io(project());
  expect(await run(['help', 'shortcut'], parent)).toBe(0);
  expect(parent.outs.join('')).toContain('Aliases: tg scm\n');
  // A top-level command or alias wins over a global alias of the same name.
  expect(globalRegistry.globalAlias('al')).toBeUndefined();
  const al = io(project());
  expect(await run(['al', 'lf', 'x'], al)).toBe(0);
  expect(al.outs.join('')).toBe('leaf ["x"] []\n');
  // tg --help leaves global aliases out, and unknown commands are matched against them.
  const overview = io(project());
  expect(await run(['--help'], overview)).toBe(0);
  expect(overview.outs.join('')).not.toMatch(/^ +(deepleaf|scm)\b/m);
  const typo = io(project());
  expect(await run(['deeplef'], typo)).toBe(2);
  expect(typo.errs.join('')).toContain('deepleaf');
});

const PARSING_FLAGS = flags({
  format: { kind: 'choice', choices: ['json', 'yaml'], hiddenChoices: ['yml'] },
  quiet: { kind: 'bool' },
  q: { kind: 'bool' },
  limit: { kind: 'int' },
  agent: { kind: 'choice', separator: ',', choices: ['claude', 'cursor'] },
  level: { kind: 'choice', choices: ['low', 'high'], errorMessage: (v, f) => `no level "${v}"; try ${f.choices?.join(' or ')}` },
  name: { kind: 'string' },
});

/** Prints what it got, so a test sees what parsing handed the command. */
const parsing = command({
  name: 'parsing',
  summary: 'echoes its parsed options',
  noProject: true,
  args: WORDS,
  flags: PARSING_FLAGS,
  run: (ctx, args, flags) => {
    const seen = Object.fromEntries(Object.keys(PARSING_FLAGS).filter((k) => flags.has(k as keyof typeof PARSING_FLAGS)).map((k) => [k, flags.get(k as keyof typeof PARSING_FLAGS)]));
    ctx.out(`${JSON.stringify({ args, flags: seen })}\n`);
    return 0;
  },
});
const bare = command({ name: 'bare', summary: 'declares no arguments or options', noProject: true, run: () => 0 });
register(parsing, bare);

// @lat: [[tests/cli-core#Output and exit codes#Reader that stops early]]
// @tg: verifies:: [[openspec:tg-cli#Output and exit codes#Reader that stops early]] {level: unit}
it('ignores a closed pipe on an output stream, and throws any other write error', () => {
  const stream = new PassThrough();
  allowClosedPipe(stream);
  const failure = (code: string) => Object.assign(new Error(`write ${code}`), { code });
  expect(() => stream.emit('error', failure('EPIPE'))).not.toThrow();
  expect(() => stream.emit('error', failure('ENOSPC'))).toThrow('write ENOSPC');
});

async function parse(...argv: string[]): Promise<{ code: number; got?: { args: string[]; flags: Record<string, unknown> }; err: string }> {
  const h = io(project());
  const code = await run(['parsing', ...argv], h);
  return { code, got: h.outs.length ? JSON.parse(h.outs.join('')) : undefined, err: h.errs.join('') };
}

// @lat: [[tests/cli-core#Option parsing#Value forms]]
// @tg: verifies:: [[openspec:tg-cli#Option parsing#Option value forms]] {level: unit}
// @tg: verifies:: [[openspec:tg-cli#Option parsing#End of options]] {level: unit}
it('reads --name value, --name=value and -x alike, and takes words after -- as arguments', async () => {
  expect((await parse('--format', 'json')).got).toEqual({ args: [], flags: { format: 'json' } });
  expect((await parse('--format=json', 'x')).got).toEqual({ args: ['x'], flags: { format: 'json' } });
  expect((await parse('-q', 'x')).got).toEqual({ args: ['x'], flags: { q: true } });
  expect((await parse('--name=a=b')).got?.flags).toEqual({ name: 'a=b' });
  expect((await parse('--name', '--quiet')).got?.flags).toEqual({ name: '--quiet' });
  expect((await parse('x', '--', '--format', '-q')).got).toEqual({ args: ['x', '--format', '-q'], flags: {} });
});

// @lat: [[tests/cli-core#Option parsing#Bool values]]
// @tg: verifies:: [[openspec:tg-cli#Option parsing#Bool option]] {level: unit}
it('sets a bool option alone or from =true, =on, =yes or =1, and leaves it unset for =false, =off, =no or =0', async () => {
  expect((await parse('--quiet', 'x')).got).toEqual({ args: ['x'], flags: { quiet: true } });
  expect((await parse('--quiet=false')).got?.flags).toEqual({});
  expect((await parse('--quiet=0')).got?.flags).toEqual({});
  expect((await parse('--quiet=off')).got?.flags).toEqual({});
  expect((await parse('--quiet', '--quiet=off')).got?.flags).toEqual({});
  expect((await parse('--quiet=on')).got?.flags).toEqual({ quiet: true });
  expect((await parse('--quiet=yes')).got?.flags).toEqual({ quiet: true });
  expect((await parse('--quiet=no')).got?.flags).toEqual({});
  expect((await parse('--quiet', '--quiet=no')).got?.flags).toEqual({});
  expect((await parse('--quiet', '--quiet=false')).got?.flags).toEqual({});
  expect(parseArgs(['--quiet=false'], PARSING_FLAGS).flags.has('quiet')).toBe(false);
  expect((await parse('--quiet=1')).got?.flags).toEqual({ quiet: true });
  expect((await parse('--quiet=true')).got?.flags).toEqual({ quiet: true });
  // Only the lower-case words, and no abbreviations: `On`, `YES` and `y` are rejected.
  for (const v of ['On', 'OFF', 'YES', 'No', 'y', 'n']) expect((await parse(`--quiet=${v}`)).code, v).toBe(2);
  const bad = await parse('--quiet=maybe');
  expect(bad.code).toBe(2);
  expect(bad.err).toBe('invalid value "maybe" for --quiet; expected one of true, false, on, off, yes, no, 1 or 0\n');
});

// @lat: [[tests/cli-core#Option parsing#Optional bool values]]
// @tg: verifies:: [[openspec:tg-cli#Option parsing#Optional bool option]] {level: unit}
it('reads an optional-bool as true, false or not given, from --name, --no-name and their =values, on, off, yes and no included', () => {
  const spec = flags({ 'my-flag': { kind: 'optional-bool' }, 'no-cache': { kind: 'bool' }, quiet: { kind: 'bool' } });
  const got = (...argv: string[]) => {
    const p = parseArgs(argv, spec);
    const f = p.flags as unknown as ParsedFlags<typeof spec>;
    // Typed as possibly undefined: there is no implicit default.
    const value: boolean | undefined = f.get('my-flag');
    // @ts-expect-error an optional-bool without a default is not always a boolean
    const always: boolean = f.get('my-flag');
    void always;
    return { value, has: f.has('my-flag'), errors: p.errors, positionals: p.positionals };
  };
  expect(got()).toEqual({ value: undefined, has: false, errors: [], positionals: [] });
  expect(got('--my-flag', 'x')).toEqual({ value: true, has: true, errors: [], positionals: ['x'] });
  expect(got('--no-my-flag', 'x')).toEqual({ value: false, has: true, errors: [], positionals: ['x'] });
  for (const [arg, value] of [
    ['--my-flag=true', true],
    ['--my-flag=1', true],
    ['--my-flag=on', true],
    ['--my-flag=off', false],
    ['--no-my-flag=on', false],
    ['--my-flag=yes', true],
    ['--my-flag=no', false],
    ['--no-my-flag=yes', false],
    ['--no-my-flag=no', true],
    ['--no-my-flag=off', true],
    ['--my-flag=false', false],
    ['--my-flag=0', false],
    ['--no-my-flag=true', false],
    ['--no-my-flag=1', false],
    ['--no-my-flag=false', true],
    ['--no-my-flag=0', true],
  ] as const)
    expect(got(arg), arg).toEqual({ value, has: true, errors: [], positionals: [] });
  // The last one given wins.
  expect(got('--my-flag', '--no-my-flag').value).toBe(false);
  expect(got('--no-my-flag', '--my-flag').value).toBe(true);
  // Rejected values name the option as written.
  expect(got('--no-my-flag=maybe').errors).toEqual(['invalid value "maybe" for --no-my-flag; expected one of true, false, on, off, yes, no, 1 or 0']);
  expect(got('--my-flag=maybe').errors).toEqual(['invalid value "maybe" for --my-flag; expected one of true, false, on, off, yes, no, 1 or 0']);
  // Only optional-bool options take `--no-`, an option named `no-…` keeps its name, and `-no-` is not a negation.
  expect(parseArgs(['--no-quiet'], spec).errors).toEqual(['unknown option --no-quiet']);
  expect(parseArgs(['--no-cache'], spec).flags.get('no-cache')).toBe(true);
  expect(parseArgs(['-no-my-flag'], spec).errors).toEqual(['unknown option -no-my-flag']);
  // An explicit default applies when not given, and --no-name overrides it.
  const withDefault = flags({ color: { kind: 'optional-bool', default: 'true' } });
  const color: boolean = (parseArgs([], withDefault).flags as unknown as ParsedFlags<typeof withDefault>).get('color');
  expect([color, parseArgs(['--no-color'], withDefault).flags.get('color')]).toEqual([true, false]);
});

// @lat: [[tests/cli-core#Option parsing#Default values]]
// @tg: verifies:: [[openspec:tg-cli#Option parsing#Option default]] {level: unit}
it('returns a parsed default (false for a bool) from get for an option not given, while has stays false', () => {
  const spec = flags({
    mode: { kind: 'choice', choices: ['fast', 'slow'], default: 'fast' },
    count: { kind: 'int', default: '3' },
    tags: { kind: 'string', separator: ',', default: 'a, b' },
    loud: { kind: 'bool', default: 'true' },
    plain: { kind: 'string' },
    dry: { kind: 'bool' },
  });
  const none = parseArgs([], spec).flags as unknown as ParsedFlags<typeof spec>;
  expect([none.get('mode'), none.get('count'), none.get('tags'), none.get('loud'), none.get('plain')]).toEqual(['fast', 3, ['a', 'b'], true, undefined]);
  // A bool without a default defaults to false, typed as never undefined.
  const dry: boolean = none.get('dry');
  expect([dry, none.has('dry')]).toEqual([false, false]);
  expect(['mode', 'count', 'tags', 'loud', 'plain'].some((k) => none.has(k as keyof typeof spec))).toBe(false);
  // Typed as never undefined: a default always gives a value.
  const mode: 'fast' | 'slow' = none.get('mode');
  expect(mode).toBe('fast');
  const given = parseArgs(['--mode', 'slow', '--count=7', '--loud=false'], spec).flags as unknown as ParsedFlags<typeof spec>;
  expect([given.get('mode'), given.has('mode'), given.get('count'), given.has('count')]).toEqual(['slow', true, 7, true]);
  // A bool given as false overrides its default, and still reads as not given.
  expect([given.get('loud'), given.has('loud')]).toEqual([false, false]);
  expect(() => parseArgs([], { n: { kind: 'int', default: 'many' } })).toThrow('default of --n: invalid value "many" for --n; expected an integer');
});

// @lat: [[tests/cli-core#Option parsing#Unknown and incomplete options]]
// @tg: verifies:: [[openspec:tg-cli#Option parsing#Unknown or incomplete option]] {level: unit}
it('rejects an undeclared option and a string option without a value, without running the command', async () => {
  const unknown = await parse('--colour', 'red');
  expect(unknown).toEqual({ code: 2, got: undefined, err: 'unknown option --colour\n' });
  const missing = await parse('--name');
  expect(missing).toEqual({ code: 2, got: undefined, err: 'option --name needs a value\n' });
  expect(parseArgs(['-z', '--name'], PARSING_FLAGS).errors).toEqual(['unknown option -z', 'option --name needs a value']);
});

// @lat: [[tests/cli-core#Option parsing#Integer values]]
// @tg: verifies:: [[openspec:tg-cli#Option parsing#Integer option]] {level: unit}
it('reads an int option as a number and rejects anything that is not an integer', async () => {
  expect((await parse('--limit', '5')).got?.flags).toEqual({ limit: 5 });
  expect((await parse('--limit=-3')).got?.flags).toEqual({ limit: -3 });
  for (const v of ['five', '3.5', '', '1e3']) {
    const r = await parse(`--limit=${v}`);
    expect(r.code, v).toBe(2);
    expect(r.err, v).toBe(`invalid value "${v}" for --limit; expected an integer\n`);
  }
});

// @lat: [[tests/cli-core#Option parsing#Choices]]
// @tg: verifies:: [[openspec:tg-cli#Option parsing#Option choices]] {level: unit}
it('accepts only the declared and hidden choices, and names only the declared ones', async () => {
  expect((await parse('--format', 'yaml')).got?.flags).toEqual({ format: 'yaml' });
  expect((await parse('--format', 'yml')).got?.flags).toEqual({ format: 'yml' });
  expect(await parse('--format', 'xml')).toEqual({ code: 2, got: undefined, err: 'invalid value "xml" for --format; expected one of json, yaml\n' });
});

// @lat: [[tests/cli-core#Option parsing#Choice-bool values]]
// @tg: verifies:: [[openspec:tg-cli#Option parsing#Choice-bool option]] {level: unit}
it('reads a choice-bool as its default choice alone, a choice or bool word after =, and not given otherwise', () => {
  const spec = flags({ json: { kind: 'choice-bool', choices: ['pretty', 'minify'], hiddenChoices: ['min'], defaultChoice: 'pretty' } });
  const got = (...argv: string[]) => {
    const p = parseArgs(argv, spec);
    const f = p.flags as unknown as ParsedFlags<typeof spec>;
    const value: 'pretty' | 'minify' | 'min' | undefined = f.get('json');
    // @ts-expect-error a choice-bool without a default may be undefined
    const always: string = f.get('json');
    void always;
    return { value, has: f.has('json'), errors: p.errors, positionals: p.positionals };
  };
  expect(got()).toEqual({ value: undefined, has: false, errors: [], positionals: [] });
  expect(got('--json', 'minify')).toEqual({ value: 'pretty', has: true, errors: [], positionals: ['minify'] });
  expect(got('--json=minify')).toEqual({ value: 'minify', has: true, errors: [], positionals: [] });
  expect(got('--json=min')).toEqual({ value: 'min', has: true, errors: [], positionals: [] });
  for (const word of ['true', 'on', 'yes', '1']) expect(got(`--json=${word}`), word).toEqual({ value: 'pretty', has: true, errors: [], positionals: [] });
  for (const word of ['false', 'off', 'no', '0']) expect(got('--json=minify', `--json=${word}`), word).toEqual({ value: undefined, has: false, errors: [], positionals: [] });
  expect(got('--json=yaml').errors).toEqual(['invalid value "yaml" for --json; expected one of pretty, minify']);
  // A choice wins over a bool word of the same spelling.
  const onOff = flags({ mode: { kind: 'choice-bool', choices: ['on', 'off', 'auto'], defaultChoice: 'auto' } });
  expect([parseArgs(['--mode=off'], onOff).flags.get('mode'), parseArgs(['--mode'], onOff).flags.get('mode')]).toEqual(['off', 'auto']);
  // A default applies when not given, and a false word turns it off.
  const withDefault = flags({ json: { kind: 'choice-bool', choices: ['pretty', 'minify'], defaultChoice: 'pretty', default: 'minify' } });
  const value: 'pretty' | 'minify' = (parseArgs([], withDefault).flags as unknown as ParsedFlags<typeof withDefault>).get('json');
  expect([value, parseArgs(['--json=false'], withDefault).flags.get('json')]).toEqual(['minify', undefined]);
  // `written` tells a choice spelled out after `=` from the default choice; the last occurrence counts.
  const written = (...argv: string[]) => parseArgs(argv, spec).flags.written('json');
  expect([written('--json=pretty'), written('--json=min'), written('--json'), written('--json=true'), written()]).toEqual([true, true, false, false, false]);
  expect([written('--json=minify', '--json'), written('--json', '--json=minify'), written('--json=minify', '--json=false')]).toEqual([false, true, false]);
});

// @lat: [[tests/cli-core#Option parsing#Choice declarations]]
it('refuses a choice option without choices, and choices on any other kind', () => {
  expect(() => parseArgs([], { json: { kind: 'choice-bool', defaultChoice: 'a' } })).toThrow("--json: kind 'choice-bool' needs choices");
  expect(() => parseArgs([], { json: { kind: 'choice-bool', choices: ['a'] } })).toThrow("--json: kind 'choice-bool' needs a defaultChoice");
  expect(() => parseArgs([], { json: { kind: 'choice-bool', choices: ['a'], defaultChoice: 'b' } })).toThrow('--json: defaultChoice "b" is not one of the choices');
  expect(() => parseArgs([], { json: { kind: 'choice-bool', choices: ['a'], defaultChoice: 'a', separator: ',' } })).toThrow("--json: kind 'choice-bool' takes no separator");
  expect(() => parseArgs([], { mode: { kind: 'choice', choices: ['a'], defaultChoice: 'a' } })).toThrow("--mode: defaultChoice needs kind 'choice-bool', not 'choice'");
  expect(() => parseArgs([], { mode: { kind: 'choice' } })).toThrow("--mode: kind 'choice' needs choices");
  expect(() => parseArgs([], { mode: { kind: 'choice', choices: [] } })).toThrow("--mode: kind 'choice' needs choices");
  expect(() => parseArgs([], { mode: { kind: 'string', choices: ['a'] } })).toThrow("--mode: choices need kind 'choice' or 'choice-bool', not 'string'");
  expect(() => parseArgs([], { mode: { kind: 'int', hiddenChoices: ['a'] } })).toThrow("--mode: choices need kind 'choice' or 'choice-bool', not 'int'");
});

// @lat: [[tests/cli-core#Option parsing#Separated values]]
// @tg: verifies:: [[openspec:tg-cli#Option parsing#Separated values]] {level: unit}
it('splits a separated option into trimmed parts and checks each one', async () => {
  expect((await parse('--agent', 'claude')).got?.flags).toEqual({ agent: ['claude'] });
  expect((await parse('--agent=claude, cursor')).got?.flags).toEqual({ agent: ['claude', 'cursor'] });
  expect(await parse('--agent', 'claude,vim,ed')).toEqual({
    code: 2,
    got: undefined,
    err: 'invalid value "vim" for --agent; expected one of claude, cursor\ninvalid value "ed" for --agent; expected one of claude, cursor\n',
  });
});

// @lat: [[tests/cli-core#Option parsing#Custom error messages]]
// @tg: verifies:: [[openspec:tg-cli#Option parsing#Custom error message]] {level: unit}
it("prints an option's own message for a rejected value, every message on its own line", async () => {
  expect(await parse('--level', 'mid', '--limit', 'x')).toEqual({
    code: 2,
    got: undefined,
    err: 'no level "mid"; try low or high\ninvalid value "x" for --limit; expected an integer\n',
  });
});

// @lat: [[tests/cli-core#Option parsing#Commands declared with command()]]
it('gives a command declared without args or flags empty ones, so help and dispatch work', async () => {
  expect(bare.args).toEqual([]);
  expect(bare.flags).toEqual({});
  const h = io(project());
  expect(await run(['help', 'bare'], h)).toBe(0);
  expect(h.outs.join('')).toContain('Usage: tg bare\n\ndeclares no arguments or options\n');
  expect(await run(['bare'], io(project()))).toBe(0);
});
