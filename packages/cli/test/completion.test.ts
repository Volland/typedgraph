import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LatIndex } from '@typedgraph/core';
import { describe, expect, it } from 'vitest';
import { commands, GLOBAL_FLAGS, run, type Command, type Io } from '../src/cli.mjs';
import type { FlagInfo } from '../src/cli/args.mjs';
import { completionModel, completionScript, type Shell } from '../src/cli/completion.mjs';
import { sectionCompletions } from '../src/commands/completion.mjs';
import '../src/commands/index.mjs';

const has = (shell: string): boolean => spawnSync('sh', ['-c', `command -v ${shell}`]).status === 0;

const HELP: FlagInfo = { kind: 'bool', description: 'show help' };
const GLOBALS: Record<string, FlagInfo> = {
  dir: { kind: 'string', placeholder: 'path', complete: 'dir', description: 'project root' },
  theme: { kind: 'string', suggestions: ['dark', 'light'], description: 'color theme' },
  help: HELP,
  h: HELP,
};

const TREE: Command[] = [
  {
    name: 'schema',
    summary: 'schema things',
    subCommands: {
      '': { name: '', summary: 'list the schema', args: [{ name: 'type', kind: 'choice', choices: ['Decision'] }], flags: { brief: { kind: 'bool', description: 'short' } }, run: () => 0 },
      export: { name: 'export', aliases: ['out'], summary: 'export it', args: [{ name: 'out', kind: 'string', complete: 'file' }], flags: { base: { kind: 'string' } }, run: () => 0 },
      import: { name: 'import', summary: 'import it', flags: { force: { kind: 'bool', description: 'overwrite' } }, run: () => 0 },
    },
  },
  {
    name: 'init',
    summary: 'set up',
    args: [{ name: 'dir', kind: 'string', complete: 'dir' }],
    flags: {
      agent: { kind: 'choice', separator: ',', choices: ['claude', 'cursor'], description: 'agents' },
      only: { kind: 'choice', choices: ['hooks'], hiddenChoices: ['hook'] },
      ontology: { kind: 'optional-bool', description: 'the ontology' },
      write: { kind: 'bool', deprecated: true },
    },
    run: () => 0,
  },
  { name: 'section', aliases: ['sec'], summary: 'read a section', args: [{ name: 'query', kind: 'string', variadic: true, complete: 'section' }], run: () => 0 },
  { name: 'help', summary: 'help', args: [{ name: 'command', kind: 'string', variadic: true, complete: 'command' }], run: () => 0 },
];

describe('completionModel', () => {
  const model = completionModel(TREE, GLOBALS);
  const node = (key: string) => model.nodes.find((n) => n.key === key)!;

  // @lat: [[tests/cli-core#Shell completion#Completion model]]
  // @tg: verifies:: [[openspec:tg-cli#Shell completion#Options of the selected command]] {level: unit}
  it('offers commands, sub-commands and the options run() would parse, without deprecated options or hidden choices', () => {
    expect(node('').options.map((o) => o.name)).toEqual(['--dir', '--theme', '--help', '-h']);
    expect(node('schema import').options.map((o) => o.name)).toEqual(['--force', '--dir', '--theme', '--help', '-h']);
    expect(node('init').options.map((o) => o.name)).toEqual(['--agent', '--only', '--ontology', '--no-ontology', '--dir', '--theme', '--help', '-h']);
    expect(node('init').options[0]).toEqual({ name: '--agent', description: 'agents' });
    expect(model.values).toContainEqual({ top: 'init', name: '--only', spec: { values: ['hooks'], kinds: [], separator: '' } });
    expect(model.values).toContainEqual({ top: 'init', name: '--agent', spec: { values: ['claude', 'cursor'], kinds: [], separator: ',' } });
    // Options of every sub-command are known when walking, so `schema --base x export` still reaches export.
    expect(model.values).toContainEqual({ top: 'schema', name: '--base', spec: { values: [], kinds: [], separator: '' } });
    expect(model.values).toContainEqual({ top: '', name: '--theme', spec: { values: ['dark', 'light'], kinds: [], separator: '' } });
    expect(model.values).toContainEqual({ top: '', name: '--dir', spec: { values: [], kinds: ['dir'], separator: '' } });
  });

  // @lat: [[tests/cli-core#Shell completion#Argument values]]
  // @tg: verifies:: [[openspec:tg-cli#Shell completion#Argument values]] {level: unit}
  it('completes arguments by their declaration: files, folders, section ids and command names', () => {
    expect(node('schema export').args).toEqual([{ values: [], kinds: ['file'], separator: '' }]);
    expect(node('init').args).toEqual([{ values: [], kinds: ['dir'], separator: '' }]);
    expect(node('section')).toMatchObject({ args: [{ values: [], kinds: ['section'] }], variadic: true });
    expect(node('help').args).toEqual([{ values: ['schema', 'init', 'section', 'help'], kinds: [], separator: '' }]);
  });
});

describe('completionModel with aliases and main commands', () => {
  const model = completionModel(TREE, GLOBALS);
  const node = (key: string) => model.nodes.find((n) => n.key === key)!;

  // @lat: [[tests/cli-core#Shell completion#Aliases and main commands]]
  // @tg: verifies:: [[openspec:tg-cli#Shell completion#Commands and sub-commands]] {level: unit}
  it('offers aliases next to names, follows paths through them, and gives a command the main command\'s arguments and options', () => {
    expect(node('').subs.map((s) => s.name)).toEqual(['schema', 'init', 'section', 'sec', 'help']);
    expect(node('schema').subs.map((s) => s.name)).toEqual(['export', 'out', 'import']);
    expect(node('schema').options.map((o) => o.name)).toEqual(['--brief', '--dir', '--theme', '--help', '-h']);
    expect(node('schema').args).toEqual([{ values: ['Decision'], kinds: [], separator: '' }]);
    expect(node('schema out')).toEqual({ ...node('schema export'), key: 'schema out' });
    expect(node('sec')).toEqual({ ...node('section'), key: 'sec' });
  });
});

describe('sectionCompletions', () => {
  // @lat: [[tests/cli-core#Shell completion#Short section ids]]
  // @tg: verifies:: [[openspec:tg-cli#Shell completion#Section ids]] {level: unit}
  it('lists each section by the shortest id that still names it', () => {
    const index = new LatIndex([
      { path: 'lat.md/cli.md', text: '# CLI\n\nThe CLI.\n\n## Help\n\nHelp text.\n\n### Usage\n\nUsage lines.\n' },
      { path: 'lat.md/a/notes.md', text: '# Notes\n\nSome notes.\n\n## Help\n\nAgain.\n' },
      { path: 'lat.md/b/notes.md', text: '# Notes\n\nOther notes.\n' },
    ]);
    expect(sectionCompletions(index).sort()).toEqual(['cli', 'cli#Help', 'cli#Help#Usage', 'lat.md/a/notes#Notes', 'lat.md/a/notes#Notes#Help', 'lat.md/b/notes#Notes'].sort());
  });
});

describe('tg completion', () => {
  function io(): Io & { outs: string[]; errs: string[] } {
    const outs: string[] = [];
    const errs: string[] = [];
    return { cwd: mkdtempSync(join(tmpdir(), 'tg-')), out: (t) => void outs.push(t), err: (t) => void errs.push(t), env: {}, version: '1.2.3', outs, errs };
  }

  // @lat: [[tests/cli-core#Shell completion#A script per shell]]
  // @tg: verifies:: [[openspec:tg-cli#Shell completion#A script per shell]] {level: integration}
  it('prints a script for each shell outside a project, and refuses another shell', async () => {
    for (const shell of ['bash', 'zsh', 'fish', 'powershell']) {
      const o = io();
      expect(await run(['completion', shell], o)).toBe(0);
      expect(o.outs.join('')).toContain(`${shell} completion for tg 1.2.3`);
    }
    const o = io();
    expect(await run(['completion', 'tcsh'], o)).toBe(2);
    expect(o.errs.join('')).toContain('usage: tg completion bash');
  });

  // @lat: [[tests/cli-core#Shell completion#Sections command]]
  // @tg: verifies:: [[openspec:tg-cli#Shell completion#Section ids]] {level: integration}
  it('lists the section ids of the project for the scripts', async () => {
    const o = io();
    mkdirSync(join(o.cwd, 'lat.md'));
    writeFileSync(join(o.cwd, 'lat.md', 'cli.md'), '# CLI\n\nThe CLI.\n\n## Help\n\nHelp text.\n');
    expect(await run(['completion', 'sections'], o)).toBe(0);
    expect(o.outs.join('')).toBe('cli\ncli#Help\n');
  });
});

/**
 * The scripts run in real shells against the real command tree; `tg` on the PATH is a stub that lists two section
 * ids, which is all the scripts ever ask it.
 */
describe('completion scripts in their shells', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tg-completion-'));
  mkdirSync(join(dir, 'bin'));
  mkdirSync(join(dir, 'work', 'docs-folder'), { recursive: true });
  writeFileSync(join(dir, 'work', 'docs-file.md'), '');
  writeFileSync(join(dir, 'bin', 'tg'), "#!/bin/sh\n[ \"$1 $2\" = 'completion sections' ] && printf '%s\\n' 'cli#Help' 'cli#Test specs' 'okf'\n");
  chmodSync(join(dir, 'bin', 'tg'), 0o755);
  const env = { ...process.env, PATH: `${join(dir, 'bin')}:${process.env.PATH}`, HOME: dir, XDG_CONFIG_HOME: join(dir, 'config') };
  const model = completionModel(commands(), GLOBAL_FLAGS);
  const script = (shell: Shell): string => {
    const path = join(dir, `tg.${shell === 'powershell' ? 'ps1' : shell}`);
    writeFileSync(path, completionScript(shell, model, 'test'));
    return path;
  };

  /** Candidates bash offers for `words`, the last being the word under the cursor, split as bash splits `--name=value`. */
  function bash(words: string[]): string[] {
    const file = script('bash');
    const quoted = words.map((w) => `'${w.replace(/'/g, `'\\''`)}'`).join(' ');
    const r = spawnSync('bash', ['-c', `source '${file}'; compopt() { :; }; COMP_WORDS=(${quoted}); COMP_CWORD=${words.length - 1}; _tg; printf '%s\\n' "\${COMPREPLY[@]}"`], { cwd: join(dir, 'work'), env, encoding: 'utf8' });
    expect(r.stderr).toBe('');
    return r.stdout.split('\n').filter(Boolean);
  }

  /** Candidates fish offers for the command line `line`, without descriptions. */
  function fish(line: string): string[] {
    const r = spawnSync('fish', ['-N', '-c', `source '${script('fish')}'; complete -C '${line.replace(/'/g, "\\'")}'`], { cwd: join(dir, 'work'), env, encoding: 'utf8' });
    expect(r.stderr).toBe('');
    return r.stdout.split('\n').filter(Boolean).map((l) => l.split('\t')[0]!);
  }

  /** What zsh's completion functions are asked to offer for `words`, with compadd, _describe and _files stubbed. */
  function zsh(words: string[]): string[] {
    const quoted = words.map((w) => `'${w.replace(/'/g, `'\\''`)}'`).join(' ');
    const stubs = [
      'compdef() { :; }',
      'compset() { :; }',
      '_files() { print -r -- "<files$*>"; }',
      '_describe() { print -rl -- ${${(P)4}%%:*}; }',
      'compadd() { while [[ $1 == -* ]]; do if [[ $1 == -a ]]; then print -rl -- ${(P)2}; shift 2; elif [[ $1 == -- ]]; then shift; break; else shift; fi; done; (( $# )) && print -rl -- "$@"; }',
    ].join('\n');
    const r = spawnSync('zsh', ['-f', '-c', `${stubs}\nsource '${script('zsh')}'\nwords=(${quoted}); CURRENT=${words.length}; _tg`], { cwd: join(dir, 'work'), env, encoding: 'utf8' });
    expect(r.stderr).toBe('');
    return r.stdout.split('\n').filter(Boolean);
  }

  // `schema` is an alias of `ontology`, so both complete the same sub-commands and their aliases.
  const ONTOLOGY_SUBS = ['check', 'files', 'types', 'edgeTypes', 'edgetypes', 'export', 'import'];

  // @lat: [[tests/cli-core#Shell completion#Bash script]]
  // @tg: verifies:: [[openspec:tg-cli#Shell completion#Commands and sub-commands]] {level: integration}
  // @tg: verifies:: [[openspec:tg-cli#Shell completion#Option values]] {level: integration}
  it.skipIf(!has('bash'))('bash completes commands, sub-commands, options, values and section ids', () => {
    expect(bash(['tg', 'sch'])).toEqual(['schema']);
    expect(bash(['tg', 'schema', ''])).toEqual(ONTOLOGY_SUBS);
    expect(bash(['tg', '--dir', '/tmp', 'schema', '--vault', 'v', 'ex'])).toEqual(['export']);
    expect(bash(['tg', 'refs', '--sc'])).toEqual(['--scope']);
    expect(bash(['tg', 'refs', '--scope', 'md'])).toEqual(['md', 'md+code']);
    expect(bash(['tg', 'refs', '--scope', '=', 'md'])).toEqual(['md', 'md+code']);
    expect(bash(['tg', 'refs', '--scope', '='])).toEqual(['md', 'code', 'md+code']);
    expect(bash(['tg', 'init', '--agent', 'claude,cu'])).toEqual(['claude,cursor']);
    expect(bash(['tg', 'init', '--wri'])).toEqual([]);
    expect(bash(['tg', 'section', 'cli#'])).toEqual(['cli#Help', 'cli#Test\\ specs']);
    expect(bash(['tg', 'section', 'cli#Test\\ s'])).toEqual(['cli#Test\\ specs']);
    expect(bash(['tg', 'init', 'docs-'])).toEqual(['docs-folder']);
    expect(bash(['tg', 'schema', 'export', 'docs-']).sort()).toEqual(['docs-file.md', 'docs-folder']);
    expect(bash(['tg', 'search', ''])).toEqual([]);
    expect(bash(['tg', '--', 'sch'])).toEqual(['schema']);
    expect(bash(['tg', 'help', 'diag'])).toEqual(['diagnostics', 'diagnostic']);
    expect(bash(['tg', 'help', 'ont'])).toEqual(['ontology']);
    expect(bash(['tg', 'ontology', ''])).toEqual(ONTOLOGY_SUBS);
  });

  // @lat: [[tests/cli-core#Shell completion#Zsh script]]
  // @tg: verifies:: [[openspec:tg-cli#Shell completion#Commands and sub-commands]] {level: integration}
  it.skipIf(!has('zsh'))('zsh offers commands, sub-commands, options, values and section ids', () => {
    expect(zsh(['tg', ''])).toEqual(expect.arrayContaining(['check', 'schema', 'completion']));
    expect(zsh(['tg', 'schema', ''])).toEqual(ONTOLOGY_SUBS);
    expect(zsh(['tg', 'schema', '--vault', 'v', 'ex'])).toEqual(['export']);
    expect(zsh(['tg', 'refs', '--'])).toEqual(expect.arrayContaining(['--scope', '--json']));
    expect(zsh(['tg', 'refs', '--scope', ''])).toEqual(['md', 'code', 'md+code']);
    expect(zsh(['tg', 'refs', '--scope='])).toEqual(['md', 'code', 'md+code']);
    expect(zsh(['tg', 'section', ''])).toEqual(['cli#Help', 'cli#Test specs', 'okf']);
    expect(zsh(['tg', 'init', ''])).toEqual(['<files-/>']);
  });

  // @lat: [[tests/cli-core#Shell completion#Fish script]]
  // @tg: verifies:: [[openspec:tg-cli#Shell completion#Option values]] {level: integration}
  it.skipIf(!has('fish'))('fish completes commands, sub-commands, options, values and section ids', () => {
    expect(fish('tg sch')).toEqual(['schema']);
    expect(fish('tg schema ')).toEqual(ONTOLOGY_SUBS);
    expect(fish('tg refs --sc')).toEqual(['--scope']);
    expect(fish('tg refs --scope=m')).toEqual(['--scope=md', '--scope=md+code']);
    expect(fish('tg refs --scope m')).toEqual(['md', 'md+code']);
    expect(fish('tg init --agent claude,cu')).toEqual(['claude,cursor']);
    expect(fish('tg section cli#')).toEqual(['cli#Help', 'cli#Test specs']);
    expect(fish('tg init docs-')).toEqual(['docs-folder/']);
  });

  // @lat: [[tests/cli-core#Shell completion#PowerShell script]]
  // @tg: verifies:: [[openspec:tg-cli#Shell completion#Option values]] {level: integration}
  it.skipIf(!has('pwsh'))('PowerShell completes commands, options and values', { timeout: 60_000 }, () => {
    const file = script('powershell');
    expect(pwsh(file, 'tg sch')).toEqual(['schema']);
    expect(pwsh(file, 'tg schema ')).toEqual(ONTOLOGY_SUBS);
    expect(pwsh(file, 'tg refs --scope=m')).toEqual(['--scope=md', '--scope=md+code']);
  });

  // @lat: [[tests/cli-core#Shell completion#PowerShell names that differ in case]]
  it.skipIf(!has('pwsh'))('PowerShell loads and tells apart names that differ only in case', { timeout: 60_000 }, () => {
    const tree: Command[] = [{
      name: 'ontology',
      summary: 'the ontology',
      subCommands: {
        edgeTypes: { name: 'edgeTypes', aliases: ['edgetypes'], summary: 'edge types', flags: { from: { kind: 'choice', choices: ['Decision'] } }, run: () => 0 },
        types: { name: 'types', summary: 'types', run: () => 0 },
      },
    }];
    const file = join(dir, 'case.ps1');
    writeFileSync(file, completionScript('powershell', completionModel(tree, GLOBALS), 'test'));
    expect(pwsh(file, 'tg ontology ')).toEqual(['edgeTypes', 'edgetypes', 'types']);
    expect(pwsh(file, 'tg ontology edgetypes --from=D')).toEqual(['--from=Decision']);
  });

  /** Completion texts PowerShell offers for the command line `line` after loading the script `file`; fails on any error. */
  function pwsh(file: string, line: string): string[] {
    const r = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', `. '${file}'; (TabExpansion2 -inputScript '${line}' -cursorColumn ${line.length}).CompletionMatches | ForEach-Object { $_.CompletionText }`], { cwd: join(dir, 'work'), env: { ...env, NO_COLOR: '1' }, encoding: 'utf8' });
    expect(r.stderr).toBe('');
    return r.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
  }
});
