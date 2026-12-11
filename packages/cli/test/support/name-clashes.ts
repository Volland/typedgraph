import type { Command } from '../../src/cli/command.mjs';
import { CommandRegistry } from '../../src/cli/registry.mjs';

/** Commands by the name they are selected by: a top-level command's name, or a sub-command's key (`''` for a main command). */
export type NamedCommands = readonly (readonly [name: string, command: Command])[];

/** Each word with everything that claims it, in claim order; reported as `path: word (claimed by a, b)` when two do. */
function clashesOf(claims: readonly (readonly [word: string, by: string])[], path: readonly string[]): string[] {
  const byWord = new Map<string, string[]>();
  for (const [word, by] of claims) byWord.set(word, [...(byWord.get(word) ?? []), by]);
  return [...byWord].filter(([, by]) => by.length > 1).map(([word, by]) => `${['tg', ...path].join(' ')}: ${word} (claimed by ${by.join(', ')})`);
}

/**
 * Names and aliases claimed twice at one level of the command tree, at every level: among the top-level commands, or
 * among the sub-commands of one command, a name or alias that another entry, or the same one, also claims. Global
 * aliases are left to `globalAliasClashes`. The input is a list rather than a registry, which refuses a second
 * command of the same name, so that the check can be tested on such a list.
 */
export function nameClashes(commands: NamedCommands, path: readonly string[] = []): string[] {
  // The main command (subCommands['']) is never named, so it claims no word.
  const claims = commands.filter(([name]) => name).flatMap(([name, c]) => [name, ...(c.aliases ?? [])].map((word) => [word, name] as const));
  return [...clashesOf(claims, path), ...commands.flatMap(([name, c]) => (c.subCommands ? nameClashes(Object.entries(c.subCommands), name ? [...path, name] : path) : []))];
}

/**
 * The top-level words of the given commands with what claims each: every name and alias, claimed by the command's
 * name, and every global alias anywhere in its tree, claimed by the path it stands for.
 */
export function topLevelClaims(commands: NamedCommands): [word: string, by: string][] {
  return commands.flatMap(([name, c]) => [
    ...[name, ...(c.aliases ?? [])].map((word): [string, string] => [word, name]),
    // One registry per command, so that a command named like another still has its global aliases collected.
    ...new CommandRegistry().register(c).globalAliasPaths().map(([alias, to]): [string, string] => [alias, to.join(' ')]),
  ]);
}

/**
 * Global aliases that repeat a top-level word: a top-level name or alias, another global alias, or the same global
 * alias declared twice. Only clashes that involve a global alias are reported; the others are `nameClashes`'.
 */
export function globalAliasClashes(commands: NamedCommands): string[] {
  const globals = new Set(commands.flatMap(([, c]) => new CommandRegistry().register(c).globalAliasPaths().map(([alias]) => alias)));
  return clashesOf(topLevelClaims(commands).filter(([word]) => globals.has(word)), []);
}

/**
 * Help topics that a command word hides: `tg help <word>` looks up commands and global aliases before topics, so a
 * topic name or alias that is also a top-level name, alias or global alias would never show. Clashes among topics
 * themselves are `nameClashes`', since topics are sub-commands of `help`.
 */
export function topicClashes(commands: NamedCommands, topics: readonly Command[]): string[] {
  const claims = topLevelClaims(commands);
  return topics.flatMap((t) =>
    [t.name, ...(t.aliases ?? [])].flatMap((word) => {
      const by = claims.filter(([w]) => w === word).map(([, b]) => b);
      return by.length ? [`tg help: ${word} (claimed by topic ${t.name}, ${by.join(', ')})`] : [];
    }),
  );
}

/** Every name clash of a command tree and its help topics: `nameClashes`, `globalAliasClashes` and `topicClashes`. */
export function allNameClashes(commands: NamedCommands, topics: readonly Command[] = []): string[] {
  return [...nameClashes(commands), ...globalAliasClashes(commands), ...topicClashes(commands, topics)];
}
