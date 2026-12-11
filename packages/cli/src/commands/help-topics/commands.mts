import { command, commands, isHelpTopic, type Command } from '../../cli.mjs';
import { topicText, type Row } from '../../cli/help.mjs';
import { st } from '../../cli/styling.mjs';

/**
 * Every command and sub-command by its path after `tg` (`ontology check`), each once with its summary: a main command
 * (`subCommands['']`) is its parent's path, and help topics are left out.
 */
export function commandPaths(list: readonly Command[], path: readonly string[] = []): [path: string, command: Command][] {
  return list.flatMap((c) => {
    const own = [...path, c.name];
    const subs = Object.entries(c.subCommands ?? {}).filter(([key, sub]) => key && !isHelpTopic(sub)).map(([key, sub]) => ({ ...sub, name: key }));
    return [[own.join(' '), c] as [string, Command], ...commandPaths(subs, own)];
  });
}

/** `tg help commands`: every command and sub-command in one flat list, sorted by path, without aliases. */
// @tg: implements:: [[openspec:tg-cli#Help topics]]
export const commandsTopic = command({
  name: 'commands',
  summary: 'All commands and sub-commands, in alphabetical order',
  seeAlso: [{ type: 'topic', target: ['aliases'] }],
  help: (fmt) => {
    const rows: Row[] = commandPaths(commands())
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([path, c]) => ({ label: path, pieces: [['cliCommand', path]], description: c.summary }));
    return topicText(st`Every command and sub-command of tg. Show the options of one with ${st.cmd('tg help')} ${st.placeholder('<command>')}.`, [['Commands', rows]], fmt);
  },
});
