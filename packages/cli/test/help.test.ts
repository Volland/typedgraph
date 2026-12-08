import { describe, expect, it } from 'vitest';
import type { Command, FlagInfo } from '../src/cli.mjs';
import { argRows, commandHelpText, helpText, LINE_WIDTH, MAX_LABEL_WIDTH, optionLines, usageLines, wrap } from '../src/cli/help.mjs';

const HELP: FlagInfo = { kind: 'bool', description: 'show help' };

// Declared long name first, so the test sees short names sorted to the front.
const GLOBALS: Record<string, FlagInfo> = {
  dir: { kind: 'string', placeholder: 'path', description: 'project root' },
  json: { kind: 'bool', description: 'machine-readable output' },
  help: HELP,
  h: HELP,
};

function command(name: string, extra: Partial<Command> = {}): Command {
  return { name, summary: `${name} things`, run: () => 0, ...extra };
}

describe('helpText', () => {
  // @lat: [[tests/cli-core#Help#Main help layout]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#One column in the general usage]] {level: unit}
  it('lists the global options and the commands with their descriptions in one column, padded to the longest label', () => {
    const text = helpText([command('check'), command('reindexing-all'), command('mcp')], GLOBALS);
    expect(text).toBe(
      [
        'tg: map, check and query docs and code as a typed graph',
        '',
        'Usage: tg [options] <command> [args]',
        '',
        'Options:',
        '  --dir <path>    project root',
        '  --json          machine-readable output',
        '  -h, --help      show help',
        '',
        'Commands:',
        '  check           check things',
        '  reindexing-all  reindexing-all things',
        '  mcp             mcp things',
        '',
        'Run tg help <command> or tg <command> --help for its options.',
        '',
      ].join('\n'),
    );
  });

  it('aligns the commands with a wider option label, and pads short labels to eight characters', () => {
    expect(helpText([command('ab'), command('c')], GLOBALS)).toContain('\n  ab            ab things\n  c             c things\n');
    const short = helpText([command('ab'), command('c')], { json: GLOBALS.json! });
    expect(short).toContain('\n  --json    machine-readable output\n');
    expect(short).toContain('\n  ab        ab things\n  c         c things\n');
  });

  // @lat: [[tests/cli-core#Help#Wrapped command summaries]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Wrapped command summaries]] {level: unit}
  it('wraps command summaries at the line width, continued under the summary column', () => {
    const summary = 'Find the things a project declares, then check each of them against the schema notes it names';
    const text = helpText([command('check', { summary }), command('ab')], GLOBALS);
    // The column is as wide as --dir <path>, the widest global option label.
    const indent = ' '.repeat(16);
    expect(text).toContain(
      ['Commands:', '  check         Find the things a project declares, then check each of them', `${indent}against the schema notes it names`, '  ab            ab things', ''].join('\n'),
    );
    for (const line of text.split('\n')) expect(line.length).toBeLessThanOrEqual(LINE_WIDTH);
  });

  // @lat: [[tests/cli-core#Help#Deprecated options]]
  it('lists deprecated global options in a section of their own, in the same column', () => {
    const text = helpText([command('check')], { ...GLOBALS, 'old-flag': { kind: 'bool', deprecated: true, description: 'same as --json' } });
    expect(text).toContain(
      ['Options:', '  --dir <path>  project root', '  --json        machine-readable output', '  -h, --help    show help', '', 'Deprecated options:', '  --old-flag    same as --json', '', 'Commands:'].join('\n'),
    );
  });
});

describe('commandHelpText', () => {
  // @lat: [[tests/cli-core#Help#Command help layout]]
  it('aligns the command options and the global options in one column', () => {
    const cmd = command('export', {
      flags: {
        'templates-folder': { kind: 'string', default: 'Templates', description: 'template notes' },
        force: { kind: 'bool', description: 'overwrite' },
      },
    });
    expect(commandHelpText(cmd, GLOBALS)).toBe(
      [
        'tg export: export things',
        '',
        'Usage: tg export [--templates-folder Templates] [--force]',
        '',
        'Options:',
        '  --templates-folder Templates  template notes',
        '  --force                       overwrite',
        '',
        'Global options:',
        '  --dir <path>                  project root',
        '  --json                        machine-readable output',
        '  -h, --help                    show help',
        '',
      ].join('\n'),
    );
  });

  it('leaves out the Options section, and the usage is the bare name', () => {
    expect(commandHelpText(command('check'), GLOBALS)).toBe(
      [
        'tg check: check things',
        '',
        'Usage: tg check',
        '',
        'Global options:',
        '  --dir <path>  project root',
        '  --json        machine-readable output',
        '  -h, --help    show help',
        '',
      ].join('\n'),
    );
  });

  // @lat: [[tests/cli-core#Help#Option labels]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Option values in help]] {level: unit}
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Option aliases in help]] {level: unit}
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Option without a description]] {level: unit}
  it('labels aliases short first and string values by a raw placeholder, <placeholder>, bare choices, bare default or <value>', () => {
    const quiet: FlagInfo = { kind: 'bool', description: 'say less' };
    const cmd = command('probe', {
      flags: {
        limit: { kind: 'string', default: '5', placeholder: 'n', description: 'placeholder over default' },
        level: { kind: 'choice', default: 'low', choices: ['low', 'high'], description: 'choices over default' },
        size: { kind: 'string', default: '5', description: 'default' },
        out: { kind: 'string', placeholder: 'file', description: 'placeholder' },
        mode: { kind: 'choice', choices: ['fast', 'full'], description: 'choices' },
        parts: { kind: 'choice', choices: ['a', 'b'], separator: ',', description: 'list' },
        named: { kind: 'choice', placeholder: 'how', choices: ['a', 'b'], description: 'placeholder wins' },
        folder: { kind: 'string', placeholderRaw: 'Types', placeholder: 'dir', default: 'x', description: 'raw placeholder wins' },
        raw: { kind: 'string', description: 'no name' },
        bare: { kind: 'string' },
        quiet,
        q: quiet,
      },
    });
    const options = commandHelpText(cmd, {}).split('Options:\n')[1]!.trimEnd();
    expect(options).toBe(
      [
        '  --limit <n>        placeholder over default',
        '  --level low|high   choices over default',
        '  --size 5           default',
        '  --out <file>       placeholder',
        '  --mode fast|full   choices',
        '  --parts a|b[,...]  list',
        '  --named <how>      placeholder wins',
        '  --folder Types     raw placeholder wins',
        '  --raw <value>      no name',
        '  --bare <value>',
        '  -q, --quiet        say less',
      ].join('\n'),
    );
  });

  // @lat: [[tests/cli-core#Help#Overridden global options]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Overridden global option]] {level: unit}
  it('lists a global option the command overrides only among its own options', () => {
    const cmd = command('validate', { flags: { json: { kind: 'bool', description: 'findings as JSON' } } });
    const text = commandHelpText(cmd, GLOBALS);
    expect(text).toContain('Options:\n  --json        findings as JSON\n');
    expect(text).not.toContain('machine-readable output');
    expect(text).toContain('Global options:\n  --dir <path>  project root\n  -h, --help    show help\n');
  });

  // @lat: [[tests/cli-core#Help#Sub-commands in help]]
  it('lists sub-commands, arguments and options in one column under the whole path', () => {
    const cmd = command('export', {
      summary: 'write SHACL',
      args: [{ name: 'out', kind: 'string', placeholder: 'out.ttl', required: true, description: 'file to write' }],
      flags: { base: { kind: 'string', placeholder: 'iri', description: 'base IRI' } },
      subCommands: { now: command('now') },
      runsAlone: true,
    });
    expect(commandHelpText(cmd, { json: GLOBALS.json! }, ['schema', 'export'])).toBe(
      [
        'tg schema export: write SHACL',
        '',
        'Usage: tg schema export <out.ttl> [--base <iri>]',
        '       tg schema export now',
        '',
        'Commands:',
        '  now           now things',
        '',
        'Arguments:',
        '  <out.ttl>     file to write',
        '',
        'Options:',
        '  --base <iri>  base IRI',
        '',
        'Global options:',
        '  --json        machine-readable output',
        '',
      ].join('\n'),
    );
  });
});

describe('deprecated options', () => {
  // @lat: [[tests/cli-core#Help#Deprecated options]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Deprecated options in help]] {level: unit}
  it('lists the command\'s after its options and deprecated global ones after the global options, and leaves them out of the usage', () => {
    const cmd = command('init', {
      flags: {
        'dry-run': { kind: 'bool', description: 'write nothing' },
        write: { kind: 'bool', deprecated: true, description: 'no effect' },
        'no-ontology': { kind: 'bool', deprecated: true, description: 'same as --skip ontology' },
      },
    });
    expect(commandHelpText(cmd, { json: GLOBALS.json!, legacy: { kind: 'string', deprecated: true, description: 'old global' } })).toBe(
      [
        'tg init: init things',
        '',
        'Usage: tg init [--dry-run]',
        '',
        'Options:',
        '  --dry-run         write nothing',
        '',
        'Deprecated options:',
        '  --write           no effect',
        '  --no-ontology     same as --skip ontology',
        '',
        'Global options:',
        '  --json            machine-readable output',
        '',
        'Deprecated global options:',
        '  --legacy <value>  old global',
        '',
      ].join('\n'),
    );
    expect(usageLines(cmd)).toEqual(['tg init [--dry-run]']);
  });
});

describe('argRows', () => {
  // @lat: [[tests/cli-core#Help#Argument labels]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Argument labels in help]] {level: unit}
  it('labels required, optional, placeholder, variadic and defaulted arguments', () => {
    expect(
      argRows([
        { name: 'query', kind: 'string', required: true, variadic: true, description: 'words' },
        { name: 'dir', kind: 'string', default: '.', description: 'folder' },
        { name: 'out', kind: 'string', placeholder: 'out.ttl', required: true },
        { name: 'capability', kind: 'string', variadic: true },
        { name: 'root', kind: 'string', default: '.' },
        { name: 'scope', kind: 'choice', choices: ['md', 'index'] },
        { name: 'ids', kind: 'string', separator: ',', required: true },
        { name: 'format', kind: 'choice', choices: ['json', 'yaml'], required: true },
        { name: 'tags', kind: 'choice', choices: ['x', 'y'], separator: ',' },
        { name: 'path', kind: 'string', placeholderRaw: 'a/b', placeholder: 'p', required: true },
        { name: 'where', kind: 'string', placeholderRaw: '.' },
      ]),
    ).toEqual([
      { label: '<query...>', description: 'words' },
      { label: '[dir]', description: 'folder (default: .)' },
      { label: '<out.ttl>', description: '' },
      { label: '[capability...]', description: '' },
      { label: '[root]', description: '(default: .)' },
      { label: '[md|index]', description: '' },
      { label: '<ids[,...]>', description: '' },
      { label: 'json|yaml', description: '' },
      { label: '[x|y[,...]]', description: '' },
      { label: 'a/b', description: '' },
      { label: '[.]', description: '' },
    ]);
  });
});

describe('usageLines', () => {
  // @lat: [[tests/cli-core#Help#Generated usage]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Usage from declarations]] {level: unit}
  it('writes the path, the arguments and every option, brackets for what is optional', () => {
    const quiet: FlagInfo = { kind: 'bool' };
    const cmd = command('search', {
      args: [{ name: 'query', kind: 'string', required: true, variadic: true }],
      flags: {
        limit: { kind: 'string', default: '5' },
        scope: { kind: 'string', placeholder: 'md|code', required: true },
        raw: { kind: 'string' },
        mode: { kind: 'choice', choices: ['fast', 'full'] },
        quiet,
        q: quiet,
      },
    });
    expect(usageLines(cmd)).toEqual(['tg search <query...> [--limit 5] --scope <md|code> [--raw <value>] [--mode fast|full] [-q|--quiet]']);
  });

  // @lat: [[tests/cli-core#Help#Optional bool labels]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Optional bool in help]] {level: unit}
  it('labels an optional-bool --[no-]name, in usage and in the option table, with a short alias unchanged', () => {
    const color: FlagInfo = { kind: 'optional-bool', description: 'colour the output' };
    const cmd = command('paint', { flags: { 'my-flag': { kind: 'optional-bool' }, color, c: color } });
    expect(usageLines(cmd)).toEqual(['tg paint [--[no-]my-flag] [-c|--[no-]color]']);
    expect(commandHelpText(cmd, {}).split('Options:\n')[1]!.trimEnd()).toBe(['  --[no-]my-flag', '  -c, --[no-]color  colour the output'].join('\n'));
  });

  // @lat: [[tests/cli-core#Help#Generated usage]]
  it('gives each sub-command a line, and the parent one only when it runs alone', () => {
    const leaf = (name: string, extra: Partial<Command> = {}) => command(name, extra);
    const hook = command('hook', {
      subCommands: {
        claude: leaf('claude', { subCommands: { Stop: leaf('Stop'), Start: leaf('Start') } }),
        cursor: leaf('cursor', { args: [{ name: 'event', kind: 'string', required: true }] }),
      },
    });
    expect(usageLines(hook)).toEqual(['tg hook claude Stop', 'tg hook claude Start', 'tg hook cursor <event>']);
    const check = command('check', { runsAlone: true, subCommands: { md: leaf('md') } });
    expect(usageLines(check)).toEqual(['tg check', 'tg check md']);
    expect(usageLines(check.subCommands!.md!, ['check', 'md'])).toEqual(['tg check md']);
  });
});

describe('optionLines', () => {
  // @lat: [[tests/cli-core#Help#Wrapped descriptions]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Wrapped option help]] {level: unit}
  it('wraps descriptions under their column and puts a too-wide label on a line of its own', () => {
    const long = `--${'x'.repeat(MAX_LABEL_WIDTH)}`;
    const lines = optionLines([
      { label: '--option <dir>', description: 'Description, with some wrapping if necessary. '.repeat(3).trim() },
      { label: long, description: 'Description for the very long option.' },
      { label: '--bare', description: '' },
    ]);
    const indent = ' '.repeat(2 + '--option <dir>'.length + 2);
    expect(lines).toEqual([
      '  --option <dir>  Description, with some wrapping if necessary. Description,',
      `${indent}with some wrapping if necessary. Description, with some`,
      `${indent}wrapping if necessary.`,
      `  ${long}`,
      `${indent}Description for the very long option.`,
      '  --bare',
    ]);
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(LINE_WIDTH);
  });

  it('sizes the column by the labels that fit, not by a too-wide one', () => {
    const lines = optionLines([
      { label: '-a', description: 'short' },
      { label: '-'.repeat(MAX_LABEL_WIDTH + 1), description: 'long' },
    ]);
    expect(lines[0]).toBe('  -a  short');
    expect(lines[2]).toBe('      long');
  });
});

describe('wrap', () => {
  it('breaks at spaces and keeps an over-long word on a line of its own', () => {
    expect(wrap('aa bb cc', 5)).toEqual(['aa bb', 'cc']);
    expect(wrap('a verylongword b', 4)).toEqual(['a', 'verylongword', 'b']);
    expect(wrap('', 10)).toEqual([]);
  });
});
