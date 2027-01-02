import type { Formatter, StyleKey, StyleOptions } from '../colors.mjs';
import type { ArgInfo, FlagInfo } from './args.mjs';
import { isHelpTopic, type Command, type HelpTopicLink } from './command.mjs';
import { ALL_GROUPS, GROUPS_BY_NAME } from './groups.mjs';
import { StyledPart, StyledText, parts, plain, render } from './styling.mjs';

/** Pieces joined with plain `separator` pieces between them. */
function joinPieces(parts: readonly (readonly StyledPart[])[], separator: string): StyledPart[] {
  return parts.flatMap((p, i) => (i ? [separator, ...p] : [...p]));
}

/** `[`, the pieces and `]`, the brackets in the modifier style. */
function optional(pieces: readonly StyledPart[]): StyledPart[] {
  return [['cliModifier', '['], ...pieces, ['cliModifier', ']']];
}

/** `tg` and the command path, in the command style. */
function commandPath(path: readonly string[]): StyledPart[] {
  return [['cliCommand', ['tg', ...path].join(' ')]];
}

/** One option name as pieces: `-n`, `--name`, or `--[no-]name` for an optional-bool. */
function optionName(info: FlagInfo, n: string): StyledPart[] {
  if (n.length === 1) return [['cliFlag', `-${n}`]];
  if (info.kind !== 'optional-bool') return [['cliFlag', `--${n}`]];
  return [['cliFlag', '--'], ...optional([['cliFlag', 'no-']]), ['cliFlag', n]];
}

/**
 * Option names that share one `FlagInfo`, in declaration order; the names of a group are short names first, and
 * the long name of an optional-bool reads `--[no-]name`, its `[` and `]` in the modifier style. Last, the longest name
 * as it is typed (`--name`), which a row and a usage token of the option both carry.
 */
function optionGroups(flags: Record<string, FlagInfo>): [info: FlagInfo, names: StyledPart[][], name: string][] {
  const groups = new Map<FlagInfo, string[]>();
  for (const [name, info] of Object.entries(flags)) groups.set(info, [...(groups.get(info) ?? []), name]);
  return [...groups].map(([info, names]) => {
    const sorted = [...names].sort((a, b) => a.length - b.length);
    const name = sorted[sorted.length - 1]!;
    return [info, sorted.map((n) => optionName(info, n)), `${name.length === 1 ? '-' : '--'}${name}`];
  });
}

/** Choices as `a|b|c`, each value in the enum style and the `|` between them plain. */
function choicePieces(choices: readonly string[]): StyledPart[] {
  return joinPieces(choices.map((c) => [['cliEnum', c]]), '|');
}

/** `[,...]` for a value that may repeat with a separator, all of it in the modifier style, else nothing. */
function repeats(info: FlagInfo): StyledPart[] {
  return info.separator !== undefined ? optional([['cliModifier', `${info.separator}...`]]) : [];
}

/** An argument's repeat marks: `[,...]` as for an option, then the `...` of a variadic argument in `style`. */
function argRepeats(a: ArgInfo, style: StyleKey): StyledPart[] {
  return [...repeats(a), ...(a.variadic ? [[style, '...'] as const] : [])];
}

/** `<name>` in the placeholder style, with `marks` before the closing bracket (`<name[,...]>`, `<name...>`). */
function placeholder(name: string, marks: readonly StyledPart[] = []): StyledPart[] {
  return marks.length ? [['cliPlaceholder', `<${name}`], ...marks, ['cliPlaceholder', '>']] : [['cliPlaceholder', `<${name}>`]];
}

/**
 * A string, int or choice option's value in help and usage: `placeholderRaw` as is, else `<placeholder>`, else `choice|choice`, else its default as is,
 * else `<value>`, followed by `[,...]` when it has a separator; nothing for a bool. The value of an option is
 * always required once the option is given, so choices are never bracketed, except for a choice-bool, whose value
 * is optional and follows an `=` in brackets (`--json[=pretty|compact|minify]`).
 */
function optionValue(info: FlagInfo): StyledPart[] {
  if (info.kind === 'choice-bool') {
    const choice: readonly StyledPart[] =
      info.placeholderRaw !== undefined ? parts(info.placeholderRaw)
        : info.placeholder !== undefined ? placeholder(info.placeholder)
          : choicePieces(info.choices!);
    return [['cliModifier', '[='], ...choice, ['cliModifier', ']']];
  }
  if (info.kind !== 'string' && info.kind !== 'int' && info.kind !== 'choice') return [];
  const value: readonly StyledPart[] =
    info.placeholderRaw !== undefined ? parts(info.placeholderRaw)
      : info.placeholder !== undefined ? placeholder(info.placeholder)
        : info.choices ? choicePieces(info.choices)
          : info.default !== undefined ? [['cliDefault', info.default]]
            : placeholder('value');
  return [' ', ...value, ...repeats(info)];
}

/**
 * Help rows for an option table: aliases sharing one `FlagInfo` share a row
 * (short names first), and a string, int or choice option shows its `placeholderRaw` as is, else `<placeholder>`, else its
 * choices as `a|b`, else its default as is, else `<value>`.
 */
export function optionRows(flags: Record<string, FlagInfo>): Row[] {
  return optionGroups(flags).map(([info, names, name]) => row([...joinPieces(names, ', '), ...optionValue(info)], info.description ?? '', name));
}

/** Widest label that still gets its description on the same line; a longer label stands on a line of its own. */
export const MAX_LABEL_WIDTH = 22;

/** Spaces before each row of a help section: an option, command, sub-command, argument or exit code. */
export const ROW_INDENT = 3;

/** Width that descriptions wrap at, indentation included. */
export const LINE_WIDTH = 80;

/** A row of a help table: the label as plain text, the same label in styled pieces, the description, and for an option or argument its name (`--json`, `scope`). */
export type Row = { label: string; pieces?: readonly StyledPart[]; description: StyledText; name?: string };

function row(pieces: readonly StyledPart[], description: StyledText, name?: string): Row {
  return { label: plain(pieces), pieces, description, ...(name === undefined ? {} : { name }) };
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

/** A word of styled text: its pieces, each with the index of the piece of the text it came from. */
type Word = { key?: StyleKey; text: string; from: number }[];

/**
 * Styled text split into lines like `wrap` splits plain text: words are measured by their plain text and keep
 * their styles, and a space between two words of one styled piece stays in that piece's style. Plain text comes
 * out as plain strings, so the caller decides its style.
 */
export function wrapStyled(text: StyledText, width: number): StyledPart[][] {
  const words: Word[] = [];
  let word: Word = [];
  parts(text).forEach((p, from) => {
    const [key, value] = typeof p === 'string' ? [undefined, p] : p;
    value.split(/(\s+)/).forEach((chunk, i) => {
      if (i % 2) {
        if (word.length) words.push(word);
        word = [];
      } else if (chunk) word.push({ key, text: chunk, from });
    });
  });
  if (word.length) words.push(word);
  const size = (w: Word) => w.reduce((n, p) => n + p.text.length, 0);
  const lines: Word[][] = [];
  let length = 0;
  for (const w of words) {
    const line = lines[lines.length - 1];
    if (!line || length + 1 + size(w) > width) {
      lines.push([w]);
      length = size(w);
    } else {
      line.push(w);
      length += 1 + size(w);
    }
  }
  return lines.map((line) => {
    const out: { key?: StyleKey; text: string }[] = [];
    const add = (key: StyleKey | undefined, text: string) => {
      const last = out[out.length - 1];
      if (last && last.key === key) last.text += text;
      else out.push({ key, text });
    };
    line.forEach((w, i) => {
      const before = line[i - 1]?.[line[i - 1]!.length - 1];
      if (before) add(before.from === w[0]!.from ? before.key : undefined, ' ');
      for (const p of w) add(p.key, p.text);
    });
    return out.map((p): StyledPart => (p.key === undefined ? p.text : [p.key, p.text]));
  });
}

/** Styled text rendered with its plain pieces in the description style. */
function describe(line: readonly StyledPart[], fmt?: Formatter<StyleOptions>): string {
  return render(line.map((p): StyledPart => (typeof p === 'string' ? ['cliDescription', p] : p)), fmt);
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
  return rows.flatMap((r) => {
    const label = render(r.pieces ?? [r.label], fmt);
    if (!plain(r.description)) return [`${start}${label}`];
    const [first = '', ...rest] = wrapStyled(r.description, Math.max(20, LINE_WIDTH - indent.length)).map((line) => describe(line, fmt));
    const head = r.label.length <= column ? [`${start}${label}${' '.repeat(column - r.label.length)}  ${first}`] : [`${start}${label}`, indent + first];
    return [...head, ...rest.map((l) => indent + l)];
  });
}

/**
 * A summary or description below the usage lines, wrapped at `LINE_WIDTH` at word boundaries, its plain text in the description
 * style and its styled pieces in their own styles.
 */
function summaryLines(summary: StyledText, fmt?: Formatter<StyleOptions>): string[] {
  return wrapStyled(summary, LINE_WIDTH).map((line) => describe(line, fmt));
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

/** Heading of the section that lists help topics, in `tg help`, `tg help help` and `tg help topics`. */
export const TOPICS_HEADING = 'Additional help topics';

/** Help rows for help topics, sorted by name: each name in the topic style, with its summary. */
// @tg: implements:: [[openspec:tg-cli#Help topics]]
export function topicRows(topics: readonly Command[]): Row[] {
  return [...topics].sort(byName((t) => t.name)).map((t) => row([['cliTopic', t.name]], t.summary));
}

/** The closing line that points to the help topics: `Run tg help <topic> to show one of the additional help topics.` */
export function topicHint(fmt?: Formatter<StyleOptions>): string {
  return render(['Run ', ...commandPath(['help']), ' ', ['cliPlaceholder', '<topic>'], ' to show one of the additional help topics.'], fmt);
}

/**
 * The main help: usage and summary, global options (those without a group under `Options:`, then a section per
 * option group, sorted by name, then the deprecated ones), then every command with its summary, sorted by name:
 * those without a group under `Commands:`, then a section per group, as `commandSections` orders them, then the help
 * `topics` under `Additional help topics:`. Options, deprecated options, commands and topics share one label column, at
 * least eight characters wide, and summaries wrap like option descriptions. A line after the commands says how to get a
 * command's help; with topics, the topics follow it, then a line that says how to show one.
 */
// @tg: implements:: [[openspec:tg-cli#Colored help]] {reviewed: "fp:f21c15bd16af"}
// @tg: implements:: [[openspec:tg-cli#Help topics]]
export function helpText(commands: readonly Command[], globalFlags: Record<string, FlagInfo>, fmt?: Formatter<StyleOptions>, topics: readonly Command[] = []): string {
  const commandList = commandSections(commands.map((c) => [c.name, c] as const), true);
  const topicList: [string, Row[]][] = [[TOPICS_HEADING, topicRows(topics)]];
  const [current, deprecated] = byDeprecation(globalFlags);
  const options: [string, Row[]][] = [...optionSections(current), ['Deprecated options', optionRows(deprecated)]];
  const column = Math.max(labelWidth([...options, ...commandList, ...topicList].flatMap(([, rows]) => rows)), 8);
  const heading = (title: string) => render([['cliHeading', `${title}:`]], fmt);
  const command: StyledPart[] = [['cliPlaceholder', '<command>']];
  return [
    `${heading('Usage')} ${render([...commandPath([]), ' ', ...optional([['cliPlaceholder', '<options>']]), ' ', ...command, ' ', ...optional([['cliPlaceholder', '<args>']])], fmt)}`,
    '',
    ...summaryLines('map, check and query docs and code as a typed graph', fmt),
    '',
    ...sectionLines(options, column, fmt),
    ...sectionLines(commandList, column, fmt),
    render(['Run ', ...commandPath(['help']), ' ', ...command, ' or ', ...commandPath([]), ' ', ...command, ' ', ['cliFlag', '--help'], ' for its options.'], fmt),
    '',
    ...(topics.length ? [...sectionLines(topicList, column, fmt), topicHint(fmt), ''] : []),
  ].join('\n');
}

/** Heading of the section that lists related commands and help topics (`Command.seeAlso`). */
export const SEE_ALSO_HEADING = 'See also';

/** Finds the command or help topic a `See also:` entry points at; undefined when there is none. */
export type HelpLinkResolver = (link: HelpTopicLink) => Command | undefined;

/**
 * Help rows for `See also:` entries, in the order given: a command as `tg <command> <subcommand>` in the command
 * style, a help topic as `tg help` in the command style and the topic in the topic style, each with the summary of
 * what `resolve` finds for it (none when it finds nothing).
 */
// @tg: implements:: [[openspec:tg-cli#See also]]
export function seeAlsoRows(links: readonly HelpTopicLink[], resolve: HelpLinkResolver = () => undefined): Row[] {
  return links.map((link) => {
    const label: StyledPart[] = link.type === 'command' ? commandPath(link.target) : [...commandPath(['help']), ' ', ['cliTopic', link.target.join(' ')]];
    return row(label, resolve(link)?.summary ?? '');
  });
}

/**
 * A help topic as `tg help <topic>` prints it: `Topic: <name>` in the heading and topic styles, a blank line, then its
 * text, then a blank line and its `See also:` section when it has one.
 */
// @tg: implements:: [[openspec:tg-cli#Help topics]]
export function topicHelpText(topic: Command, fmt?: Formatter<StyleOptions>, resolve?: HelpLinkResolver): string {
  const rows = seeAlsoRows(topic.seeAlso ?? [], resolve);
  const seeAlso = rows.length ? ['', ...sectionLines([[SEE_ALSO_HEADING, rows]], labelWidth(rows), fmt)].join('\n') : '';
  return `${render([['cliHeading', 'Topic:'], ' ', ['cliTopic', topic.name]], fmt)}\n\n${topic.help!(fmt)}${seeAlso}`;
}

/** What a help topic says before its example: the paragraphs of its introduction, and sections with their rows. */
export interface TopicContent {
  intro: readonly StyledText[];
  sections: readonly (readonly [string, readonly Row[]])[];
}

/** The text of a help topic with a single paragraph above its sections. */
export const topicText = (summary: StyledText, sections: TopicContent['sections'], fmt?: Formatter<StyleOptions>, closing?: readonly string[]): string => topicContentText({ intro: [summary], sections }, fmt, closing);

/**
 * The text of a help topic: the paragraphs of its introduction, each wrapped like a command's summary, then its
 * sections in one aligned column, each heading in the heading style, then `closing` lines when given.
 */
export function topicContentText({ intro, sections }: TopicContent, fmt?: Formatter<StyleOptions>, closing: readonly string[] = []): string {
  const width = labelWidth(sections.flatMap(([, rows]) => rows));
  return [...intro.flatMap((paragraph) => [...summaryLines(paragraph, fmt), '']), ...sectionLines(sections, width, fmt), ...closing, ...(closing.length ? [''] : [])].join('\n');
}

/**
 * Help rows for positional arguments: `<name>` when required, else `[name]`, with the placeholder in place of
 * the name, and `...` after a variadic one. A raw placeholder, and choices without a placeholder, read as is (`a|b`) when required,
 * else in brackets (`[a|b]`).
 * A default is added to the description as `(default: value)`, the value in the default style.
 */
export function argRows(args: readonly ArgInfo[]): Row[] {
  return args.map((a) => {
    const dflt: StyledPart[] = a.default !== undefined ? ['(default: ', ['cliDefault', a.default], ')'] : [];
    const description = a.description !== undefined && plain(a.description) ? parts(a.description) : [];
    return row(argLabel(a), [...description, ...(description.length && dflt.length ? [' '] : []), ...dflt], a.name);
  });
}

/**
 * An argument's label in pieces: `<name>`, or `<placeholder>`, in the placeholder style (`<` and `>` included), a
 * raw placeholder or the choices as is, each choice in the enum style; an optional argument's label in brackets
 * (`[<name>]`, `[md|code-refs]`), the brackets as modifiers. The `...` of a variadic argument is in the placeholder
 * style inside `<` and `>` (`<capability...>`), else in the modifier style (`a|b...`).
 */
function argLabel(a: ArgInfo): StyledPart[] {
  // The variadic `...` belongs to the placeholder inside `<...>`, and is a modifier after a label read as is.
  const label: StyledPart[] =
    a.placeholderRaw !== undefined ? [...parts(a.placeholderRaw), ...argRepeats(a, 'cliModifier')]
      : a.placeholder === undefined && a.choices ? [...choicePieces(a.choices), ...argRepeats(a, 'cliModifier')]
        : placeholder(a.placeholder ?? a.name, argRepeats(a, 'cliPlaceholder'));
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
  return usageTokens(cmd, path).map((tokens) => render(joinPieces(tokens.map((t) => t.pieces), ' '), fmt));
}

/** A part of a usage line that wrapping never splits: the command path, an argument or an option. */
export interface UsageToken {
  pieces: StyledPart[];
  /** The command the line is for, after `tg`. */
  path: readonly string[];
  /** The `name` of the row that describes the argument or option; none for the command path. */
  name?: string;
}

/** Usage lines as tokens: the command path, then each argument label and each option. */
function usageTokens(cmd: Command, path: readonly string[]): UsageToken[][] {
  if (cmd.subCommands) return subCommandEntries(cmd.subCommands).filter(([, sub]) => !isHelpTopic(sub)).flatMap(([name, sub]) => usageTokens(sub, name ? [...path, name] : path));
  const options = optionGroups(byDeprecation(cmd.flags ?? {})[0]).map(([info, names, name]): UsageToken => {
    const token = [...joinPieces(names, '|'), ...optionValue(info)];
    return { pieces: info.required ? token : optional(token), path, name };
  });
  return [[{ pieces: commandPath(path), path }, ...(cmd.args ?? []).map((a): UsageToken => ({ pieces: argLabel(a), path, name: a.name })), ...options]];
}

/** Width of the `Usage: ` and `usage: ` prefixes that usage lines follow. */
const USAGE_PREFIX_WIDTH = 'Usage: '.length;

/**
 * Tokens joined with spaces and wrapped between them so that, starting `start` columns in, no line is wider than
 * `LINE_WIDTH`. The first token always stands on the first line, and a token is never split: one too wide for any
 * line overflows it, and the next token starts a new line.
 */
function wrapTokens(tokens: readonly (readonly StyledPart[])[], start: number): StyledPart[][] {
  const lines: StyledPart[][] = [];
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
function wrapUsage(tokens: readonly StyledPart[][], start: number): StyledPart[][] {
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
  return joinUsage(wrappedUsage(cmd, path), fmt);
}

/** Usage lines wrapped to fit after a `Usage: ` prefix. */
function wrappedUsage(cmd: Command, path: readonly string[]): StyledPart[][] {
  return usageTokens(cmd, path).flatMap((tokens) => wrapUsage(tokens.map((t) => t.pieces), USAGE_PREFIX_WIDTH));
}

/** Usage lines as text, the later ones indented under the first. */
function joinUsage(lines: readonly (readonly StyledPart[])[], fmt?: Formatter<StyleOptions>): string {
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
  const tokens = aliases.map((a, i): StyledPart[] => [['cliCommand', a], ...(i < aliases.length - 1 ? [','] : [])]);
  return wrapTokens(tokens, prefix.length).map((line, i) =>
    `${i ? ' '.repeat(prefix.length) : `${render([['cliHeading', prefix.trimEnd()]], fmt)} `}${render(line, fmt)}`);
}

/** Help rows for exit codes, in ascending order: the code in the enum style and what it means. */
// @tg: implements:: [[openspec:tg-cli#Help, version and usage errors]]
export function exitCodeRows(exitCodes: Record<number, StyledText>): Row[] {
  return Object.entries(exitCodes)
    .map(([code, description]) => [Number(code), description] as const)
    .sort(([a], [b]) => a - b)
    .map(([code, description]) => row([['cliEnum', String(code)]], description));
}

/** What the help of a command says, before it is laid out: for a terminal by `commandHelpText`, for the website by `site/src/cli-help.ts`. */
export interface CommandHelp {
  /** Usage lines, each wrapped to fit `LINE_WIDTH` after `Usage: `. */
  usage: StyledPart[][];
  /** The same lines before wrapping, for a layout that wraps them itself. */
  usageTokens: UsageToken[][];
  /** Aliases by their full path (`tg ontology c`). */
  aliases: string[];
  summary: StyledText;
  /** The paragraph below the summary, when the command has one. */
  description?: StyledText;
  /** Every section with rows, in the order help shows them. */
  sections: [title: string, rows: Row[]][];
}

/**
 * Help for one command or sub-command: usage, its aliases by their full path (`tg ontology c`), summary, description, its sub-commands (those without a group under
 * `Subcommands`, then a section per group, as `commandSections` orders them; the sub-commands keep their declared order),
 * the help topics among them under `Additional help topics`, arguments,
 * options (those without a group, then a section per option group, sorted by name, then the deprecated ones), then
 * the global options it does not override, then its exit codes, then its `See also:` entries (`seeAlsoRows`, described
 * by what `resolve` finds). `path` is how it is called (`['ontology', 'export']`).
 * The description, arguments, options, exit codes and `See also:` entries of a command with a main command (`subCommands['']`) are
 * those of the main command; a command declares a description, exit codes or `See also:` entries on itself when its main command does not.
 */
// @tg: implements:: [[cli#Help]] {reviewed: "fp:2d5b37beabdd"}
// @tg: implements:: [[openspec:tg-cli#See also]] {reviewed: "fp:c6ee147b2491"}
export function commandHelp(cmd: Command, globalFlags: Record<string, FlagInfo>, path: readonly string[] = [cmd.name], resolve?: HelpLinkResolver): CommandHelp {
  const self = cmd.subCommands?.[''] ?? cmd;
  const [own, ownDeprecated] = byDeprecation(self.flags ?? {});
  const [globals, globalsDeprecated] = byDeprecation(Object.fromEntries(Object.entries(globalFlags).filter(([name]) => !(name in (self.flags ?? {})))));
  const subs = subCommandLabels(cmd.subCommands ?? {}, path);
  // The main command is listed only beside other sub-commands; alone it is the command itself (`tg help`).
  const commands = subs.filter(([, c]) => !isHelpTopic(c));
  const sections: [string, Row[]][] = [
    ...commandSections(commands.length > 1 ? commands : commands.filter(([, c]) => c !== cmd.subCommands?.['']), false, 'Subcommands'),
    [TOPICS_HEADING, topicRows(subs.filter(([, c]) => isHelpTopic(c)).map(([, c]) => c))],
    ['Arguments', argRows(self.args ?? [])],
    ...optionSections(own),
    ['Deprecated options', optionRows(ownDeprecated)],
    ['Global options', optionRows(globals)],
    ['Deprecated global options', optionRows(globalsDeprecated)],
    ['Exit codes', exitCodeRows(self.exitCodes ?? cmd.exitCodes ?? {})],
    [SEE_ALSO_HEADING, seeAlsoRows(self.seeAlso ?? cmd.seeAlso ?? [], resolve)],
  ];
  return {
    usage: wrappedUsage(cmd, path),
    usageTokens: usageTokens(cmd, path),
    aliases: [
      ...(cmd.aliases ?? []).map((a) => [...path.slice(0, -1), a]),
      ...[cmd, cmd.subCommands?.['']].flatMap((c) => c?.globalAliases ?? []).map((a) => [a]),
    ].map((words) => ['tg', ...words].join(' ')),
    summary: cmd.summary,
    description: self.description ?? cmd.description,
    sections: sections.filter(([, rows]) => rows.length),
  };
}

/** `commandHelp` as `tg help <command>` prints it: usage, aliases, summary, description, then the sections, all in one aligned column. */
// @tg: implements:: [[cli#Help]]
// @tg: implements:: [[openspec:tg-cli#Colored help]]
export function commandHelpText(cmd: Command, globalFlags: Record<string, FlagInfo>, path: readonly string[] = [cmd.name], fmt?: Formatter<StyleOptions>, resolve?: HelpLinkResolver): string {
  const { usage, aliases, summary, description, sections } = commandHelp(cmd, globalFlags, path, resolve);
  // One column for every section, so the descriptions line up.
  const width = labelWidth(sections.flatMap(([, rows]) => rows));
  return [
    `${render([['cliHeading', 'Usage:']], fmt)} ${joinUsage(usage, fmt)}`,
    ...aliasLines(aliases, fmt),
    '',
    ...summaryLines(summary, fmt),
    '',
    ...(description === undefined ? [] : [...summaryLines(description, fmt), '']),
    ...sectionLines(sections, width, fmt),
  ].join('\n');
}
