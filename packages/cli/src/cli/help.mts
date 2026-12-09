import type { ArgInfo, FlagInfo } from './args.mjs';
import type { Command } from './command.mjs';

/**
 * Option names that share one `FlagInfo`, in declaration order; the names of a group are short names first, and
 * the long name of an optional-bool reads `--[no-]name`.
 */
function optionGroups(flags: Record<string, FlagInfo>): [FlagInfo, string[]][] {
  const groups = new Map<FlagInfo, string[]>();
  for (const [name, info] of Object.entries(flags)) groups.set(info, [...(groups.get(info) ?? []), name]);
  return [...groups].map(([info, names]) => [info, [...names].sort((a, b) => a.length - b.length).map((n) => (n.length === 1 ? `-${n}` : info.kind === 'optional-bool' ? `--[no-]${n}` : `--${n}`))]);
}

/** What names a value in help: the raw placeholder, else the placeholder, else the choices joined with `|`. */
function valueName(info: FlagInfo): string | undefined {
  return info.placeholderRaw ?? info.placeholder ?? info.choices?.join('|');
}


/** `[,...]` for a value that may repeat with a separator, else nothing. */
function repeats(info: FlagInfo): string {
  return info.separator !== undefined ? `[${info.separator}...]` : '';
}

/**
 * A string or choice option's value in help and usage: `placeholderRaw` as is, else `<placeholder>`, else `choice|choice`, else its default as is,
 * else `<value>`, followed by `[,...]` when it has a separator; nothing for a bool. The value of an option is
 * always required once the option is given, so choices are never bracketed.
 */
function optionValue(info: FlagInfo): string {
  if (info.kind !== 'string' && info.kind !== 'choice') return '';
  const value = info.placeholderRaw ?? (info.placeholder !== undefined ? `<${info.placeholder}>` : info.choices ? info.choices.join('|') : (info.default ?? '<value>'));
  return ` ${value}${repeats(info)}`;
}

/**
 * Help rows for an option table: aliases sharing one `FlagInfo` share a row
 * (short names first), and a string or choice option shows its `placeholderRaw` as is, else `<placeholder>`, else its
 * choices as `a|b`, else its default as is, else `<value>`.
 */
export function optionRows(flags: Record<string, FlagInfo>): { label: string; description: string }[] {
  return optionGroups(flags).map(([info, names]) => ({ label: names.join(', ') + optionValue(info), description: info.description ?? '' }));
}

/** Widest label that still gets its description on the same line; a longer label stands on a line of its own. */
export const MAX_LABEL_WIDTH = 30;

/** Width that descriptions wrap at, indentation included. */
export const LINE_WIDTH = 80;

type Row = { label: string; description: string };

/** The label column: the widest label that fits within `MAX_LABEL_WIDTH`. */
export function labelWidth(rows: readonly Row[]): number {
  return Math.max(0, ...rows.map((r) => r.label.length).filter((n) => n <= MAX_LABEL_WIDTH));
}

/** Split text into lines of at most `width` characters at spaces; a longer word keeps a line to itself. */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  return line ? [...lines, line] : lines;
}

/**
 * Help lines for option rows: labels in a column `width` wide (at most `MAX_LABEL_WIDTH`), descriptions after
 * it, wrapped at `LINE_WIDTH` and continued under the description column. A label wider than the column stands
 * alone, and its description starts on the next line.
 */
export function optionLines(rows: readonly Row[], width = labelWidth(rows)): string[] {
  const column = Math.min(width, MAX_LABEL_WIDTH);
  const indent = ' '.repeat(2 + column + 2);
  return rows.flatMap((r) => {
    if (!r.description) return [`  ${r.label}`];
    const [first = '', ...rest] = wrap(r.description, Math.max(20, LINE_WIDTH - indent.length));
    const head = r.label.length <= column ? [`  ${r.label.padEnd(column)}  ${first}`] : [`  ${r.label}`, indent + first];
    return [...head, ...rest.map((l) => indent + l)];
  });
}

/** Split an option table into the current options and the deprecated ones, keeping declaration order. */
function byDeprecation(flags: Record<string, FlagInfo>): [current: Record<string, FlagInfo>, deprecated: Record<string, FlagInfo>] {
  const entries = Object.entries(flags);
  return [Object.fromEntries(entries.filter(([, f]) => !f.deprecated)), Object.fromEntries(entries.filter(([, f]) => f.deprecated))];
}

/**
 * The main help: global options, then every command with its summary. Options, deprecated options and commands
 * share one label column, at least eight characters wide, and summaries wrap like option descriptions.
 */
export function helpText(commands: readonly Command[], globalFlags: Record<string, FlagInfo>): string {
  const commandList = commands.map((c) => ({ label: c.name, description: c.summary }));
  const [current, deprecated] = byDeprecation(globalFlags);
  const rows = [optionRows(current), optionRows(deprecated)];
  const column = Math.max(labelWidth([...rows.flat(), ...commandList]), 8);
  const lines = optionLines(commandList, column);
  return [
    'tg: map, check and query docs and code as a typed graph',
    '',
    'Usage: tg [options] <command> [args]',
    '',
    'Options:',
    ...optionLines(rows[0]!, column),
    '',
    ...(rows[1]!.length ? ['Deprecated options:', ...optionLines(rows[1]!, column), ''] : []),
    'Commands:',
    ...lines,
    '',
    'Run tg help <command> or tg <command> --help for its options.',
    '',
  ].join('\n');
}

/**
 * Help rows for positional arguments: `<name>` when required, else `[name]`, with the placeholder in place of
 * the name, and `...` after a variadic one. A raw placeholder, and choices without a placeholder, read as is (`a|b`) when required,
 * else in brackets (`[a|b]`).
 * A default is added to the description.
 */
export function argRows(args: readonly ArgInfo[]): { label: string; description: string }[] {
  return args.map((a) => {
    const description = [a.description, a.default !== undefined ? `(default: ${a.default})` : undefined].filter(Boolean).join(' ');
    return { label: argLabel(a), description };
  });
}

function argLabel(a: ArgInfo): string {
  const inner = `${valueName(a) ?? a.name}${repeats(a)}${a.variadic ? '...' : ''}`;
  if (!a.required) return `[${inner}]`;
  return a.placeholderRaw !== undefined || (a.placeholder === undefined && a.choices) ? inner : `<${inner}>`;
}

/**
 * Usage lines of a command, generated from its declarations: one for the command itself when it has no
 * sub-commands or `runsAlone`, then those of each sub-command. A line is the path, the arguments and every
 * option of the command (global options left out), an option in brackets unless it is required, its aliases
 * joined with `|`.
 */
export function usageLines(cmd: Command, path: readonly string[] = [cmd.name]): string[] {
  const own = !cmd.subCommands || cmd.runsAlone;
  const options = optionGroups(byDeprecation(cmd.flags ?? {})[0]).map(([info, names]) => {
    const token = names.join('|') + optionValue(info);
    return info.required ? token : `[${token}]`;
  });
  const line = ['tg', ...path, ...(cmd.args ?? []).map(argLabel), ...options].join(' ');
  return [...(own ? [line] : []), ...Object.entries(cmd.subCommands ?? {}).flatMap(([name, sub]) => usageLines(sub, [...path, name]))];
}

/** Usage lines joined for a `Usage: ` or `usage: ` prefix, later lines indented under the first. */
export function usageText(cmd: Command, path: readonly string[] = [cmd.name]): string {
  return usageLines(cmd, path).join('\n       ');
}

/** Help rows for sub-commands: name and summary. */
export function commandRows(subCommands: Record<string, Command>): { label: string; description: string }[] {
  return Object.entries(subCommands).map(([name, c]) => ({ label: name, description: c.summary }));
}

/**
 * Help for one command or sub-command: summary, usage, its sub-commands, arguments and options, then the global
 * options it does not override, all in one aligned column. `path` is how it is called (`['schema', 'export']`).
 */
// @tg: implements:: [[cli#Help]]
export function commandHelpText(cmd: Command, globalFlags: Record<string, FlagInfo>, path: readonly string[] = [cmd.name]): string {
  const [own, ownDeprecated] = byDeprecation(cmd.flags ?? {});
  const [globals, globalsDeprecated] = byDeprecation(Object.fromEntries(Object.entries(globalFlags).filter(([name]) => !(name in (cmd.flags ?? {})))));
  const sections: [string, { label: string; description: string }[]][] = [
    ['Commands', commandRows(cmd.subCommands ?? {})],
    ['Arguments', argRows(cmd.args ?? [])],
    ['Options', optionRows(own)],
    ['Deprecated options', optionRows(ownDeprecated)],
    ['Global options', optionRows(globals)],
    ['Deprecated global options', optionRows(globalsDeprecated)],
  ];
  // One column for every section, so the descriptions line up.
  const width = labelWidth(sections.flatMap(([, rows]) => rows));
  return [
    `tg ${path.join(' ')}: ${cmd.summary}`,
    '',
    `Usage: ${usageText(cmd, path)}`,
    '',
    ...sections.flatMap(([title, rows]) => (rows.length ? [`${title}:`, ...optionLines(rows, width), ''] : [])),
  ].join('\n');
}
