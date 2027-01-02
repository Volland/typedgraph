import { stripVTControlCharacters } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { helpTopics, resolveHelpLink, run, type Command, type FlagInfo, type HelpTopicLink } from '../src/cli.mjs';
import { aliasLines, argRows, commandHelpText, seeAlsoRows, exitCodeRows, helpText, LINE_WIDTH, topicHelpText, topicText, MAX_LABEL_WIDTH, optionLines, ROW_INDENT, usageLines, usageText, wrap, wrapStyled } from '../src/cli/help.mjs';
import { CommandRegistry, globalRegistry } from '../src/cli/registry.mjs';
import { globalAliasClashes, nameClashes, topicClashes } from './support/name-clashes.js';
import { parts, plain, st } from '../src/cli/styling.mjs';
import { EXIT_ERROR, EXIT_OK, GLOBAL_FLAGS } from '../src/cli.mjs';
import { createFormatter, EMPTY_STYLE_OPTIONS, setMockTheme, type StyleOptions } from '../src/colors.mjs';
import '../src/commands/index.mjs';

const HELP: FlagInfo = { kind: 'bool', description: 'show help' };

// Declared long name first, so the test sees short names sorted to the front.
const GLOBALS: Record<string, FlagInfo> = {
  dir: { kind: 'string', placeholder: 'path', description: 'project root' },
  json: { kind: 'bool', description: 'machine-readable output' },
  help: HELP,
  h: HELP,
};

function command(name: string, extra: Partial<Command> = {}): Command {
  // A command with sub-commands has no run of its own: its main command is subCommands[''].
  return { name, summary: `${name} things`, ...(extra.subCommands || extra.help ? {} : { run: () => 0 }), ...extra };
}

/** A help topic: a command with a help text instead of a run. */
function topic(name: string, extra: Partial<Command> = {}): Command {
  return command(name, { summary: `about ${name}`, help: () => `${name} text\n`, ...extra });
}

describe('help topics', () => {
  // @lat: [[tests/cli-core#Help#Topics in the overview]]
  // @tg: verifies:: [[openspec:tg-cli#Help topics#Topics in the overview]] {level: unit}
  it('lists topics after the commands and the line about tg help <command>, in one column, sorted, then the line about tg help <topic>', () => {
    const text = helpText([command('check')], GLOBALS, undefined, [topic('settings'), topic('codes')]);
    expect(text.split('Commands:\n')[1]).toBe(
      [
        '   check         check things',
        '',
        'Run tg help <command> or tg <command> --help for its options.',
        '',
        'Additional help topics:',
        '   codes         about codes',
        '   settings      about settings',
        '',
        'Run tg help <topic> to show one of the additional help topics.',
        '',
      ].join('\n'),
    );
    const none = helpText([command('check')], GLOBALS);
    expect(none).not.toContain('Additional help topics:');
    expect(none).not.toContain('<topic>');
  });

  // @lat: [[tests/cli-core#Help#Topics in the help of help]]
  // @tg: verifies:: [[openspec:tg-cli#Help topics#Topics in the help of help]] {level: unit}
  it('lists the topics among sub-commands as topics, without usage lines, and not the lone main command', () => {
    const cmd = command('help', {
      subCommands: { '': command('', { args: [{ name: 'command', kind: 'string', variadic: true, description: 'what to describe' }] }), codes: topic('codes') },
    });
    expect(usageText(cmd, ['help'])).toBe('tg help [<command...>]');
    const text = commandHelpText(cmd, {}, ['help']);
    expect(text).not.toContain('Subcommands:');
    expect(text).toContain('Additional help topics:\n   codes           about codes\n');
    const mixed = command('ontology', { subCommands: { '': command('', { summary: 'list' }), check: command('check'), terms: topic('terms') } });
    expect(commandHelpText(mixed, {}, ['ontology'])).toContain('Subcommands:\n   ontology        list\n   ontology check  check things\n\nAdditional help topics:\n   terms           about terms\n');
  });

  it('lays out a topic as its summary, then its sections in one column', () => {
    expect(topicText('All about codes.', [['Codes', [{ label: 'a', description: 'first' }, { label: 'bbb', description: 'third' }]]])).toBe(
      'All about codes.\n\nCodes:\n   a    first\n   bbb  third\n',
    );
  });

  it('refuses a topic that also runs or has sub-commands', async () => {
    const { command: declare } = await import('../src/cli/command.mjs');
    expect(() => declare({ name: 'x', summary: 's', help: () => '', run: () => 0 })).toThrow(/help topic "x"/);
  });
});

describe('helpText', () => {
  // @lat: [[tests/cli-core#Help#Main help layout]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#One column in the general usage]] {level: unit}
  it('lists the global options and the commands, sorted by name, with their descriptions in one column, padded to the longest label', () => {
    const text = helpText([command('check'), command('reindexing-all'), command('mcp')], GLOBALS);
    expect(text).toBe(
      [
        'Usage: tg [<options>] <command> [<args>]',
        '',
        'map, check and query docs and code as a typed graph',
        '',
        'Options:',
        '   --dir <path>    project root',
        '   --json          machine-readable output',
        '   -h, --help      show help',
        '',
        'Commands:',
        '   check           check things',
        '   mcp             mcp things',
        '   reindexing-all  reindexing-all things',
        '',
        'Run tg help <command> or tg <command> --help for its options.',
        '',
      ].join('\n'),
    );
  });

  it('aligns the commands with a wider option label, and pads short labels to eight characters', () => {
    expect(helpText([command('ab'), command('c')], GLOBALS)).toContain('\n   ab            ab things\n   c             c things\n');
    const short = helpText([command('ab'), command('c')], { json: GLOBALS.json! });
    expect(short).toContain('\n   --json    machine-readable output\n');
    expect(short).toContain('\n   ab        ab things\n   c         c things\n');
  });

  // @lat: [[tests/cli-core#Help#Wrapped command summaries]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Wrapped command summaries]] {level: unit}
  it('wraps command summaries at the line width, continued under the summary column', () => {
    const summary = 'Find the things a project declares, then check each of them against the schema notes it names';
    const text = helpText([command('check', { summary }), command('ab')], GLOBALS);
    // The column is as wide as --dir <path>, the widest global option label.
    const indent = ' '.repeat(17);
    expect(text).toContain(
      ['Commands:', '   ab            ab things', '   check         Find the things a project declares, then check each of them', `${indent}against the schema notes it names`, ''].join('\n'),
    );
    for (const line of text.split('\n')) expect(line.length).toBeLessThanOrEqual(LINE_WIDTH);
  });

  // @lat: [[tests/cli-core#Help#Wrapped summary line]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Wrapped summary below the usage]] {level: unit}
  it('wraps the summary below the usage lines at the line width, from the first column', () => {
    const summary = 'List the types and edge types of the project ontology (Types/ or the configured schema folder), or check written typed edges against it';
    const text = commandHelpText(command('ontology', { summary }), {});
    expect(text).toBe(
      [
        'Usage: tg ontology',
        '',
        'List the types and edge types of the project ontology (Types/ or the configured',
        'schema folder), or check written typed edges against it',
        '',
      ].join('\n'),
    );
    for (const line of text.split('\n')) expect(line.length).toBeLessThanOrEqual(LINE_WIDTH);
  });

  // @lat: [[tests/cli-core#Help#Command description]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Description below the summary]] {level: unit}
  it('prints the description as a wrapped paragraph between the summary and the sections, and leaves it out of command lists', () => {
    const description = 'Reads every note below the folder and compares its types, properties and edges with the ones the schema notes declare.';
    const check = command('check', { description, flags: { limit: { kind: 'int', placeholder: 'n', description: 'results' } } });
    expect(commandHelpText(check, {})).toBe(
      [
        'Usage: tg check [--limit <n>]',
        '',
        'check things',
        '',
        'Reads every note below the folder and compares its types, properties and edges',
        'with the ones the schema notes declare.',
        '',
        'Options:',
        '   --limit <n>  results',
        '',
      ].join('\n'),
    );
    expect(helpText([check], {})).not.toContain('Reads every note');
    const parent = (main: object) => command('ontology', { description: 'Of the parent.', subCommands: { '': command('', main), check } });
    expect(commandHelpText(parent({}), {})).toContain('\n\nOf the parent.\n\n');
    expect(commandHelpText(parent({ description: 'Of the main command.' }), {})).not.toContain('Of the parent.');
  });

  // @lat: [[tests/cli-core#Help#Command groups]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Command groups in help]] {level: unit}
  it('lists grouped commands after the ungrouped ones, a section per group headed by its summary in ALL_GROUPS order, commands sorted by name', () => {
    const text = helpText(
      [
        command('trace', { group: 'Traceability' }),
        command('init'),
        command('search', { group: 'Search and read' }),
        command('impact', { group: 'Traceability' }),
        command('help'),
        command('refs', { group: 'Search and read' }),
      ],
      { json: GLOBALS.json! },
    );
    expect(text).toContain(
      [
        'Options:',
        '   --json    machine-readable output',
        '',
        'Commands:',
        '   help      help things',
        '   init      init things',
        '',
        'Search and read the graph:',
        '   refs      refs things',
        '   search    search things',
        '',
        'Trace between code and requirements:',
        '   impact    impact things',
        '   trace     trace things',
        '',
        'Run tg help',
      ].join('\n'),
    );
  });

  // @lat: [[tests/cli-core#Help#Unlisted command group]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Unlisted command group]] {level: unit}
  it('lists a group missing from ALL_GROUPS under its own name, right after the ungrouped commands, such groups sorted by name', () => {
    const text = helpText(
      [command('trace', { group: 'Traceability' }), command('zap', { group: 'Zeta' }), command('init'), command('cut', { group: 'Alpha' })],
      { json: GLOBALS.json! },
    );
    const headings = text.split('\n').filter((l) => /^[A-Z].*:$/.test(l));
    expect(headings.slice(headings.indexOf('Commands:'))).toEqual(['Commands:', 'Alpha:', 'Zeta:', 'Trace between code and requirements:']);
  });

  it('leaves out the Commands section when every command has a group', () => {
    const text = helpText([command('search', { group: 'Search' })], { json: GLOBALS.json! });
    expect(text).not.toContain('Commands:');
    expect(text).toContain('\nSearch:\n   search    search things\n\n');
  });

  // @lat: [[tests/cli-core#Help#Deprecated options]]
  it('lists deprecated global options in a section of their own, in the same column', () => {
    const text = helpText([command('check')], { ...GLOBALS, 'old-flag': { kind: 'bool', deprecated: true, description: 'same as --json' } });
    expect(text).toContain(
      ['Options:', '   --dir <path>  project root', '   --json        machine-readable output', '   -h, --help    show help', '', 'Deprecated options:', '   --old-flag    same as --json', '', 'Commands:'].join('\n'),
    );
  });
});

describe('commandHelpText', () => {
  // @lat: [[tests/cli-core#Help#Command help layout]]
  it('aligns the command options and the global options in one column', () => {
    const cmd = command('export', {
      flags: {
        'schema-folder': { kind: 'string', default: 'Types', description: 'schema notes' },
        force: { kind: 'bool', description: 'overwrite' },
      },
    });
    expect(commandHelpText(cmd, GLOBALS)).toBe(
      [
        'Usage: tg export [--schema-folder Types] [--force]',
        '',
        'export things',
        '',
        'Options:',
        '   --schema-folder Types  schema notes',
        '   --force                overwrite',
        '',
        'Global options:',
        '   --dir <path>           project root',
        '   --json                 machine-readable output',
        '   -h, --help             show help',
        '',
      ].join('\n'),
    );
  });

  it('leaves out the Options section, and the usage is the bare name', () => {
    expect(commandHelpText(command('check'), GLOBALS)).toBe(
      [
        'Usage: tg check',
        '',
        'check things',
        '',
        'Global options:',
        '   --dir <path>  project root',
        '   --json        machine-readable output',
        '   -h, --help    show help',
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
        '   --limit <n>        placeholder over default',
        '   --level low|high   choices over default',
        '   --size 5           default',
        '   --out <file>       placeholder',
        '   --mode fast|full   choices',
        '   --parts a|b[,...]  list',
        '   --named <how>      placeholder wins',
        '   --folder Types     raw placeholder wins',
        '   --raw <value>      no name',
        '   --bare <value>',
        '   -q, --quiet        say less',
      ].join('\n'),
    );
  });

  // @lat: [[tests/cli-core#Help#Overridden global options]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Overridden global option]] {level: unit}
  it('lists a global option the command overrides only among its own options', () => {
    const cmd = command('validate', { flags: { json: { kind: 'bool', description: 'findings as JSON' } } });
    const text = commandHelpText(cmd, GLOBALS);
    expect(text).toContain('Options:\n   --json        findings as JSON\n');
    expect(text).not.toContain('machine-readable output');
    expect(text).toContain('Global options:\n   --dir <path>  project root\n   -h, --help    show help\n');
  });

  // @lat: [[tests/cli-core#Help#Sub-commands in help]]
  it('lists sub-commands, arguments and options in one column under the whole path', () => {
    const cmd = command('export', {
      summary: 'write SHACL',
      subCommands: {
        now: command('now'),
        // Declared after `now`, listed before it.
        '': command('', {
          summary: 'write the shapes',
          args: [{ name: 'out', kind: 'string', placeholder: 'out.ttl', required: true, description: 'file to write' }],
          flags: { base: { kind: 'string', placeholder: 'iri', description: 'base IRI' } },
        }),
      },
    });
    expect(commandHelpText(cmd, { json: GLOBALS.json! }, ['schema', 'export'])).toBe(
      [
        'Usage: tg schema export <out.ttl> [--base <iri>]',
        '       tg schema export now',
        '',
        'write SHACL',
        '',
        'Subcommands:',
        '   schema export      write the shapes',
        '   schema export now  now things',
        '',
        'Arguments:',
        '   <out.ttl>          file to write',
        '',
        'Options:',
        '   --base <iri>       base IRI',
        '',
        'Global options:',
        '   --json             machine-readable output',
        '',
      ].join('\n'),
    );
  });

  // @lat: [[tests/cli-core#Help#Command groups]]
  it('lists grouped sub-commands in a section per group, sorted by name, the sub-commands in declared order', () => {
    const cmd = command('hook', {
      subCommands: {
        zeta: command('zeta', { group: 'Later' }),
        stop: command('stop'),
        alpha: command('alpha', { group: 'Later' }),
        start: command('start', { group: 'Agents' }),
      },
    });
    expect(commandHelpText(cmd, {})).toBe(
      [
        'Usage: tg hook zeta',
        '       tg hook stop',
        '       tg hook alpha',
        '       tg hook start',
        '',
        'hook things',
        '',
        'Subcommands:',
        '   hook stop   stop things',
        '',
        'Agents:',
        '   hook start  start things',
        '',
        'Later:',
        '   hook zeta   zeta things',
        '   hook alpha  alpha things',
        '',
      ].join('\n'),
    );
  });
});

describe('aliases', () => {
  // @lat: [[tests/cli-core#Help#Aliases]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Aliases in help]] {level: unit}
  it('lists aliases by their full path right after the usage, separated by ", ", and nothing without them', () => {
    const cmd = command('locate', { aliases: ['ls', 'find-a-section-by-its-name'], flags: { all: { kind: 'bool', description: 'every match' } } });
    expect(commandHelpText(cmd, {})).toBe(
      ['Usage: tg locate [--all]', 'Aliases: tg ls, tg find-a-section-by-its-name', '', 'locate things', '', 'Options:', '   --all  every match', ''].join('\n'),
    );
    expect(aliasLines(['ls', 'l'])).toEqual(['Aliases: ls, l']);
    const sub = command('check', { aliases: ['c'] });
    expect(commandHelpText(sub, {}, ['ontology', 'check'])).toContain('\nAliases: tg ontology c\n');
    expect(commandHelpText(command('plain'), {})).not.toContain('Aliases:');
  });

  // @lat: [[tests/cli-core#Help#Aliases wrap]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Aliases wrap]] {level: unit}
  it('wraps the aliases at 80 columns between aliases, continuing under the first one', () => {
    const aliases = ['v', 'test', 'abc', 'def', 'ghi', 'jkakdlfjasdflsdajflaskdfjlasdjf', 'alkdjflasdjf', 'even', 'more', 'aliases'];
    expect(aliasLines(aliases)).toEqual([
      'Aliases: v, test, abc, def, ghi, jkakdlfjasdflsdajflaskdfjlasdjf, alkdjflasdjf,',
      '         even, more, aliases',
    ]);
    const long = 'x'.repeat(LINE_WIDTH);
    expect(aliasLines(['a', long, 'b'])).toEqual(['Aliases: a,', `         ${long},`, '         b']);
  });
});

describe('alias clashes', () => {
  // The utilities are checked against every kind of clash in name-clashes.test.ts.
  const registered = () => globalRegistry.commands().map((c) => [c.name, c] as const);

  // @lat: [[tests/cli-core#Sub-command dispatch#Unique names and aliases]]
  // @tg: verifies:: [[openspec:tg-cli#Sub-command dispatch#Unique names and aliases]] {level: unit}
  it('finds no name or alias claimed twice among the registered commands, at any level', () => {
    expect(nameClashes(registered())).toEqual([]);
  });

  it('refuses to register a second command of a registered name, but accepts the same command again', () => {
    const first: Command = { name: 'dup', summary: 'first', run: () => 0 };
    const registry = new CommandRegistry().register(first);
    expect(() => registry.register(first)).not.toThrow();
    expect(() => registry.register({ ...first, summary: 'second' })).toThrow('command "dup" is already registered');
    expect(() => new CommandRegistry().register(first, { ...first })).toThrow('command "dup" is already registered');
    expect(registry.commands()).toEqual([first]);
  });

  it('finds no global alias that repeats a top-level name, alias or another global alias', () => {
    expect(globalAliasClashes(registered())).toEqual([]);
  });

  it('finds no help topic named like a top-level command, alias or global alias', () => {
    // `tg help <word>` looks up commands and global aliases before topics, so such a topic would never show.
    expect(topicClashes(registered(), helpTopics())).toEqual([]);
  });
});

describe('exit codes', () => {
  // @lat: [[tests/cli-core#Help#Exit codes]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Exit codes in help]] {level: unit}
  it('lists declared exit codes last, in ascending order, in the one column, and none when none are declared', () => {
    const codes = { 2: 'usage error', 0: 'all checks passed', 1: 'findings' };
    const text = commandHelpText(command('check', { flags: { strict: { kind: 'bool', description: 'fail on warnings' } }, exitCodes: codes }), GLOBALS);
    expect(text.split('Global options:\n')[1]!.trimEnd()).toBe(
      [
        '   --dir <path>  project root',
        '   --json        machine-readable output',
        '   -h, --help    show help',
        '',
        'Exit codes:',
        '   0             all checks passed',
        '   1             findings',
        '   2             usage error',
      ].join('\n'),
    );
    expect(commandHelpText(command('plain'), GLOBALS)).not.toContain('Exit codes:');
    expect(exitCodeRows({ 10: 'ten', 9: 'nine' }).map((r) => r.pieces)).toEqual([[['cliEnum', '9']], [['cliEnum', '10']]]);
  });

  // @lat: [[tests/cli-core#Help#Declared exit codes]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Every command declares its exit codes]] {level: unit}
  it('declares exit codes, 0 and 2 among them, on every command that runs', () => {
    const missing: string[] = [];
    const walk = (c: Command, path: string[]): void => {
      if (c.run && !(c.exitCodes && EXIT_OK in c.exitCodes && EXIT_ERROR in c.exitCodes)) missing.push(path.join(' ') || '(main)');
      for (const [name, sub] of Object.entries(c.subCommands ?? {})) walk(sub, name ? [...path, name] : [...path, '(main)']);
    };
    for (const c of globalRegistry.commands()) walk(c, [c.name]);
    expect(missing).toEqual([]);
  });

  // @lat: [[tests/cli-core#Help#Exit codes]]
  it("shows a main command's exit codes as its parent's, and the parent's own when the main command has none", () => {
    const withMain = command('ontology', { subCommands: { '': command('', { exitCodes: { 0: 'listed' } }), check: command('check') } });
    expect(commandHelpText(withMain, {})).toMatch(/Exit codes:\n {3}0 +listed\n/);
    const onParent = command('hook', { exitCodes: { 0: 'handled' }, subCommands: { '': command(''), claude: command('claude') } });
    expect(commandHelpText(onParent, {})).toMatch(/Exit codes:\n {3}0 +handled\n/);
  });
});

describe('see also', () => {
  const links: HelpTopicLink[] = [
    { type: 'command', target: ['ontology', 'check'] },
    { type: 'topic', target: ['codes'] },
  ];
  const targets: Record<string, Command> = { 'command:ontology check': command('check', { summary: 'check the ontology' }), 'topic:codes': topic('codes') };
  const resolve = (link: HelpTopicLink) => targets[`${link.type}:${link.target.join(' ')}`];

  // @lat: [[tests/cli-core#Help#See also]]
  // @tg: verifies:: [[openspec:tg-cli#See also#See also in a command's help]] {level: unit}
  it('lists commands as tg <path> and topics as tg help <topic> after the exit codes, in the order given, with their summaries', () => {
    const text = commandHelpText(command('check', { exitCodes: { 0: 'ok' }, seeAlso: links }), { json: GLOBALS.json! }, ['check'], undefined, resolve);
    expect(text.split('Global options:\n')[1]!.trimEnd()).toBe(
      [
        '   --json             machine-readable output',
        '',
        'Exit codes:',
        '   0                  ok',
        '',
        'See also:',
        '   tg ontology check  check the ontology',
        '   tg help codes      about codes',
      ].join('\n'),
    );
    expect(commandHelpText(command('plain'), GLOBALS)).not.toContain('See also:');
    expect(seeAlsoRows(links).map((r) => [r.label, r.description])).toEqual([['tg ontology check', ''], ['tg help codes', '']]);
  });

  // @lat: [[tests/cli-core#Help#See also]]
  it("shows a main command's entries as its parent's, and the parent's own when the main command has none", () => {
    const withMain = command('ontology', { subCommands: { '': command('', { seeAlso: [links[1]!] }), check: command('check') } });
    expect(commandHelpText(withMain, {}, ['ontology'], undefined, resolve)).toMatch(/See also:\n {3}tg help codes +about codes\n$/);
    const onParent = command('hook', { seeAlso: [links[0]!], subCommands: { '': command(''), claude: command('claude') } });
    expect(commandHelpText(onParent, {}, ['hook'], undefined, resolve)).toMatch(/See also:\n {3}tg ontology check +check the ontology\n$/);
  });

  // @lat: [[tests/cli-core#Help#See also in topics]]
  // @tg: verifies:: [[openspec:tg-cli#See also#See also in a help topic]] {level: unit}
  it("appends a topic's entries after its text", () => {
    expect(topicHelpText(topic('guide', { seeAlso: links }), undefined, resolve)).toBe(
      ['Topic: guide', '', 'guide text', '', 'See also:', '   tg ontology check  check the ontology', '   tg help codes      about codes', ''].join('\n'),
    );
    expect(topicHelpText(topic('guide'), undefined, resolve)).toBe('Topic: guide\n\nguide text\n');
  });

  // @lat: [[tests/cli-core#Help#See also targets]]
  it('resolves commands and sub-commands by name or alias and topics by name or alias', () => {
    expect(resolveHelpLink({ type: 'command', target: ['ontology', 'check'] })?.name).toBe('check');
    expect(resolveHelpLink({ type: 'topic', target: ['alias'] })?.name).toBe('aliases');
    expect(resolveHelpLink({ type: 'command', target: ['no-such-command'] })).toBeUndefined();
    expect(resolveHelpLink({ type: 'command', target: ['ontology', 'no-such-sub'] })).toBeUndefined();
    expect(resolveHelpLink({ type: 'topic', target: ['check'] })).toBeUndefined();
  });

  // @lat: [[tests/cli-core#Help#See also targets]]
  // @tg: verifies:: [[openspec:tg-cli#See also#Every entry names a command or topic]] {level: unit}
  it('links only to commands and help topics that exist, from every registered command, sub-command and topic', () => {
    // Help topics are sub-commands of `help`, so walking the registry reaches them too.
    let checked = 0;
    const broken: string[] = [];
    const walk = (c: Command, path: string[]): void => {
      for (const link of c.seeAlso ?? []) if (++checked && !resolveHelpLink(link)) broken.push(`${path.join(' ')} -> ${link.type} ${link.target.join(' ')}`);
      for (const [name, sub] of Object.entries(c.subCommands ?? {})) walk(sub, name ? [...path, name] : path);
    };
    for (const c of globalRegistry.commands()) walk(c, [c.name]);
    expect(broken).toEqual([]);
    expect(checked).toBeGreaterThan(0);
  });

  /** The See also entries of a command or topic, as `tg ...` labels. */
  const seeAlsoOf = (cmd: Command | undefined) => seeAlsoRows(cmd?.seeAlso ?? []).map((r) => r.label);
  const find = (...path: string[]) => resolveHelpLink({ type: 'command', target: path });

  // @lat: [[tests/cli-core#Help#See also inverses]]
  // @tg: verifies:: [[openspec:tg-cli#See also#Inverse commands link to each other]] {level: unit}
  it('links every export command to its import command and back', () => {
    // Every `export` beside an `import` at the same level, at any depth.
    const pairs: [string[], string[]][] = [];
    const visit = (cmd: Command, path: string[]): void => {
      const imp = [...path.slice(0, -1), 'import'];
      if (path[path.length - 1] === 'export' && find(...imp)) pairs.push([path, imp]);
      for (const [name, sub] of Object.entries(cmd.subCommands ?? {})) if (name) visit(sub, [...path, name]);
    };
    for (const c of globalRegistry.commands()) visit(c, [c.name]);
    expect(pairs.map(([e]) => e.join(' ')).sort()).toEqual(['export', 'ontology export']);
    for (const [exp, imp] of pairs) {
      expect(seeAlsoOf(find(...exp))).toContain(`tg ${imp.join(' ')}`);
      expect(seeAlsoOf(find(...imp))).toContain(`tg ${exp.join(' ')}`);
    }
  });

  // @lat: [[tests/cli-core#Help#See also diagnostics]]
  // @tg: verifies:: [[openspec:tg-cli#See also#Commands with findings link to the diagnostics]] {level: unit}
  it('links every command that reports finding codes to tg help diagnostics, and nothing links to tg help topics', () => {
    const reporting = [['check'], ['ontology', 'check'], ['okf', 'check'], ['export'], ['validate'], ['drift'], ['review'], ['record'], ['link']];
    for (const path of reporting) expect(seeAlsoOf(find(...path)), path.join(' ')).toContain('tg help diagnostics');
    const all: Command[] = [...helpTopics()];
    const walk = (c: Command): void => {
      all.push(c);
      for (const sub of Object.values(c.subCommands ?? {})) walk(sub);
    };
    for (const c of globalRegistry.commands()) walk(c);
    expect(all.filter((c) => seeAlsoOf(c).includes('tg help topics')).map((c) => c.name)).toEqual([]);
    expect(seeAlsoOf(helpTopics().find((t) => t.name === 'topics'))).toEqual([]);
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
        'Usage: tg init [--dry-run]',
        '',
        'init things',
        '',
        'Options:',
        '   --dry-run         write nothing',
        '',
        'Deprecated options:',
        '   --write           no effect',
        '   --no-ontology     same as --skip ontology',
        '',
        'Global options:',
        '   --json            machine-readable output',
        '',
        'Deprecated global options:',
        '   --legacy <value>  old global',
        '',
      ].join('\n'),
    );
    expect(usageLines(cmd)).toEqual(['tg init [--dry-run]']);
  });
});

describe('option groups', () => {
  // @lat: [[tests/cli-core#Help#Option groups]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Option groups in help]] {level: unit}
  it('lists grouped options after the ungrouped ones and before the deprecated ones, ignoring the group of a deprecated option', () => {
    const cmd = command('search', {
      flags: {
        limit: { kind: 'string', placeholder: 'n', group: 'Ranking', description: 'most results' },
        query: { kind: 'string', description: 'the query' },
        out: { kind: 'string', placeholder: 'file', group: 'Output', description: 'write to a file' },
        lexical: { kind: 'bool', group: 'Ranking', description: 'skip embeddings' },
        old: { kind: 'bool', deprecated: true, group: 'Ranking', description: 'same as --lexical' },
      },
    });
    const globals: Record<string, FlagInfo> = {
      json: { kind: 'bool', group: 'Output', description: 'machine-readable output' },
      legacy: { kind: 'bool', deprecated: true, group: 'Output', description: 'old global' },
    };
    expect(commandHelpText(cmd, globals)).toBe(
      [
        'Usage: tg search [--limit <n>] [--query <value>] [--out <file>] [--lexical]',
        '',
        'search things',
        '',
        'Options:',
        '   --query <value>  the query',
        '',
        'Output:',
        '   --out <file>     write to a file',
        '',
        'Ranking:',
        '   --limit <n>      most results',
        '   --lexical        skip embeddings',
        '',
        'Deprecated options:',
        '   --old            same as --lexical',
        '',
        'Global options:',
        '   --json           machine-readable output',
        '',
        'Deprecated global options:',
        '   --legacy         old global',
        '',
      ].join('\n'),
    );
  });

  // @lat: [[tests/cli-core#Help#Option groups]]
  it('lists grouped global options of the main help between its options and its deprecated options', () => {
    const text = helpText([command('check')], {
      theme: { kind: 'string', placeholder: 'name', group: 'Colors', description: 'color theme' },
      json: GLOBALS.json!,
      old: { kind: 'bool', deprecated: true, group: 'Colors', description: 'old flag' },
    });
    expect(text).toContain(
      [
        'Options:',
        '   --json          machine-readable output',
        '',
        'Colors:',
        '   --theme <name>  color theme',
        '',
        'Deprecated options:',
        '   --old           old flag',
        '',
        'Commands:',
      ].join('\n'),
    );
  });

  it('leaves out the Options section when every current option has a group', () => {
    const text = commandHelpText(command('x', { flags: { all: { kind: 'bool', group: 'A', description: 'a' } } }), {});
    expect(text).not.toContain('Options:');
    expect(text).toContain('A:\n   --all  a\n');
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
      ]).map(({ label, description }) => ({ label, description: plain(description) })),
    ).toEqual([
      { label: '<query...>', description: 'words' },
      { label: '[<dir>]', description: 'folder (default: .)' },
      { label: '<out.ttl>', description: '' },
      { label: '[<capability...>]', description: '' },
      { label: '[<root>]', description: '(default: .)' },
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
  // @lat: [[tests/cli-core#Help#Wrapped usage lines]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Wrapped usage lines]] {level: unit}
  it('wraps a long usage line between its options, under the first token after the path', () => {
    const value = (placeholder: string): FlagInfo => ({ kind: 'string', placeholder, separator: ',' });
    const cmd = command('validate', {
      flags: {
        vault: { kind: 'string', placeholder: 'dir' },
        'schema-folder': { kind: 'string', placeholderRaw: 'Types' },
        only: value('code'),
        ignore: value('code'),
        'schema-only': { kind: 'bool' },
        'frontmatter-edges': { kind: 'bool' },
        strict: { kind: 'bool' },
        format: { kind: 'choice', choices: ['text', 'json', 'sarif'] },
      },
    });
    expect(`Usage: ${usageText(cmd)}`).toBe(
      [
        'Usage: tg validate [--vault <dir>] [--schema-folder Types] [--only <code>[,...]]',
        '                   [--ignore <code>[,...]] [--schema-only] [--frontmatter-edges]',
        '                   [--strict] [--format text|json|sarif]',
      ].join('\n'),
    );
    expect(usageLines(cmd)).toHaveLength(1);
    // A token too wide for any line is never split: it overflows its line, and the next token starts a new one.
    const wide = command('init', { flags: { agent: { kind: 'choice', choices: ['a'.repeat(40), 'b'.repeat(40)] }, yes: { kind: 'bool' } } });
    expect(usageText(wide).split('\n')).toEqual([`tg init [--agent ${'a'.repeat(40)}|${'b'.repeat(40)}]`, `${' '.repeat(15)}[--yes]`]);
  });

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
    expect(commandHelpText(cmd, {}).split('Options:\n')[1]!.trimEnd()).toBe(['   --[no-]my-flag', '   -c, --[no-]color  colour the output'].join('\n'));
  });

  // @lat: [[tests/cli-core#Help#Choice-bool labels]]
  // @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Choice-bool in help]] {level: unit}
  it('labels a choice-bool --name[=a|b], or --name[=<placeholder>], in usage and in the option table', () => {
    const cmd = command('show', {
      flags: {
        json: { kind: 'choice-bool', choices: ['pretty', 'minify'], defaultChoice: 'pretty', description: 'as JSON' },
        out: { kind: 'choice-bool', choices: ['a', 'b'], defaultChoice: 'a', placeholder: 'format' },
      },
    });
    expect(usageLines(cmd)).toEqual(['tg show [--json[=pretty|minify]] [--out[=<format>]]']);
    expect(commandHelpText(cmd, {}).split('Options:\n')[1]!.trimEnd()).toBe(['   --json[=pretty|minify]  as JSON', '   --out[=<format>]'].join('\n'));
  });

  // @lat: [[tests/cli-core#Help#Generated usage]]
  it('gives each sub-command a line, and the parent one only when it has a main command', () => {
    const leaf = (name: string, extra: Partial<Command> = {}) => command(name, extra);
    const hook = command('hook', {
      subCommands: {
        claude: leaf('claude', { subCommands: { Stop: leaf('Stop'), Start: leaf('Start') } }),
        cursor: leaf('cursor', { args: [{ name: 'event', kind: 'string', required: true }] }),
      },
    });
    expect(usageLines(hook)).toEqual(['tg hook claude Stop', 'tg hook claude Start', 'tg hook cursor <event>']);
    const check = command('check', { subCommands: { md: leaf('md'), '': leaf('') } });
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
    const indent = ' '.repeat(ROW_INDENT + '--option <dir>'.length + 2);
    expect(lines).toEqual([
      '   --option <dir>  Description, with some wrapping if necessary. Description,',
      `${indent}with some wrapping if necessary. Description, with some`,
      `${indent}wrapping if necessary.`,
      `   ${long}`,
      `${indent}Description for the very long option.`,
      '   --bare',
    ]);
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(LINE_WIDTH);
  });

  it('sizes the column by the labels that fit, not by a too-wide one', () => {
    const lines = optionLines([
      { label: '-a', description: 'short' },
      { label: '-'.repeat(MAX_LABEL_WIDTH + 1), description: 'long' },
    ]);
    expect(lines[0]).toBe('   -a  short');
    expect(lines[2]).toBe('       long');
  });

  it('keeps a label of 22 characters beside its description and puts a 23-character one on a line of its own', () => {
    expect(MAX_LABEL_WIDTH).toBe(22);
    const fits = '-'.repeat(22);
    expect(optionLines([{ label: fits, description: 'fits' }])).toEqual([`   ${fits}  fits`]);
    const wide = '-'.repeat(23);
    expect(optionLines([{ label: '-a', description: 'short' }, { label: wide, description: 'wide' }])).toEqual(['   -a  short', `   ${wide}`, '       wide']);
  });
});

describe('wrap', () => {
  it('breaks at spaces and keeps an over-long word on a line of its own', () => {
    expect(wrap('aa bb cc', 5)).toEqual(['aa bb', 'cc']);
    expect(wrap('a verylongword b', 4)).toEqual(['a', 'verylongword', 'b']);
    expect(wrap('', 10)).toEqual([]);
  });

  // @lat: [[tests/cli-core#Colored help#Styled descriptions]]
  // @tg: verifies:: [[openspec:tg-cli#Colored help#Styled descriptions]] {level: unit}
  it('wraps styled text like plain text, each word keeping its style and a styled phrase its spaces', () => {
    const text = st`run ${st.cmd('tg help check')} or pass ${st.flag('--help')}, (default: ${st.default('x')})`;
    const lines = wrapStyled(text, 12);
    expect(lines.map(plain)).toEqual(wrap(plain(text), 12));
    expect(lines).toEqual([
      ['run ', ['cliCommand', 'tg help']],
      [['cliCommand', 'check'], ' or'],
      ['pass ', ['cliFlag', '--help'], ','],
      ['(default: ', ['cliDefault', 'x'], ')'],
    ]);
  });
});

describe('st', () => {
  it('keeps the literal text plain and each interpolated piece in its style, merging adjacent plain text', () => {
    expect(st`no styles ${3}`).toBe('no styles 3');
    expect(st`a ${st.flag('--x')} b ${'c'}${st.loc('lat.md/')}`).toEqual(['a ', ['cliFlag', '--x'], ' b c', ['location', 'lat.md/']]);
    expect(st`${st.link('[[x]]')}`).toEqual([['wikiLink', '[[x]]']]);
  });
});

/** Every raw placeholder of the registered commands, their sub-commands and the global options, by label. */
function rawPlaceholders(): [string, FlagInfo][] {
  const found: [string, FlagInfo][] = [];
  const visit = (label: string, info: FlagInfo): void => void (info.placeholderRaw !== undefined && found.push([label, info]));
  const walk = (cmd: Command, path: string[]): void => {
    for (const [name, info] of Object.entries(cmd.flags ?? {})) visit(`${path.join(' ')} --${name}`, info);
    for (const arg of cmd.args ?? []) visit(`${path.join(' ')} <${arg.name}>`, arg);
    for (const [name, sub] of Object.entries(cmd.subCommands ?? {})) walk(sub, name ? [...path, name] : path);
  };
  for (const [name, info] of Object.entries(GLOBAL_FLAGS)) visit(`--${name}`, info);
  for (const c of globalRegistry.commands()) walk(c, [c.name]);
  return found;
}

describe('colored help', () => {
  /** Every help key in a style of its own, so a piece in the wrong key fails; other keys stay plain. */
  const PALETTE: StyleOptions = {
    ...EMPTY_STYLE_OPTIONS,
    cliHeading: ['underline'],
    cliCommand: ['bold'],
    cliFlag: ['cyan'],
    cliPlaceholder: ['green'],
    cliEnum: ['yellow'],
    cliTopic: ['magenta'],
    cliModifier: ['dim'],
    cliDescription: ['italic'],
    cliDefault: ['blue'],
    location: ['red'],
  };
  const fmt = createFormatter(PALETTE, true);
  const as = (key: keyof typeof PALETTE, text: string) => fmt[key](text);
  beforeEach(() => {
    // node:util styleText checks vitest's own stdout, which is not a terminal.
    vi.stubEnv('FORCE_COLOR', '1');
    vi.stubEnv('NO_COLOR', undefined);
  });
  afterEach(() => void vi.unstubAllEnvs());

  // @lat: [[tests/cli-core#Colored help#Topic names]]
  // @tg: verifies:: [[openspec:tg-cli#Colored help#Topic names]] {level: unit}
  it('styles the topic names of the overview with cliTopic and <topic> in the closing line as a placeholder', () => {
    const colored = helpText([command('check')], GLOBALS, fmt, [topic('codes')]);
    expect(stripVTControlCharacters(colored)).toBe(helpText([command('check')], GLOBALS, undefined, [topic('codes')]));
    expect(colored).toContain(`${as('cliHeading', 'Additional help topics:')}\n   ${as('cliTopic', 'codes')}`);
    expect(colored).toContain(`${as('cliCommand', 'tg help')} ${as('cliPlaceholder', '<topic>')} to show one of the additional help topics.`);
    expect(topicHelpText(topic('codes'), fmt)).toBe(`${as('cliHeading', 'Topic:')} ${as('cliTopic', 'codes')}\n\ncodes text\n`);
  });

  // @lat: [[tests/cli-core#Help#See also]]
  // @tg: verifies:: [[openspec:tg-cli#See also#See also in a command's help]] {level: unit}
  it('styles See also entries: tg and the command path as commands, the topic as a topic', () => {
    const seeAlso: HelpTopicLink[] = [{ type: 'command', target: ['ontology', 'check'] }, { type: 'topic', target: ['codes'] }];
    const colored = commandHelpText(command('check', { seeAlso }), {}, ['check'], fmt);
    expect(stripVTControlCharacters(colored)).toBe(commandHelpText(command('check', { seeAlso }), {}, ['check']));
    expect(colored).toContain(`${as('cliHeading', 'See also:')}\n   ${as('cliCommand', 'tg ontology check')}`);
    expect(colored).toContain(`   ${as('cliCommand', 'tg help')} ${as('cliTopic', 'codes')}`);
  });

  // @lat: [[tests/cli-core#Colored help#Styled help pieces]]
  // @tg: verifies:: [[openspec:tg-cli#Colored help#Styled help pieces]] {level: unit}
  it('styles headings, commands, flags, placeholders, brackets and descriptions with their own keys', () => {
    const cmd = command('schema', {
      subCommands: {
        '': command('', {
          args: [
            { name: 'file', kind: 'string', placeholder: 'path', required: true, description: 'input file' },
            { name: 'dir', kind: 'string', description: 'output folder' },
          ],
          flags: { out: { kind: 'string', placeholder: 'file', description: 'write here' }, force: { kind: 'bool' } },
        }),
        export: command('export'),
      },
    });
    const colored = commandHelpText(cmd, GLOBALS, ['schema'], fmt);
    expect(stripVTControlCharacters(colored)).toBe(commandHelpText(cmd, GLOBALS, ['schema']));
    expect(colored).toContain(`\n\n${as('cliDescription', 'schema things')}\n\n`);
    expect(colored).toContain(
      `${as('cliHeading', 'Usage:')} ${as('cliCommand', 'tg schema')} ${as('cliPlaceholder', '<path>')} ` +
        `${as('cliModifier', '[')}${as('cliPlaceholder', '<dir>')}${as('cliModifier', ']')} ` +
        `${as('cliModifier', '[')}${as('cliFlag', '--out')} ${as('cliPlaceholder', '<file>')}${as('cliModifier', ']')}`,
    );
    for (const heading of ['Subcommands:', 'Arguments:', 'Options:', 'Global options:']) expect(colored).toContain(`\n${as('cliHeading', heading)}\n`);
    expect(colored).toContain(`   ${as('cliCommand', 'schema export')}`);
    expect(colored).toContain(`${as('cliFlag', '-h')}, ${as('cliFlag', '--help')}`);
    expect(colored).toContain(as('cliDescription', 'write here'));
    expect(colored).toContain(as('cliDescription', 'input file'));
    expect(aliasLines(['ls', 'l'], fmt)).toEqual([`${as('cliHeading', 'Aliases:')} ${as('cliCommand', 'ls')}, ${as('cliCommand', 'l')}`]);

    const main = helpText([command('check')], GLOBALS, fmt);
    expect(stripVTControlCharacters(main)).toBe(helpText([command('check')], GLOBALS));
    expect(main).toContain(`${as('cliModifier', '[')}${as('cliPlaceholder', '<options>')}${as('cliModifier', ']')} ${as('cliPlaceholder', '<command>')}`);
    expect(main).toContain(`   ${as('cliCommand', 'check')}`);
    expect(main).toContain(`${as('cliFlag', '--dir')} ${as('cliPlaceholder', '<path>')}`);
  });

  // @lat: [[tests/cli-core#Colored help#Styled help pieces]]
  // @tg: verifies:: [[openspec:tg-cli#Colored help#Styled help pieces]] {level: unit}
  it('styles all of [,...] of a repeated value as a modifier', () => {
    const cmd = command('init', { flags: { agent: { kind: 'choice', choices: ['a', 'b'], separator: ',', description: 'agents' } } });
    expect(usageText(cmd, ['init'], fmt)).toBe(
      `${as('cliCommand', 'tg init')} ${as('cliModifier', '[')}${as('cliFlag', '--agent')} ${as('cliEnum', 'a')}|${as('cliEnum', 'b')}` +
        `${as('cliModifier', '[')}${as('cliModifier', ',...')}${as('cliModifier', ']')}${as('cliModifier', ']')}`,
    );
  });

  // @lat: [[tests/cli-core#Colored help#Variadic marks]]
  // @tg: verifies:: [[openspec:tg-cli#Colored help#Variadic marks]] {level: unit}
  it('styles the ... of a variadic argument as the placeholder inside <>, and as a modifier after bare choices', () => {
    const cmd = command('trace', {
      args: [
        { name: 'capability', kind: 'string', variadic: true, required: true },
        { name: 'scope', kind: 'choice', choices: ['md', 'index'], variadic: true },
      ],
    });
    const enums = (...values: string[]) => values.map((v) => as('cliEnum', v)).join('|');
    expect(usageText(cmd, ['trace'], fmt)).toBe(
      `${as('cliCommand', 'tg trace')} ${as('cliPlaceholder', '<capability')}${as('cliPlaceholder', '...')}${as('cliPlaceholder', '>')} ` +
        `${as('cliModifier', '[')}${enums('md', 'index')}${as('cliModifier', '...')}${as('cliModifier', ']')}`,
    );
    expect(stripVTControlCharacters(commandHelpText(cmd, {}, ['trace'], fmt))).toBe(commandHelpText(cmd, {}, ['trace']));
  });

  // @lat: [[tests/cli-core#Colored help#Styled raw placeholders]]
  // @tg: verifies:: [[openspec:tg-cli#Colored help#Styled raw placeholders]] {level: unit}
  it('styles a raw placeholder as its declaration says, and leaves a plain-string one unstyled', () => {
    const cmd = command('schema', {
      flags: {
        'schema-folder': { kind: 'string', placeholderRaw: [['cliDefault', 'Types']] },
        path: { kind: 'string', placeholderRaw: 'a/b' },
      },
    });
    expect(usageText(cmd, ['schema'], fmt)).toBe(
      `${as('cliCommand', 'tg schema')} ${as('cliModifier', '[')}${as('cliFlag', '--schema-folder')} ${as('cliDefault', 'Types')}${as('cliModifier', ']')} ` +
        `${as('cliModifier', '[')}${as('cliFlag', '--path')} a/b${as('cliModifier', ']')}`,
    );
    expect(stripVTControlCharacters(commandHelpText(cmd, {}, ['schema'], fmt))).toBe(commandHelpText(cmd, {}, ['schema']));
  });

  // @lat: [[tests/cli-core#Colored help#Value placeholders]]
  // @tg: verifies:: [[openspec:tg-cli#Colored help#Value placeholders]] {level: unit}
  it('styles a raw placeholder that stands for a value as a default, tg sync --heading Relations among them', async () => {
    // Options whose raw placeholder stands for the value they take when not given, and that value.
    const VALUES: Record<string, string> = { 'schema-folder': 'Types', 'templates-folder': 'Templates', heading: 'Relations' };
    const labels: string[] = [];
    for (const [label, info] of rawPlaceholders()) {
      const name = label.split(' --')[1];
      if (name === undefined || !(name in VALUES)) continue;
      labels.push(label);
      expect(parts(info.placeholderRaw!), label).toEqual([['cliDefault', VALUES[name]]]);
    }
    expect(labels).toContain('sync --heading');
    expect(labels).toContain('ontology --schema-folder');
    expect(labels.some((l) => l.endsWith('--templates-folder'))).toBe(true);

    const restore = setMockTheme(PALETTE);
    try {
      let out = '';
      const code = await run(['sync', '--help'], { cwd: process.cwd(), out: (t) => (out += t), err: (t) => (out += t), env: { FORCE_COLOR: '1' }, interactive: false });
      expect(code).toBe(0);
      expect(out).toContain(`${as('cliFlag', '--heading')} ${as('cliDefault', 'Relations')}`);
    } finally {
      restore();
    }
  });

  // @lat: [[tests/cli-core#Colored help#No unstyled raw placeholders]]
  // @tg: verifies:: [[openspec:tg-cli#Colored help#No unstyled raw placeholders]] {level: unit}
  it('leaves no text of a real raw placeholder unstyled, except where listed with a reason', () => {
    /**
     * Raw placeholders allowed to hold plain text, by label (`<command path> --<option>`, `<command path> <<argument>>`
     * or `--<global option>`), each with the reason it may. Add an entry only with a reason.
     */
    const PLAIN_ALLOWED: Record<string, string> = {};
    const seen = new Set<string>();
    for (const [label, info] of rawPlaceholders()) {
      seen.add(label);
      const unstyled = parts(info.placeholderRaw!).filter((p) => typeof p === 'string' && p !== '');
      // A listed exception that no longer holds plain text is stale.
      if (label in PLAIN_ALLOWED) expect(unstyled, `${label}: listed in PLAIN_ALLOWED, but has no unstyled text`).not.toEqual([]);
      else expect(unstyled, `${label}: raw placeholder has unstyled text; style it, or list it in PLAIN_ALLOWED with a reason`).toEqual([]);
    }
    expect(seen.size).toBeGreaterThan(0);
    // Every exception names a raw placeholder and gives a reason.
    for (const [label, reason] of Object.entries(PLAIN_ALLOWED)) {
      expect(seen, label).toContain(label);
      expect(reason.trim(), label).not.toBe('');
    }
  });

  // @lat: [[tests/cli-core#Colored help#Enum values]]
  // @tg: verifies:: [[openspec:tg-cli#Colored help#Enum values]] {level: unit}
  it('styles each choice with cliEnum and a default shown as the value with cliDefault, the | between choices plain', () => {
    const cmd = command('schema', {
      args: [
        { name: 'scope', kind: 'choice', choices: ['md', 'index'] },
        { name: 'format', kind: 'choice', choices: ['json', 'yaml'], required: true },
      ],
      flags: {
        layout: { kind: 'choice', choices: ['auto', 'single'], description: 'note layout' },
        size: { kind: 'string', default: '5', description: 'how many' },
      },
    });
    const enums = (...values: string[]) => values.map((v) => as('cliEnum', v)).join('|');
    expect(usageText(cmd, ['schema'], fmt)).toBe(
      `${as('cliCommand', 'tg schema')} ${as('cliModifier', '[')}${enums('md', 'index')}${as('cliModifier', ']')} ${enums('json', 'yaml')} ` +
        `${as('cliModifier', '[')}${as('cliFlag', '--layout')} ${enums('auto', 'single')}${as('cliModifier', ']')} ` +
        `${as('cliModifier', '[')}${as('cliFlag', '--size')} ${as('cliDefault', '5')}${as('cliModifier', ']')}`,
    );
    const help = commandHelpText(cmd, {}, ['schema'], fmt);
    expect(help).toContain(`   ${as('cliFlag', '--layout')} ${enums('auto', 'single')}  `);
    expect(stripVTControlCharacters(help)).toBe(commandHelpText(cmd, {}, ['schema']));
  });

  // @lat: [[tests/cli-core#Colored help#Styled descriptions]]
  // @tg: verifies:: [[openspec:tg-cli#Colored help#Styled descriptions]] {level: unit}
  it('styles the pieces of summaries, descriptions and exit codes in their own keys and the rest as descriptions', () => {
    const cmd = command('sync', {
      summary: st`Sync ${st.loc('lat.md/')} with ${st.cmd('tg check')}`,
      args: [{ name: 'dir', kind: 'string', default: '.', description: st`folder, as ${st.cmd('tg locate')} prints it` }],
      flags: { write: { kind: 'bool', description: st`apply it (see ${st.flag('--dry-run')})` } },
      exitCodes: { [EXIT_OK]: st`synced, or nothing to do without ${st.flag('--write')}` },
    });
    const colored = commandHelpText(cmd, {}, ['sync'], fmt);
    expect(stripVTControlCharacters(colored)).toBe(commandHelpText(cmd, {}, ['sync']));
    expect(colored).toContain(`\n\n${as('cliDescription', 'Sync ')}${as('location', 'lat.md/')}${as('cliDescription', ' with ')}${as('cliCommand', 'tg check')}\n`);
    expect(colored).toContain(`${as('cliDescription', 'folder, as ')}${as('cliCommand', 'tg locate')}${as('cliDescription', ' prints it (default: ')}${as('cliDefault', '.')}${as('cliDescription', ')')}`);
    expect(colored).toContain(`${as('cliDescription', 'apply it (see ')}${as('cliFlag', '--dry-run')}${as('cliDescription', ')')}`);
    expect(colored).toContain(`${as('cliDescription', 'synced, or nothing to do without ')}${as('cliFlag', '--write')}`);
  });

  // @lat: [[tests/cli-core#Colored help#Colored help output]]
  // @tg: verifies:: [[openspec:tg-cli#Colored help#Colored help output]] {level: unit}
  it('colors tg --help, tg <command> --help and tg help <command>, stripping to the --no-color text', async () => {
    const restore = setMockTheme({ ...PALETTE, cliHeading: 'header', header: ['overlined'] });
    try {
      for (const args of [['--help'], ['check', '--help'], ['help', 'ontology']]) {
        const tg = async (...extra: string[]) => {
          let out = '';
          const code = await run([...args, ...extra], { cwd: process.cwd(), out: (t) => (out += t), err: (t) => (out += t), env: { FORCE_COLOR: '1' }, interactive: false });
          return { code, out };
        };
        const colored = await tg();
        const plainHelp = await tg('--no-color');
        expect(colored.code).toBe(0);
        expect(plainHelp.out).not.toMatch(/\x1b\[/);
        expect(stripVTControlCharacters(colored.out)).toBe(plainHelp.out);
        // cliHeading falls back to header.
        expect(colored.out).toContain(createFormatter({ ...EMPTY_STYLE_OPTIONS, header: ['overlined'] }, true).header('Usage:'));
      }
    } finally {
      restore();
    }
  });
});
