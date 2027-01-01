// The help of a tg command as Markdown, made from the declarations `tg help <command>` prints, so the two never differ.
import { commands, GLOBAL_FLAGS, resolveHelpLink, type Command } from '../../packages/cli/src/cli.mjs';
import { commandHelp, optionRows, type Row } from '../../packages/cli/src/cli/help.mjs';
import { parts, plain, type StyledPart, type StyledText } from '../../packages/cli/src/cli/styling.mjs';
import '../../packages/cli/src/commands/index.mjs';

const code = (text: string) => `\`${text}\``;
const escape = (text: string) => text.replace(/[!-/:-@[-`{-~]/g, '\\$&');

/** Styled text as Markdown: what the terminal colors becomes code, such as an option or a command. Pieces that touch, or have only a space between them, share one code span. */
function markdown(text: StyledText): string {
  const pieces = parts(text);
  const runs: { styled: boolean; text: string }[] = [];
  pieces.forEach((piece: StyledPart, i) => {
    const next = pieces[i + 1];
    const last = runs.at(-1);
    const styled = typeof piece !== 'string' || (/^ ?$/.test(piece) && last?.styled === true && next !== undefined && typeof next !== 'string');
    const value = typeof piece === 'string' ? piece : piece[1];
    if (last?.styled === styled) last.text += value;
    else runs.push({ styled, text: value });
  });
  return runs.map((run) => (run.styled ? code(run.text) : escape(run.text))).join('');
}

/** A table without a heading row. */
const table = (rows: readonly Row[]) => ['| | |', '| --- | --- |', ...rows.map((row) => `| ${[code(row.label), markdown(row.description)].map((cell) => cell.replace(/\\?\|/g, '\\|')).join(' | ')} |`)].join('\n');

/** The element the style sheet lays the tables out in. */
const block = (...paragraphs: string[]) => ['<div class="command-help">', ...paragraphs, '</div>'].join('\n\n');

function find(path: readonly string[]): Command | undefined {
  const [name, ...rest] = path;
  return rest.reduce<Command | undefined>((command, word) => command?.subCommands?.[word], commands().find((c) => c.name === name));
}

/**
 * The help of `tg <command>`, or the global options for a bare `tg`. Other help leaves the global options out, as they are
 * the same for every command.
 */
// @tg: implements:: [[openspec:website#Command help from the command line]]
export function helpMarkdown(line: string): string {
  const [tg, ...path] = line.trim().split(/\s+/);
  const command = find(path);
  if (tg !== 'tg' || (path.length && !command)) throw new Error(`"${line}" is not a tg command`);
  if (!command) return block(table(optionRows(GLOBAL_FLAGS)));
  const { usage, aliases, summary, sections } = commandHelp(command, {}, path, resolveHelpLink);
  return block(
    `${markdown(summary)}.`,
    `\`\`\`text\n${usage.map((tokens) => plain(tokens)).join('\n')}\n\`\`\``,
    ...(aliases.length ? [`Also: ${aliases.map(code).join(', ')}`] : []),
    ...sections.flatMap(([title, rows]) => [`**${title}**`, table(rows)]),
  );
}
