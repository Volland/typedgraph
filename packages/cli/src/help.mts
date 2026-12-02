import type { FlagInfo } from './args.mjs';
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

/** Help for one command: summary, usage, its own options, then the global ones it does not override. */
// @tg: implements:: [[cli#Help]]
export function commandHelpText(cmd: Command, globalFlags: Record<string, FlagInfo>): string {
  const own = cmd.flags ?? {};
  const globals = Object.fromEntries(Object.entries(globalFlags).filter(([name]) => !(name in own)));
  const ownRows = optionRows(own);
  const globalRows = optionRows(globals);
  // One column for both sections, so the descriptions line up.
  const width = Math.max(...[...ownRows, ...globalRows].map((r) => r.label.length));
  return [
    `tg ${cmd.name}: ${cmd.summary}`,
    '',
    `Usage: tg ${cmd.usage ?? cmd.name}`,
    '',
    ...(ownRows.length ? ['Options:', ...optionLines(ownRows, width), ''] : []),
    'Global options:',
    ...optionLines(globalRows, width),
    '',
  ].join('\n');
}
