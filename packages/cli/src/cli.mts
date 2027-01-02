import { resolve } from 'node:path';
import { extraArgs, flag, flags, missingArg, parseArgs, type ArgInfo, type FlagInfo } from './cli/args.mjs';
import { argRows, commandHelpText, helpText, topicHelpText, usageText, type HelpLinkResolver } from './cli/help.mjs';
import { findRoot, hasProject } from './root.mjs';
import { createFormatter, isThemePath, loadThemeFile, resolveTheme, shouldColorize, THEME_NAMES, type Formatter, type StyleOptions } from './colors.mjs';
import { globalRegistry } from './cli/registry.mjs';
import { unknownCommandMessage, type Candidate } from './cli/suggest.mjs';
import { Ctx, Io } from './cli/context.mjs';
import { UsageError } from './cli/usage-error.mjs';
import { Command, isHelpTopic } from './cli/command.mjs';
import type { JsonFormat } from './cli/json.mjs';
import { plain, st } from './cli/styling.mjs';

export { flag, flags, type ArgInfo, type FlagInfo, type ParsedFlags, type ParsedArgs } from './cli/args.mjs';
export { command, isHelpTopic, type Command, type HelpTopicKind, type HelpTopicLink } from './cli/command.mjs';
export type { Ctx, Io } from './cli/context.mjs';
export { AGENT_GROUP, EDIT_GROUP, LOWLEVEL_SETUP_GROUP, QUERY_GROUP, SETUP_GROUP, SEARCH_GROUP, TRACEABILITY_GROUP, VALIDATION_GROUP } from './cli/groups.mjs';
export { formatFlag, JSON_FORMAT_CHOICES, JSON_FORMATS, jsonFlag, outputFormat, toJson, type JsonFormat } from './cli/json.mjs';
export { commands, register } from './cli/registry.mjs';
export { UsageError } from './cli/usage-error.mjs';

declare const __TG_VERSION__: string;
export const VERSION = typeof __TG_VERSION__ === 'string' ? __TG_VERSION__ : 'dev';

/** Exit codes: findings are not errors in the tool itself. */
export const EXIT_OK = 0;
// @tg: implements:: [[openspec:tg-cli#Output and exit codes]]
export const EXIT_FINDINGS = 1;
export const EXIT_ERROR = 2;

/**
 * `--plain`, for commands that offer it: a bare format for scripts that never changes between versions, and never colored.
 * A command declares it in its own flags; `run` turns color off whenever it is given.
 */
export const PLAIN_FLAG = flag({ kind: 'bool', description: 'output for scripts: a fixed format that never changes, without color' });

const HELP_FLAG = flag({ kind: 'bool', description: 'show help' });
const VERSION_FLAG = flag({ kind: 'bool', description: 'print the version' });

export const GLOBAL_FLAGS = flags({
  dir: { kind: 'string', placeholder: 'path', complete: 'dir', description: st`project root (default: nearest ${st.loc('lat.md/')}, ${st.loc('tg.md/')} or ${st.loc('.tg/')} above the cwd)` },
  interactive: { kind: 'optional-bool', description: 'ask questions in the terminal (default: when stdin and stdout are a terminal)' },
  color: { kind: 'optional-bool', description: 'color output, over NO_COLOR and FORCE_COLOR (default: only at a terminal)' },
  theme: { kind: 'string', placeholder: 'name', default: 'default', suggestions: THEME_NAMES, description: st`color theme: ${THEME_NAMES.flatMap((n, i) => (i ? [', ', ...st.value(n)] : st.value(n)))} (default: ${st.default('default')}), or the path of a theme file (${st.loc('./my-theme.json')})` },
  verbose: { kind: 'bool', description: 'print more, such as every warning' },
  version: VERSION_FLAG,
  V: VERSION_FLAG,
  help: HELP_FLAG,
  h: HELP_FLAG,
});

/** Run the CLI; returns the exit code and never throws. */
// @tg: implements:: [[openspec:tg-cli#Output and exit codes]] {reviewed: "fp:fb355137880a"}
export async function run(argv: string[], io: Io): Promise<number> {
  try {
    argv = expandGlobalAlias(argv);
    const first = argv.findIndex((a, i) => !a.startsWith('-') && !isFlagValue(argv, i));
    const top = first === -1 ? undefined : globalRegistry.find(argv[first]);
    const path = top ? selectSubCommands(argv, top) : [];
    // The command that runs, and the depth on the path whose words it takes; its options are the ones parsed.
    const { command, depth: runs } = runner(path);
    if (io.role && !command?.supportsRole) {
      io.err(`tg ${commandNames(path, argv.slice(Math.max(first, 0))).join(' ')} cannot run behind the role "${io.role.name}"\n`);
      return EXIT_ERROR;
    }
    const spec = { ...GLOBAL_FLAGS, ...((command ?? path[path.length - 1])?.flags ?? {}) };
    const parsed = parseArgs(argv, spec);
    if (parsed.flags.get('version') || parsed.flags.get('V')) {
      io.out(`${VERSION}\n`);
      return EXIT_OK;
    }
    const name = parsed.positionals[0];
    if (!name || parsed.flags.get('help') || parsed.flags.get('h')) {
      const styles = themeStyles(parsed.flags.get('theme'), io);
      if (!styles) return EXIT_ERROR;
      const fmt = createFormatter(styles, shouldColorize(parsed.flags.get('color'), io.isTTY === true, io.env));
      // Words after the command select sub-commands while they match; the rest are its arguments.
      return printHelp(parsed.positionals, { ...io, fmt }, false);
    }
    if (parsed.errors.length) {
      // `--json` is an option of the commands that print JSON only, so the parser does not know it elsewhere.
      const noJson = `tg ${commandNames(path, parsed.positionals).join(' ')} does not print JSON; leave out --json`;
      io.err(`${parsed.errors.map((e) => (/^unknown option --json(=|$)/.test(e) && path.length ? noJson : e)).join('\n')}\n`);
      return EXIT_ERROR;
    }
    if (!top) {
      io.err(unknownCommandMessage([name], topLevelWords()));
      return EXIT_ERROR;
    }
    if (!command?.run) {
      const leaf = path[path.length - 1]!;
      io.err(`usage: ${usageText(leaf, commandNames(path, parsed.positionals))}\n`);
      return EXIT_ERROR;
    }
    const args = parsed.positionals.slice(runs + 1);
    const problem = argsProblem(args, command.args, path.some((c) => c.ignoresExtraArgs));
    if (problem) {
      io.err(`${problem}\nusage: ${usageText(path[runs]!, commandNames(path.slice(0, runs + 1), parsed.positionals))}\n`);
      return EXIT_ERROR;
    }
    const noProject = [...path, command].some((c) => c.noProject);
    const dirFlag = parsed.flags.get('dir');
    let root: string | null;
    if (typeof dirFlag === 'string') {
      root = resolve(io.cwd, dirFlag);
      if (!noProject && !hasProject(root)) {
        io.err(`${root} has no lat.md/, tg.md/ or .tg/; run tg init\n`);
        return EXIT_ERROR;
      }
    } else {
      root = findRoot(io.cwd);
      if (!root && !noProject) {
        io.err('no lat.md/, tg.md/ or .tg/ found here or above; run tg init\n');
        return EXIT_ERROR;
      }
    }
    const styles = themeStyles(parsed.flags.get('theme'), io);
    if (!styles) return EXIT_ERROR;
    // `--plain` output is for scripts, so it is never colored, whatever the terminal or FORCE_COLOR say.
    // @tg: implements:: [[openspec:tg-cli#Plain output]] {reviewed: "fp:b7fd3eb63893"}
    const plain = (parsed.flags as unknown as Map<string, unknown>).get('plain') === true;
    const color = !plain && shouldColorize(parsed.flags.get('color'), io.isTTY === true, io.env);
    // Prompts reach a command only when it is interactive: --[no-]interactive, else the host's guess.
    const interactive = parsed.flags.get('interactive') ?? io.interactive;
    const { ask, choose, select, ...rest } = io;
    const ctx: Ctx = {
      ...rest,
      interactive,
      root: root ?? resolve(io.cwd),
      dir: typeof dirFlag === 'string' ? root : null,
      json: parsed.flags.get('json') !== undefined,
      // Not given, the format is what `--json` alone would mean for this command (`--format json` uses it).
      jsonFormat: parsed.flags.get('json') ?? jsonDefault(spec),
      ...(parsed.flags.written('json') ? { jsonFormatGiven: parsed.flags.get('json') as JsonFormat } : {}),
      verbose: parsed.flags.get('verbose'),
      color,
      fmt: createFormatter(styles, color),
      ...(interactive && ask ? { ask } : {}),
      // Pickers draw their own styling, so they get the same color decision as the command's output.
      ...(interactive && choose ? { choose: (title, items) => choose(title, items, { color }) } : {}),
      ...(interactive && select ? { select: (title, items) => select(title, items, { color }) } : {}),
    };
    return await command.run(ctx, args, parsed.flags);
  } catch (e) {
    io.err(e instanceof UsageError ? `${e.message}\n` : `tg: ${e instanceof Error ? e.message : String(e)}\n`);
    return EXIT_ERROR;
  }
}

/** What `--json` alone means for a command: the `defaultChoice` of its `json` option, `pretty` when it has none. */
function jsonDefault(spec: Record<string, FlagInfo>): JsonFormat {
  return (spec.json?.defaultChoice as JsonFormat | undefined) ?? 'pretty';
}

/** What is wrong with the arguments given to a command, judged by the ones it declares; undefined when nothing is. */
function argsProblem(given: readonly string[], declared: readonly ArgInfo[] = [], ignoreExtra: boolean): string | undefined {
  const missing = missingArg(given, declared);
  if (missing) {
    const [row] = argRows([missing]);
    return `missing argument ${row!.label}${row!.description.length ? `: ${plain(row!.description)}` : ''}`;
  }
  const extra = ignoreExtra ? [] : extraArgs(given, declared);
  return extra.length ? `unexpected argument${extra.length === 1 ? '' : 's'} ${extra.map((a) => `"${a}"`).join(', ')}` : undefined;
}

/**
 * The styles of the `--theme` value: a predefined theme by name, or a theme file by path, relative to the working
 * directory. On a bad value it prints why on stderr and returns `undefined`.
 */
function themeStyles(theme: unknown, io: Pick<Io, 'cwd' | 'err'>): StyleOptions | undefined {
  if (typeof theme === 'string' && isThemePath(theme)) {
    // A value with a path separator or drive colon is a theme file, relative to the working directory.
    try {
      return loadThemeFile(resolve(io.cwd, theme)).styles;
    } catch (e) {
      io.err(`cannot use theme file "${theme}": ${e instanceof Error ? e.message : String(e)}\n`);
      return undefined;
    }
  }
  if (typeof theme === 'string' && THEME_NAMES.includes(theme)) return resolveTheme(theme);
  const named = typeof theme === 'string' ? `"${theme}"` : '(none given)';
  const file = typeof theme === 'string' && theme ? theme : 'my-theme.json';
  io.err(`unknown theme ${named}; choose one of: ${THEME_NAMES.join(', ')}, or give a theme file as a path starting with ./, ../ or / (such as ./${file})\n`);
  return undefined;
}

/**
 * `tg --help`, `tg <command> [sub-command...] --help`, `tg help [<command...>]` and `tg help <topic>`. With `strict`
 * (the help command) every name must select a sub-command; otherwise names after the last match are arguments.
 * Commands are looked up first, then the help topics (`helpTopics`), so a topic never hides a command; a command
 * path that ends at a topic (`tg help help topics`) prints the topic too.
 * An unknown command is a usage error. Help is styled with `io.fmt` when it is given, and plain otherwise.
 */
// @tg: implements:: [[cli#Help]]
// @tg: implements:: [[openspec:tg-cli#Help topics]]
export function printHelp(names: readonly string[], io: Pick<Io, 'out' | 'err'> & { fmt?: Formatter<StyleOptions> }, strict = true): number {
  if (!names.length) {
    io.out(helpText(globalRegistry.commands(), GLOBAL_FLAGS, io.fmt, helpTopics()));
    return EXIT_OK;
  }
  const aliased = globalRegistry.globalAlias(names[0]);
  if (aliased) names = [...aliased, ...names.slice(1)];
  let cmd = globalRegistry.find(names[0]);
  if (!cmd) {
    const topic = helpTopics().find((t) => t.name === names[0] || t.aliases?.includes(names[0]!));
    if (topic && !(strict && names.length > 1)) return printTopic(topic, io);
    if (!topic) {
      io.err(unknownCommandMessage(names.slice(0, 1), [...topLevelWords(), ...commandWords(helpTopics())]));
      return EXIT_ERROR;
    }
  }
  const path = cmd ? [cmd] : [];
  let depth = 1;
  for (; cmd && depth < names.length; depth++) {
    const sub = subCommandOf(cmd, names[depth]);
    if (!sub) break;
    path.push((cmd = sub));
  }
  if (!cmd || (strict && depth < names.length)) {
    const candidates = cmd ? commandWords(Object.entries(cmd.subCommands ?? {}).filter(([key]) => key).map(([key, sub]) => ({ ...sub, name: key }))) : [];
    io.err(unknownCommandMessage(names.slice(0, depth + 1), candidates));
    return EXIT_ERROR;
  }
  if (isHelpTopic(cmd)) return printTopic(cmd, io);
  io.out(commandHelpText(cmd, GLOBAL_FLAGS, commandNames(path, names), io.fmt, resolveHelpLink));
  return EXIT_OK;
}

/** Prints a help topic's text. */
function printTopic(topic: Command, io: Pick<Io, 'out'> & { fmt?: Formatter<StyleOptions> }): number {
  io.out(topicHelpText(topic, io.fmt, resolveHelpLink));
  return EXIT_OK;
}

/**
 * The command or help topic a `See also:` entry points at: a command by its name or alias, then each sub-command by
 * its key or alias; a help topic by its name or alias. Undefined when there is none.
 */
// @tg: implements:: [[openspec:tg-cli#See also]]
export const resolveHelpLink: HelpLinkResolver = (link) => {
  if (link.type === 'topic') return helpTopics().find((t) => t.name === link.target[0] || t.aliases?.includes(link.target[0]!));
  const [name, ...rest] = link.target;
  let cmd = name === undefined ? undefined : globalRegistry.find(name);
  for (const word of rest) cmd = cmd && subCommandOf(cmd, word);
  return cmd;
};

/** The help topics (`tg help <topic>`): the sub-commands of `help` that are topics, in declaration order. */
export function helpTopics(): Command[] {
  return Object.values(globalRegistry.find('help')?.subCommands ?? {}).filter(isHelpTopic);
}

/** The top-level words as suggestion candidates: each command with its aliases, then each global alias. */
function topLevelWords(): Candidate[] {
  return [...commandWords(globalRegistry.commands()), ...globalRegistry.globalAliasPaths().map(([alias]) => alias)];
}

/**
 * The arguments with a global alias in the command's place replaced by the path it stands for (`drift --json` to
 * `requirements drift --json`); unchanged when the command word is a command, one of its aliases or no global alias.
 */
// @tg: implements:: [[openspec:tg-cli#Sub-command dispatch]]
export function expandGlobalAlias(argv: string[]): string[] {
  const first = argv.findIndex((a, i) => !a.startsWith('-') && !isFlagValue(argv, i));
  const path = first === -1 ? undefined : globalRegistry.globalAlias(argv[first]);
  return path ? [...argv.slice(0, first), ...path, ...argv.slice(first + 1)] : argv;
}

/** Commands as suggestion candidates: each command's name, then its aliases. */
function commandWords(commands: readonly Pick<Command, 'name' | 'aliases'>[]): Candidate[] {
  return commands.map((c) => [c.name, ...(c.aliases ?? [])] as const);
}

/**
 * The command and the sub-commands that the words after it select, outermost first: each next positional that
 * names a sub-command of the last one. Options are skipped with the flags of the whole sub-command tree, so an
 * option before a sub-command's name does not hide it.
 */
// @tg: implements:: [[openspec:tg-cli#Sub-command dispatch]]
export function selectSubCommands(argv: string[], top: Command): Command[] {
  const { positionals } = parseArgs(argv, { ...GLOBAL_FLAGS, ...treeFlags(top) });
  const path = [top];
  for (let sub = subCommandOf(top, positionals[1]); sub; sub = subCommandOf(sub, positionals[path.length])) path.push(sub);
  return path;
}

/**
 * The sub-command a word names, by its key or one of its aliases (a key wins over another sub-command's alias);
 * `''` names none, since the main command runs only when no other one is named.
 */
function subCommandOf(cmd: Command, name: string | undefined): Command | undefined {
  const key = subCommandKey(cmd, name);
  return key === undefined ? undefined : cmd.subCommands![key];
}

/** The key under `subCommands` of the sub-command a word names, by its key or one of its aliases. */
function subCommandKey(cmd: Command, name: string | undefined): string | undefined {
  if (!name || !cmd.subCommands) return undefined;
  if (Object.hasOwn(cmd.subCommands, name)) return name;
  return Object.entries(cmd.subCommands).find(([key, sub]) => key && sub.aliases?.includes(name))?.[0];
}

/** How help names a path of selected commands: the top command's name and each sub-command's key, not aliases. */
function commandNames(path: readonly Command[], words: readonly string[]): string[] {
  return path.map((c, i) => (i === 0 ? c.name : subCommandKey(path[i - 1]!, words[i]) ?? words[i]!));
}

/**
 * The command that runs for a path of selected commands, and the depth of the path entry whose following words it
 * gets as arguments: the last entry when it has a `run`, else the main command (`subCommands['']`) of the nearest
 * entry that has one. `command` is undefined when no entry runs.
 */
// @tg: implements:: [[openspec:tg-cli#Sub-command dispatch]]
export function runner(path: readonly Command[]): { command: Command | undefined; depth: number } {
  for (let depth = path.length - 1; depth >= 0; depth--) {
    const cmd = path[depth]!;
    if (cmd.run) return { command: cmd, depth };
    const main = cmd.subCommands?.[''];
    if (main?.run) return { command: main, depth };
  }
  return { command: undefined, depth: -1 };
}

function treeFlags(cmd: Command): Record<string, FlagInfo> {
  return Object.assign({}, ...Object.values(cmd.subCommands ?? {}).map(treeFlags), cmd.flags);
}

// `--dir x check`, `--theme x check`: x is a flag value, not the command.
function isFlagValue(argv: string[], i: number): boolean {
  return i > 0 && (argv[i - 1] === '--dir' || argv[i - 1] === '--theme');
}
