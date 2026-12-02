import { describe, expect, it } from 'vitest';
import type { FlagInfo } from '../src/args.mjs';
import type { Command } from '../src/cli.mjs';
import { argRows, commandHelpText, helpText } from '../src/help.mjs';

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
  it('lists the global options and the commands, padded to the longest name', () => {
    const text = helpText([command('check'), command('reindexing'), command('mcp')], GLOBALS);
    expect(text).toBe(
      [
        'tg: map, check and query docs and code as a typed graph',
        '',
        'Usage: tg [options] <command> [args]',
        '',
        'Options:',
        '  --dir <path>  project root',
        '  --json        machine-readable output',
        '  -h, --help    show help',
        '',
        'Commands:',
        '  check       check things',
        '  reindexing  reindexing things',
        '  mcp         mcp things',
        '',
        'Run tg help <command> or tg <command> --help for its options.',
        '',
      ].join('\n'),
    );
  });

  it('pads short command names to eight characters', () => {
    const text = helpText([command('ab'), command('c')], GLOBALS);
    expect(text).toContain('\n  ab        ab things\n  c         c things\n');
  });
});

describe('commandHelpText', () => {
  // @lat: [[tests/cli-core#Help#Command help layout]]
  it('aligns the command options and the global options in one column', () => {
    const cmd = command('export', {
      usage: 'export <out> [--templates-folder T]',
      flags: {
        'templates-folder': { kind: 'string', default: 'Templates', description: 'template notes' },
        force: { kind: 'bool', description: 'overwrite' },
      },
    });
    expect(commandHelpText(cmd, GLOBALS)).toBe(
      [
        'tg export: export things',
        '',
        'Usage: tg export <out> [--templates-folder T]',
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

  it('leaves out the Options section and falls back to the name as usage', () => {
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
  it('labels aliases short first and string values by bare default, <placeholder> or <value>', () => {
    const quiet: FlagInfo = { kind: 'bool', description: 'say less' };
    const cmd = command('probe', {
      flags: {
        limit: { kind: 'string', default: '5', placeholder: 'n', description: 'default wins' },
        out: { kind: 'string', placeholder: 'file', description: 'placeholder' },
        raw: { kind: 'string', description: 'no name' },
        bare: { kind: 'string' },
        quiet,
        q: quiet,
      },
    });
    const options = commandHelpText(cmd, {}).split('Options:\n')[1]!.trimEnd();
    expect(options).toBe(
      [
        '  --limit 5       default wins',
        '  --out <file>    placeholder',
        '  --raw <value>   no name',
        '  --bare <value>',
        '  -q, --quiet     say less',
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
    });
    expect(commandHelpText(cmd, { json: GLOBALS.json! }, ['schema', 'export'])).toBe(
      [
        'tg schema export: write SHACL',
        '',
        'Usage: tg schema export',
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
      ]),
    ).toEqual([
      { label: '<query...>', description: 'words' },
      { label: '[dir]', description: 'folder (default: .)' },
      { label: '<out.ttl>', description: '' },
      { label: '[capability...]', description: '' },
      { label: '[root]', description: '(default: .)' },
    ]);
  });
});
