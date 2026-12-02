import type { ArgInfo, FlagInfo } from './args.mjs';
import type { Command } from './cli.mjs';

/**
 * Help rows for an option table: aliases sharing one `FlagInfo` share a row
 * (short names first), and a string option shows its default as is, else
 * `<placeholder>`, else `<value>`.
 */
export function optionRows(flags: Record<string, FlagInfo>): { label: string; description: string }[] {
  const groups = new Map<FlagInfo, string[]>();
  for (const [name, info] of Object.entries(flags)) groups.set(info, [...(groups.get(info) ?? []), name]);
  return [...groups].map(([info, names]) => {
    const label = [...names]
      .sort((a, b) => a.length - b.length)
      .map((n) => (n.length === 1 ? `-${n}` : `--${n}`))
      .join(', ');
    const value = info.kind !== 'string' ? '' : info.default !== undefined ? ` ${info.default}` : ` <${info.placeholder ?? 'value'}>`;
    return { label: label + value, description: info.description ?? '' };
  });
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
 * Help rows for positional arguments: `<name>` when required, else `[name]`, with the placeholder in place of
 * the name when there is one and `...` after a variadic one; a default is added to the description.
 */
export function argRows(args: readonly ArgInfo[]): { label: string; description: string }[] {
  return args.map((a) => {
    const inner = `${a.placeholder ?? a.name}${a.variadic ? '...' : ''}`;
    const description = [a.description, a.default !== undefined ? `(default: ${a.default})` : undefined].filter(Boolean).join(' ');
    return { label: a.required ? `<${inner}>` : `[${inner}]`, description };
  });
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
    `Usage: tg ${cmd.usage ?? path.join(' ')}`,
    '',
    ...sections.flatMap(([title, rows]) => (rows.length ? [`${title}:`, ...optionLines(rows, width), ''] : [])),
  ].join('\n');
}
