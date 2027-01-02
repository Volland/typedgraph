// The help of a tg command as HTML, made from the declarations `tg help <command>` prints, so the two never differ.
import { commands, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, GLOBAL_FLAGS, resolveHelpLink, type Command } from '../../packages/cli/src/cli.mjs';
import { commandHelp, optionRows, TOPICS_HEADING, type Row, type TopicContent, type UsageToken } from '../../packages/cli/src/cli/help.mjs';
import { parts, plain, type StyledPart, type StyledText } from '../../packages/cli/src/cli/styling.mjs';
import '../../packages/cli/src/commands/index.mjs';
import { CONFIG_FILE_HELP } from '../../packages/cli/src/commands/help-topics/config-file.mjs';
import { DIAGNOSTICS_HELP } from '../../packages/cli/src/commands/help-topics/diagnostics.mjs';
import { THEMES_HELP } from '../../packages/cli/src/commands/help-topics/themes.mjs';

/** The help topics with a page of their own, by the command that prints them. */
const TOPICS: Record<string, { content: TopicContent; page: string }> = {
  'tg help config-file': { content: CONFIG_FILE_HELP, page: 'cli/topics/configuration' },
  'tg help diagnostics': { content: DIAGNOSTICS_HELP, page: 'cli/topics/finding-codes' },
  'tg help themes': { content: THEMES_HELP, page: 'cli/topics/theming' },
};

const EXIT_NAMES: Record<string, string> = { [EXIT_OK]: 'EXIT_OK', [EXIT_FINDINGS]: 'EXIT_FINDINGS', [EXIT_ERROR]: 'EXIT_ERROR' };
const CHEVRON = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 4 5 5-5 5"></path></svg>';

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** A piece in the class of its style (`cliFlag` -> `cli-flag`), which the style sheet colors. A long list of choices may break after each `|`. */
const piece = (part: StyledPart) => (typeof part === 'string' ? escape(part).replaceAll('|', '|<wbr>') : `<span class="${part[0].replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}">${escape(part[1])}</span>`);
/** Pieces as code. One that names a help topic with a page leads there, with an address below `docs:`, which site/markdown.mjs makes relative to the page. */
const code = (pieces: readonly StyledPart[], command = plain(pieces)) => {
  const html = `<code>${pieces.map(piece).join('')}</code>`;
  return TOPICS[command] ? `<a href="docs:${TOPICS[command].page}">${html}</a>` : html;
};

/** Styled text, where what the terminal colors is code, such as an option or a command. Pieces that touch, or have only a space between them, share one code element. */
function text(styled: StyledText): string {
  const pieces = parts(styled);
  const runs: { code: boolean; pieces: StyledPart[] }[] = [];
  pieces.forEach((part, i) => {
    const next = pieces[i + 1];
    const last = runs.at(-1);
    const isCode = typeof part !== 'string' || (/^ ?$/.test(part) && last?.code === true && next !== undefined && typeof next !== 'string');
    if (last?.code === isCode) last.pieces.push(part);
    else runs.push({ code: isCode, pieces: [part] });
  });
  return runs.map((run) => (run.code ? code(run.pieces) : escape(plain(run.pieces)))).join('');
}

/** An exit code with its name, such as `0 (EXIT_OK)`. */
const withName = (code: string): StyledPart[] => (EXIT_NAMES[code] ? [code, ' ', ['cliModifier', `(${EXIT_NAMES[code]})`]] : [code]);

/** The id of the row that describes an option (`tg-check--json`) or an argument (`tg-check-arg-scope`) of a command. */
const rowId = (path: readonly string[], name: string) => ['tg', ...path].join('-').toLowerCase() + (name.startsWith('-') ? name : `-arg-${name}`);

const table = (rows: readonly Row[], path: readonly string[], topics = false) =>
  ['<table><tbody>', ...rows.map((row) => `<tr${row.name === undefined ? '' : ` id="${escape(rowId(path, row.name))}"`}><td>${code(row.pieces ?? [row.label], topics ? `tg help ${row.label}` : undefined)}</td>\n<td>${text(row.description)}</td></tr>`), '</tbody></table>'].join('\n');

/** A usage line, which the style sheet wraps between its parts. Each argument and option leads to its row. */
function usageLine([command, ...rest]: UsageToken[]): string {
  const link = ({ pieces, path, name }: UsageToken) => `<span class="part"><a href="#${escape(rowId(path, name!))}">${pieces.map(piece).join('')}</a></span>`;
  return `<code class="usage" style="--path: ${plain(command!.pieces).length + 1}">${[command!.pieces.map(piece).join(''), ...rest.map(link)].join(' ')}\n</code>`;
}

/** The element the style sheet lays the help out in. Without blank lines, which would end the HTML in Markdown. */
const block = (...html: string[]) => ['<div class="command-help">', ...html, '</div>'].join('\n');

function find(path: readonly string[]): Command | undefined {
  const [name, ...rest] = path;
  return rest.reduce<Command | undefined>((command, word) => command?.subCommands?.[word], commands().find((c) => c.name === name));
}

/** A title and its rows. */
const titled = (title: string, rows: readonly Row[], path: readonly string[]) => `<p><strong>${escape(title)}</strong></p>\n${table(rows, path, title === TOPICS_HEADING)}`;

/** A section of a help topic, as Markdown with a heading, so that the sidebar lists it. What the title says in brackets goes below it. */
function topicSection(title: string, rows: readonly Row[], path: readonly string[]): string {
  const [, heading, note] = /^(.*?)(?: \((.*)\))?$/.exec(title)!;
  return `## ${heading}\n\n${block(...(note ? [`<p>${escape(note[0]!.toUpperCase() + note.slice(1))}.</p>`] : []), table(rows, path))}`;
}

/** What the exit codes mean in general, from lines such as `0 success`, in the table a command's exit codes have. */
export function exitCodesHtml(lines: string): string {
  const rows = lines.trim().split('\n').map((line): Row => {
    const [, code = '', description = ''] = /^(\d+) +(.+)$/.exec(line) ?? [];
    if (!EXIT_NAMES[code]) throw new Error(`"${line}" does not start with an exit code of tg`);
    return { label: code, pieces: withName(code), description };
  });
  return block(table(rows, []));
}

/**
 * The help of `tg <command>` or of a help topic with a page, or the global options for a bare `tg`. Other help leaves the global options out, as they are
 * the same for every command. What a page adds about the command goes between the two parts.
 */
// @tg: implements:: [[openspec:website#Command help from the command line]]
export function helpHtml(line: string): { intro: string; tables: string } {
  const [tg, ...path] = line.trim().split(/\s+/);
  const topic = TOPICS[line.trim()]?.content;
  if (topic) return { intro: block(...topic.intro.map((paragraph) => `<p>${text(paragraph)}</p>`)), tables: topic.sections.map(([title, rows]) => topicSection(title, rows, path)).join('\n\n') };
  const command = find(path);
  if (tg !== 'tg' || (path.length && !command)) throw new Error(`"${line}" is not a tg command`);
  if (!command) return { intro: '', tables: block(table(optionRows(GLOBAL_FLAGS), path)) };
  const { usageTokens, aliases, summary, description, sections } = commandHelp(command, {}, path, resolveHelpLink);
  const rows = new Map(sections);
  const exitCodes = (rows.get('Exit codes') ?? []).map((row): Row => ({ ...row, pieces: withName(row.label) }));
  // Arguments and options are one list; what the command exits with is looked up rarely.
  const options = [...(rows.get('Arguments') ?? []), ...(rows.get('Options') ?? [])];
  const shown = sections.flatMap(([title, own]): [string, Row[]][] => (title === 'Exit codes' || (title === 'Options' && rows.has('Arguments')) ? [] : [title === 'Arguments' ? ['Options', options] : [title, own]]));
  return {
    intro: block(
      `<pre>${usageTokens.map(usageLine).join('')}</pre>`,
      `<p>${text(summary)}.</p>`,
      ...(description === undefined ? [] : [`<p>${text(description)}</p>`]),
      ...(aliases.length ? [`<p>Also: ${aliases.map((alias) => code([['cliCommand', alias]])).join(', ')}</p>`] : []),
    ),
    tables: block(
      ...shown.map(([title, own]) => titled(title, own, path)),
      ...(exitCodes.length ? [`<details><summary><strong>Exit codes</strong>${CHEVRON}</summary>\n${table(exitCodes, path)}\n</details>`] : []),
    ),
  };
}
