import type { Formatter, StyleKey, StyleOptions } from '../colors.mjs';
import type { ArgInfo, FlagInfo } from './args.mjs';
import type { Command } from './command.mjs';
import { ALL_GROUPS, GROUPS_BY_NAME } from './groups.mjs';

/**
 * Help text in pieces: a plain string, or a `[style key, text]` pair. Layout measures the plain text, and only
 * rendering applies the styles, so colored help lines up like plain help and strips back to it.
 */
export type Piece = string | readonly [StyleKey, string];

/** The text of pieces without styles. */
export function plain(pieces: readonly Piece[]): string {
  return pieces.map((p) => (typeof p === 'string' ? p : p[1])).join('');
}

/** Pieces as text, each styled piece in its style when `fmt` is given, else plain. */
// @tg: implements:: [[openspec:tg-cli#Colored help]]
export function render(pieces: readonly Piece[], fmt?: Formatter<StyleOptions>): string {
  return pieces.map((p) => (typeof p === 'string' ? p : fmt ? fmt[p[0]](p[1]) : p[1])).join('');
}

/** Pieces joined with plain `separator` pieces between them. */
function joinPieces(parts: readonly (readonly Piece[])[], separator: string): Piece[] {
  return parts.flatMap((p, i) => (i ? [separator, ...p] : [...p]));
}

/** `[`, the pieces and `]`, the brackets in the modifier style. */
function optional(pieces: readonly Piece[]): Piece[] {
  return [['cliModifier', '['], ...pieces, ['cliModifier', ']']];
}

/** `tg` and the command path, in the command style. */
function commandPath(path: readonly string[]): Piece[] {
  return [['cliCommand', ['tg', ...path].join(' ')]];
}

/** One option name as pieces: `-n`, `--name`, or `--[no-]name` for an optional-bool. */
function optionName(info: FlagInfo, n: string): Piece[] {
  if (n.length === 1) return [['cliFlag', `-${n}`]];
  if (info.kind !== 'optional-bool') return [['cliFlag', `--${n}`]];
  return [['cliFlag', '--'], ...optional([['cliFlag', 'no-']]), ['cliFlag', n]];
}

/**
 * Option names that share one `FlagInfo`, in declaration order; the names of a group are short names first, and
 * the long name of an optional-bool reads `--[no-]name`, its `[` and `]` in the modifier style.
 */
function optionGroups(flags: Record<string, FlagInfo>): [FlagInfo, Piece[][]][] {
  const groups = new Map<FlagInfo, string[]>();
  for (const [name, info] of Object.entries(flags)) groups.set(info, [...(groups.get(info) ?? []), name]);
  return [...groups].map(([info, names]) => [info, [...names].sort((a, b) => a.length - b.length).map((n) => optionName(info, n))]);
}

/** What names a value in help: the raw placeholder, else the placeholder, else the choices joined with `|`. */
function valueName(info: FlagInfo): string | undefined {
  return info.placeholderRaw ?? info.placeholder ?? info.choices?.join('|');
}


/** Choices as `a|b|c`, each value in the enum style and the `|` between them plain. */
function choicePieces(choices: readonly string[]): Piece[] {
  return joinPieces(choices.map((c) => [['cliEnum', c]]), '|');
}

/** `[,...]` for a value that may repeat with a separator, all of it in the modifier style, else nothing. */
function repeats(info: FlagInfo): Piece[] {
  return info.separator !== undefined ? optional([['cliModifier', `${info.separator}...`]]) : [];
}

/**
 * A string or choice option's value in help and usage: `placeholderRaw` as is, else `<placeholder>`, else `choice|choice`, else its default as is,
 * else `<value>`, followed by `[,...]` when it has a separator; nothing for a bool. The value of an option is
 * always required once the option is given, so choices are never bracketed.
 */
function optionValue(info: FlagInfo): Piece[] {
  if (info.kind !== 'string' && info.kind !== 'choice') return [];
  const value: Piece[] =
    info.placeholderRaw !== undefined ? [['cliPlaceholder', info.placeholderRaw]]
    : info.placeholder !== undefined ? [['cliPlaceholder', `<${info.placeholder}>`]]
    : info.choices ? choicePieces(info.choices)
    : info.default !== undefined ? [['cliEnum', info.default]]
    : [['cliPlaceholder', '<value>']];
  return [' ', ...value, ...repeats(info)];
}

/**
 * Help rows for an option table: aliases sharing one `FlagInfo` share a row
 * (short names first), and a string or choice option shows its `placeholderRaw` as is, else `<placeholder>`, else its
 * choices as `a|b`, else its default as is, else `<value>`.
 */
export function optionRows(flags: Record<string, FlagInfo>): Row[] {
  return optionGroups(flags).map(([info, names]) => row([...joinPieces(names, ', '), ...optionValue(info)], info.description ?? ''));
}

/** Widest label that still gets its description on the same line; a longer label stands on a line of its own. */
export const MAX_LABEL_WIDTH = 30;

/** Spaces before each row of a help section: an option, command, sub-command, argument or exit code. */
export const ROW_INDENT = 3;

/** Width that descriptions wrap at, indentation included. */
export const LINE_WIDTH = 80;

/** A row of a help table: the label as plain text, the same label in styled pieces, and the description. */
export type Row = { label: string; pieces?: readonly Piece[]; description: string };

function row(pieces: readonly Piece[], description: string): Row {
  return { label: plain(pieces), pieces, description };
}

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
export function optionLines(rows: readonly Row[], width = labelWidth(rows), fmt?: Formatter<StyleOptions>): string[] {
  const column = Math.min(width, MAX_LABEL_WIDTH);
  const start = ' '.repeat(ROW_INDENT);
  const indent = ' '.repeat(ROW_INDENT + column + 2);
  const describe = (text: string) => render([['cliDescription', text]], fmt);
  return rows.flatMap((r) => {
    const label = render(r.pieces ?? [r.label], fmt);
    if (!r.description) return [`${start}${label}`];
    const [first = '', ...rest] = wrap(r.description, Math.max(20, LINE_WIDTH - indent.length)).map(describe);
    const head = r.label.length <= column ? [`${start}${label}${' '.repeat(column - r.label.length)}  ${first}`] : [`${start}${label}`, indent + first];
    return [...head, ...rest.map((l) => indent + l)];
  });
}

/** A summary below the usage lines, wrapped at `LINE_WIDTH` at word boundaries, each line in the description style. */
function summaryLines(summary: string, fmt?: Formatter<StyleOptions>): string[] {
  return wrap(summary, LINE_WIDTH).map((line) => render([['cliDescription', line]], fmt));
}

/** Split an option table into the current options and the deprecated ones, keeping declaration order. */
function byDeprecation(flags: Record<string, FlagInfo>): [current: Record<string, FlagInfo>, deprecated: Record<string, FlagInfo>] {
  const entries = Object.entries(flags);
  return [Object.fromEntries(entries.filter(([, f]) => !f.deprecated)), Object.fromEntries(entries.filter(([, f]) => f.deprecated))];
}

/**
 * Help sections for current options: those without a `group` under `Options`, then a section per group, named after
 * it, the groups sorted by name and the options of each in declaration order.
 */
// @tg: implements:: [[openspec:tg-cli#Help, version and usage errors]]
function optionSections(flags: Record<string, FlagInfo>): [title: string, rows: Row[]][] {
  const sections = new Map<string, Record<string, FlagInfo>>([['Options', {}]]);
  for (const group of groupNames(Object.values(flags))) sections.set(group, {});
  for (const [name, info] of Object.entries(flags)) sections.get(info.group ?? 'Options')![name] = info;
  return [...sections].map(([heading, table]) => [heading, optionRows(table)]);
}

/** Sorts by plain code-unit order, the same on every machine and locale. */
function byName<T>(key: (item: T) => string): (a: T, b: T) => number {
  return (a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
}

/** The distinct `group` names of commands or options, sorted. */
function groupNames(items: readonly { group?: string }[]): string[] {
  return [...new Set(items.flatMap((i) => (i.group === undefined ? [] : [i.group])))].sort(byName((g: string) => g));
}

/**
 * Help sections for commands, each given with the label it is listed by: the ones without a `group` under
 * `title` (`Commands`, or `Subcommands` in a command's help), then one section per group: first the groups missing
 * from `ALL_GROUPS`, headed by their names and sorted by name, then the others in `ALL_GROUPS` order, each headed
 * by its summary. With `sort`, the commands of each section are sorted by label too; otherwise they keep the order
 * given.
 */
// @tg: implements:: [[openspec:tg-cli#Help, version and usage errors]]
export function commandSections(commands: readonly (readonly [label: string, command: Command])[], sort = false, title = 'Commands'): [title: string, rows: Row[]][] {
  const sections = new Map<string, Row[]>([[title, []]]);
  for (const group of groupNames(commands.map(([, c]) => c))) sections.set(group, []);
  const ordered = sort ? [...commands].sort(byName(([label]) => label)) : commands;
  for (const [label, c] of ordered) sections.get(c.group ?? title)!.push(row([['cliCommand', label]], c.summary));
  return [...sections].sort((a, b) => ALL_GROUPS.findIndex(g => g.name === a[0]) - ALL_GROUPS.findIndex(g => g.name === b[0])).map(([key, value]) => [GROUPS_BY_NAME[key]?.summary ?? key, value] as [string, Row[]]);
}

/** Help lines for sections in one column: each non-empty section's `Title:` in the heading style, its rows, then a blank line. */
function sectionLines(sections: readonly (readonly [string, readonly Row[]])[], width: number, fmt?: Formatter<StyleOptions>): string[] {
  return sections.flatMap(([title, rows]) => (rows.length ? [render([['cliHeading', `${title}:`]], fmt), ...optionLines(rows, width, fmt), ''] : []));
}

/**
 * The main help: usage and summary, global options (those without a group under `Options:`, then a section per
 * option group, sorted by name, then the deprecated ones), then every command with its summary, sorted by name:
 * those without a group under `Commands:`, then a section per group, as `commandSections` orders them. Options, deprecated options and
 * commands share one label column, at least eight characters wide, and summaries wrap like option descriptions.
 */
// @tg: implements:: [[openspec:tg-cli#Colored help]] {reviewed: "fp:f21c15bd16af"}
export function helpText(commands: readonly Command[], globalFlags: Record<string, FlagInfo>, fmt?: Formatter<StyleOptions>): string {
  const commandList = commandSections(commands.map((c) => [c.name, c] as const), true);
  const [current, deprecated] = byDeprecation(globalFlags);
  const options: [string, Row[]][] = [...optionSections(current), ['Deprecated options', optionRows(deprecated)]];
  const column = Math.max(labelWidth([...options, ...commandList].flatMap(([, rows]) => rows)), 8);
  const heading = (title: string) => render([['cliHeading', `${title}:`]], fmt);
  const command: Piece[] = [['cliPlaceholder', '<command>']];
  return [
    `${heading('Usage')} ${render([...commandPath([]), ' ', ...optional([['cliPlaceholder', '<options>']]), ' ', ...command, ' ', ...optional([['cliPlaceholder', '<args>']])], fmt)}`,
    '',
    ...summaryLines('map, check and query docs and code as a typed graph', fmt),
    '',
    ...sectionLines(options, column, fmt),
    ...sectionLines(commandList, column, fmt),
    render(['Run ', ...commandPath(['help']), ' ', ...command, ' or ', ...commandPath([]), ' ', ...command, ' ', ['cliFlag', '--help'], ' for its options.'], fmt),
    '',
  ].join('\n');
}

/**
 * Help rows for positional arguments: `<name>` when required, else `[name]`, with the placeholder in place of
 * the name, and `...` after a variadic one. A raw placeholder, and choices without a placeholder, read as is (`a|b`) when required,
 * else in brackets (`[a|b]`).
 * A default is added to the description.
 */
export function argRows(args: readonly ArgInfo[]): Row[] {
  return args.map((a) => {
    const description = [a.description, a.default !== undefined ? `(default: ${a.default})` : undefined].filter(Boolean).join(' ');
    return row(argLabel(a), description);
  });
}

/**
 * An argument's label in pieces: `<name>`, or `<placeholder>`, in the placeholder style (`<` and `>` included), a
 * raw placeholder or the choices as is, each choice in the enum style; an optional argument's label in brackets
 * (`[<name>]`, `[md|code-refs]`), the brackets as modifiers. The `...` of a variadic argument is in the placeholder
 * style inside `<` and `>` (`<capability...>`), else in the modifier style (`a|b...`).
 */
function argLabel(a: ArgInfo): Piece[] {
  const asIs = a.placeholderRaw !== undefined || (a.placeholder === undefined && a.choices !== undefined);
  const name = valueName(a) ?? a.name;
  const value: Piece[] = a.placeholderRaw === undefined && a.placeholder === undefined && a.choices ? choicePieces(a.choices) : [['cliPlaceholder', name]];
  // The variadic `...` belongs to the placeholder inside `<...>`, and is a modifier after a label read as is.
  const tail = (style: StyleKey): Piece[] => [...repeats(a), ...(a.variadic ? [[style, '...'] as const] : [])];
  // `<name...>`: the closing bracket goes after the repeat marks, all of it a placeholder.
  const label: Piece[] = asIs
    ? [...value, ...tail('cliModifier')]
    : a.variadic || a.separator !== undefined
      ? [['cliPlaceholder', `<${name}`], ...tail('cliPlaceholder'), ['cliPlaceholder', '>']]
      : [['cliPlaceholder', `<${name}>`]];
  return a.required ? label : optional(label);
}

/**
 * Usage lines of a command, generated from its declarations: one for the command itself when it has no
 * sub-commands, else those of each sub-command, its main command (`subCommands['']`) first under the command's
 * own path. A line is the path, the arguments and every
 * option of the command (global options left out), an option in brackets unless it is required, its aliases
 * joined with `|`.
 */
export function usageLines(cmd: Command, path: readonly string[] = [cmd.name], fmt?: Formatter<StyleOptions>): string[] {
  return usageTokens(cmd, path).map((tokens) => render(joinPieces(tokens, ' '), fmt));
}

/** Usage lines as tokens: the command path, then each argument label and each option, never split by wrapping. */
function usageTokens(cmd: Command, path: readonly string[]): Piece[][][] {
  if (cmd.subCommands) return subCommandEntries(cmd.subCommands).flatMap(([name, sub]) => usageTokens(sub, name ? [...path, name] : path));
  const options = optionGroups(byDeprecation(cmd.flags ?? {})[0]).map(([info, names]) => {
    const token = [...joinPieces(names, '|'), ...optionValue(info)];
    return info.required ? token : optional(token);
  });
  return [[commandPath(path), ...(cmd.args ?? []).map(argLabel), ...options]];
}

/** Width of the `Usage: ` and `usage: ` prefixes that usage lines follow. */
const USAGE_PREFIX_WIDTH = 'Usage: '.length;

/**
 * Tokens joined with spaces and wrapped between them so that, starting `start` columns in, no line is wider than
 * `LINE_WIDTH`. The first token always stands on the first line, and a token is never split: one too wide for any
 * line overflows it, and the next token starts a new line.
 */
function wrapTokens(tokens: readonly (readonly Piece[])[], start: number): Piece[][] {
  const lines: Piece[][] = [];
  let width = 0;
  for (const token of tokens) {
    const size = plain(token).length;
    const line = lines[lines.length - 1];
    if (!line || start + width + 1 + size > LINE_WIDTH) {
      lines.push([...token]);
      width = size;
    } else {
      line.push(' ', ...token);
      width += 1 + size;
    }
  }
  return lines;
}

/**
 * One usage line wrapped between tokens so that, after a prefix `start` columns wide, no line is wider than
 * `LINE_WIDTH`; continuation lines start under the first token after the command path.
 */
// @tg: implements:: [[openspec:tg-cli#Help, version and usage errors]]
function wrapUsage(tokens: readonly Piece[][], start: number): Piece[][] {
  const [head = [], ...rest] = tokens;
  const hanging = start + plain(head).length + 1;
  const [first, ...more] = wrapTokens(rest, hanging);
  return [first ? [...head, ' ', ...first] : [...head], ...more.map((line) => [' '.repeat(hanging - start), ...line])];
}

/** Sub-commands in declaration order, the main command (`''`) first. */
function subCommandEntries(subCommands: Record<string, Command>): [string, Command][] {
  const entries = Object.entries(subCommands);
  return [...entries.filter(([name]) => name === ''), ...entries.filter(([name]) => name !== '')];
}

/**
 * Usage lines for a `Usage: ` or `usage: ` prefix, each wrapped at `LINE_WIDTH` with continuation lines under its first
 * token after the command path, and later lines indented under the first.
 */
export function usageText(cmd: Command, path: readonly string[] = [cmd.name], fmt?: Formatter<StyleOptions>): string {
  const lines = usageTokens(cmd, path).flatMap((tokens) => wrapUsage(tokens, USAGE_PREFIX_WIDTH));
  return lines.map((line) => render(line, fmt)).join(`\n${' '.repeat(USAGE_PREFIX_WIDTH)}`);
}

/**
 * Sub-commands with the label help lists them by: the path after `tg` (`ontology check`), the main command (`''`)
 * first under the parent's own path (`ontology`).
 */
function subCommandLabels(subCommands: Record<string, Command>, path: readonly string[]): [label: string, command: Command][] {
  return subCommandEntries(subCommands).map(([name, c]) => [(name ? [...path, name] : path).join(' '), c]);
}

/**
 * The `Aliases:` lines of a command's help: each alias in the command style, separated by `, `, wrapped at
 * `LINE_WIDTH` between aliases with continuation lines under the first alias; none without aliases.
 */
// @tg: implements:: [[openspec:tg-cli#Help, version and usage errors]]
export function aliasLines(aliases: readonly string[], fmt?: Formatter<StyleOptions>): string[] {
  const prefix = 'Aliases: ';
  const tokens = aliases.map((a, i): Piece[] => [['cliCommand', a], ...(i < aliases.length - 1 ? [','] : [])]);
  return wrapTokens(tokens, prefix.length).map((line, i) =>
    `${i ? ' '.repeat(prefix.length) : `${render([['cliHeading', prefix.trimEnd()]], fmt)} `}${render(line, fmt)}`);
}

/** Help rows for exit codes, in ascending order: the code in the enum style and what it means. */
// @tg: implements:: [[openspec:tg-cli#Help, version and usage errors]]
export function exitCodeRows(exitCodes: Record<number, string>): Row[] {
  return Object.entries(exitCodes)
    .map(([code, description]) => [Number(code), description] as const)
    .sort(([a], [b]) => a - b)
    .map(([code, description]) => row([['cliEnum', String(code)]], description));
}

/**
 * Help for one command or sub-command: usage, its aliases, summary, its sub-commands (those without a group under
 * `Subcommands:`, then a section per group, as `commandSections` orders them; the sub-commands keep their declared order), arguments,
 * options (those without a group, then a section per option group, sorted by name, then the deprecated ones), then
 * the global options it does not override, then its exit codes, all in one aligned column. `path` is how it is called
 * (`['schema', 'export']`).
 * The arguments, options and exit codes of a command with a main command (`subCommands['']`) are those of the main
 * command; a command declares exit codes on itself when its main command does not.
 */
// @tg: implements:: [[cli#Help]]
// @tg: implements:: [[openspec:tg-cli#Colored help]]
export function commandHelpText(cmd: Command, globalFlags: Record<string, FlagInfo>, path: readonly string[] = [cmd.name], fmt?: Formatter<StyleOptions>): string {
  const self = cmd.subCommands?.[''] ?? cmd;
  const [own, ownDeprecated] = byDeprecation(self.flags ?? {});
  const [globals, globalsDeprecated] = byDeprecation(Object.fromEntries(Object.entries(globalFlags).filter(([name]) => !(name in (self.flags ?? {})))));
  const sections: [string, Row[]][] = [
    ...commandSections(subCommandLabels(cmd.subCommands ?? {}, path), false, 'Subcommands'),
    ['Arguments', argRows(self.args ?? [])],
    ...optionSections(own),
    ['Deprecated options', optionRows(ownDeprecated)],
    ['Global options', optionRows(globals)],
    ['Deprecated global options', optionRows(globalsDeprecated)],
    ['Exit codes', exitCodeRows(self.exitCodes ?? cmd.exitCodes ?? {})],
  ];
  // One column for every section, so the descriptions line up.
  const width = labelWidth(sections.flatMap(([, rows]) => rows));
  return [
    `${render([['cliHeading', 'Usage:']], fmt)} ${usageText(cmd, path, fmt)}`,
    ...aliasLines(cmd.aliases ?? [], fmt),
    '',
    ...summaryLines(cmd.summary, fmt),
    '',
    ...sectionLines(sections, width, fmt),
  ].join('\n');
}
