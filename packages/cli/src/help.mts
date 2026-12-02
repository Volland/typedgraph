import type { ArgInfo, FlagInfo } from './args.mjs';
import type { Command } from './cli.mjs';

/** Option names that share one `FlagInfo`, in declaration order; the names of a group are short names first. */
function optionGroups(flags: Record<string, FlagInfo>): [FlagInfo, string[]][] {
  const groups = new Map<FlagInfo, string[]>();
  for (const [name, info] of Object.entries(flags)) groups.set(info, [...(groups.get(info) ?? []), name]);
  return [...groups].map(([info, names]) => [info, [...names].sort((a, b) => a.length - b.length).map((n) => (n.length === 1 ? `-${n}` : `--${n}`))]);
}

/** What names a value in help: the placeholder, else the choices joined with `|`. */
function valueName(info: FlagInfo): string | undefined {
  return info.placeholder ?? info.choices?.join('|');
}

/** `[,...]` for a value that may repeat with a separator, else nothing. */
function repeats(info: FlagInfo): string {
  return info.separator !== undefined ? `[${info.separator}...]` : '';
}

/**
 * A string option's value in help and usage: `<placeholder>`, else `<choice|choice>`, else its default as is,
 * else `<value>`, followed by `[,...]` when it has a separator; nothing for a bool.
 */
function optionValue(info: FlagInfo): string {
  if (info.kind !== 'string') return '';
  const name = valueName(info);
  const value = name !== undefined ? `<${name}>` : info.default !== undefined ? info.default : '<value>';
  return ` ${value}${repeats(info)}`;
}

/**
 * Help rows for an option table: aliases sharing one `FlagInfo` share a row
 * (short names first), and a string option shows `<placeholder>`, else its
 * choices as `<a|b>`, else its default as is, else `<value>`.
 */
export function optionRows(flags: Record<string, FlagInfo>): { label: string; description: string }[] {
  return optionGroups(flags).map(([info, names]) => ({ label: names.join(', ') + optionValue(info), description: info.description ?? '' }));
}

/** Help lines for option rows, descriptions aligned in one column after the widest label. */
export function optionLines(rows: { label: string; description: string }[], width = Math.max(0, ...rows.map((r) => r.label.length))): string[] {
  return rows.map((r) => (r.description ? `  ${r.label.padEnd(width)}  ${r.description}` : `  ${r.label}`));
}

/** The main help: global options, then every command with its summary. */
export function helpText(commands: readonly Command[], globalFlags: Record<string, FlagInfo>): string {
  const width = Math.max(...commands.map((c) => c.name.length), 8);
  const lines = commands.map((c) => `  ${c.name.padEnd(width)}  ${c.summary}`);
  return [
    'tg: map, check and query docs and code as a typed graph',
    '',
    'Usage: tg [options] <command> [args]',
    '',
    'Options:',
    ...optionLines(optionRows(globalFlags)),
    '',
    'Commands:',
    ...lines,
    '',
    'Run tg help <command> or tg <command> --help for its options.',
    '',
  ].join('\n');
}

/**
 * Help rows for positional arguments: `<name>` when required, else `[name]`, with the placeholder, else the
 * choices joined with `|`, in place of the name and `...` after a variadic one; a default is added to the description.
 */
export function argRows(args: readonly ArgInfo[]): { label: string; description: string }[] {
  return args.map((a) => {
    const description = [a.description, a.default !== undefined ? `(default: ${a.default})` : undefined].filter(Boolean).join(' ');
    return { label: argLabel(a), description };
  });
}

function argLabel(a: ArgInfo): string {
  const inner = `${valueName(a) ?? a.name}${repeats(a)}${a.variadic ? '...' : ''}`;
  return a.required ? `<${inner}>` : `[${inner}]`;
}

/**
 * Usage lines of a command, generated from its declarations: one for the command itself when it has no
 * sub-commands or `runsAlone`, then those of each sub-command. A line is the path, the arguments and every
 * option of the command (global options left out), an option in brackets unless it is required, its aliases
 * joined with `|`.
 */
export function usageLines(cmd: Command, path: readonly string[] = [cmd.name]): string[] {
  const own = !cmd.subCommands || cmd.runsAlone;
  const options = optionGroups(cmd.flags ?? {}).map(([info, names]) => {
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
  const own = cmd.flags ?? {};
  const globals = Object.fromEntries(Object.entries(globalFlags).filter(([name]) => !(name in own)));
  const sections: [string, { label: string; description: string }[]][] = [
    ['Commands', commandRows(cmd.subCommands ?? {})],
    ['Arguments', argRows(cmd.args ?? [])],
    ['Options', optionRows(own)],
    ['Global options', optionRows(globals)],
  ];
  // One column for every section, so the descriptions line up.
  const width = Math.max(...sections.flatMap(([, rows]) => rows.map((r) => r.label.length)));
  return [
    `tg ${path.join(' ')}: ${cmd.summary}`,
    '',
    `Usage: ${usageText(cmd, path)}`,
    '',
    ...sections.flatMap(([title, rows]) => (rows.length ? [`${title}:`, ...optionLines(rows, width), ''] : [])),
  ].join('\n');
}
