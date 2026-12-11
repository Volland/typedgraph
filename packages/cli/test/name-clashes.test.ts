import { describe, expect, it } from 'vitest';
import type { Command } from '../src/cli/command.mjs';
import { allNameClashes, globalAliasClashes, nameClashes, topicClashes, type NamedCommands } from './support/name-clashes.js';

// The utilities behind the uniqueness tests in help.test.ts, checked to catch every way two things can claim one word.

/** Where a top-level word can be claimed: a command's name or alias, or a global alias declared on the command itself or anywhere below it. */
const TOP_LEVEL_KINDS = ['name', 'alias', 'global on command', 'global on main command', 'global on sub-command', 'global on nested sub-command'] as const;
type TopLevelKind = (typeof TOP_LEVEL_KINDS)[number];

/** A top-level command with a main command, a sub-command and a nested sub-command, so global aliases can sit at every depth. */
function tree(name: string): Command {
  const run = () => 0;
  return {
    name,
    summary: name,
    subCommands: {
      '': { name: '', summary: 'main', run },
      leaf: { name: 'leaf', summary: 'leaf', run },
      group: { name: 'group', summary: 'group', subCommands: { deep: { name: 'deep', summary: 'deep', run } } },
    },
  };
}

/** Makes `cmd` claim the top-level word `word` in the given way. */
function claim(cmd: Command, kind: TopLevelKind, word: string): void {
  const subs = cmd.subCommands!;
  const target = {
    name: cmd,
    alias: cmd,
    'global on command': cmd,
    'global on main command': subs['']!,
    'global on sub-command': subs.leaf!,
    'global on nested sub-command': subs.group!.subCommands!.deep!,
  }[kind];
  if (kind === 'name') cmd.name = word;
  else if (kind === 'alias') (target.aliases ??= []).push(word);
  else (target.globalAliases ??= []).push(word);
}

const named = (...cmds: Command[]): NamedCommands => cmds.map((c) => [c.name, c] as const);

/** Every unordered pair of kinds, a kind paired with itself included. */
function pairs<T>(kinds: readonly T[]): [T, T][] {
  return kinds.flatMap((a, i) => kinds.slice(i).map((b): [T, T] => [a, b]));
}

describe('name clash utilities', () => {
  describe('catch two claims of one top-level word', () => {
    it.each(pairs(TOP_LEVEL_KINDS))('%s and %s of two commands', (first, second) => {
      const a = tree('a');
      const b = tree('b');
      claim(a, first, 'x');
      claim(b, second, 'x');
      const clashes = allNameClashes(named(a, b));
      expect(clashes).toHaveLength(1);
      expect(clashes[0]).toMatch(/^tg: x \(claimed by /);
    });

    // A command can't be named twice, so the name pairs only with its own alias or global aliases.
    it.each(pairs(TOP_LEVEL_KINDS).filter(([first, second]) => !(first === 'name' && second === 'name')))('%s and %s of one command', (first, second) => {
      const a = tree('a');
      claim(a, first, 'x');
      claim(a, second, 'x');
      const clashes = allNameClashes(named(a, tree('b')));
      expect(clashes).toHaveLength(1);
      expect(clashes[0]).toMatch(/^tg: x \(claimed by /);
    });
  });

  it('report a global alias by the path it stands for', () => {
    const a = tree('a');
    const b = tree('b');
    claim(a, 'global on nested sub-command', 'x');
    claim(b, 'global on main command', 'x');
    expect(globalAliasClashes(named(a, b))).toEqual(['tg: x (claimed by a group deep, b)']);
    // nameClashes leaves global aliases to globalAliasClashes, so a clash is reported once.
    expect(nameClashes(named(a, b))).toEqual([]);
  });

  it('report a name or alias clash once, and leave it out of the global alias clashes', () => {
    const a = tree('a');
    const b = tree('b');
    claim(a, 'alias', 'x');
    claim(b, 'alias', 'x');
    expect(nameClashes(named(a, b))).toEqual(['tg: x (claimed by a, b)']);
    expect(globalAliasClashes(named(a, b))).toEqual([]);
  });

  describe('catch two claims of one sub-command word', () => {
    // Sub-commands are keyed by name, so two of them can't share one; a key pairs with aliases only.
    const cases: [string, (subs: Record<string, Command>) => void][] = [
      ['name and alias of two sub-commands', (subs) => (subs.group!.aliases = ['leaf'])],
      ['alias and alias of two sub-commands', (subs) => ((subs.leaf!.aliases = ['x']), (subs.group!.aliases = ['x']))],
      ['name and alias of one sub-command', (subs) => (subs.leaf!.aliases = ['leaf'])],
      ['alias and alias of one sub-command', (subs) => (subs.leaf!.aliases = ['x', 'x'])],
      ['name and alias of two nested sub-commands', (subs) => (subs.group!.subCommands!.other = { name: 'other', summary: 'other', aliases: ['deep'], run: () => 0 })],
    ];
    it.each(cases)('%s', (_, change) => {
      const a = tree('a');
      change(a.subCommands!);
      const clashes = allNameClashes(named(a));
      expect(clashes).toHaveLength(1);
      expect(clashes[0]).toMatch(/^tg a( group)?: \w+ \(claimed by /);
    });
  });

  describe('catch a help topic hidden by a top-level word', () => {
    const topicKinds = ['topic name', 'topic alias'] as const;
    it.each(topicKinds.flatMap((t) => TOP_LEVEL_KINDS.map((k) => [t, k] as const)))('%s and %s', (topicKind, kind) => {
      const a = tree('a');
      claim(a, kind, 'x');
      const topic: Command = topicKind === 'topic name' ? { name: 'x', summary: 'x', help: () => '' } : { name: 't', aliases: ['x'], summary: 't', help: () => '' };
      const clashes = topicClashes(named(a), [topic]);
      expect(clashes).toHaveLength(1);
      expect(clashes[0]).toMatch(/^tg help: x \(claimed by topic /);
    });
  });

  it('report nothing when each word is claimed once at its level', () => {
    const a = tree('a');
    const b = tree('b');
    // A sub-command alias, a global alias and a topic may repeat words of other levels.
    a.aliases = ['aa'];
    a.subCommands!.leaf!.aliases = ['b', 'deep'];
    a.subCommands!.leaf!.globalAliases = ['leaf', 'al'];
    b.subCommands!.group!.subCommands!.deep!.globalAliases = ['group'];
    const topics: Command[] = [{ name: 'deep', aliases: ['main'], summary: 'deep', help: () => '' }];
    expect(allNameClashes(named(a, b), topics)).toEqual([]);
  });
});
