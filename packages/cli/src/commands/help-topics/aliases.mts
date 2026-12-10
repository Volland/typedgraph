import { command, commands, helpTopics } from '../../cli.mjs';
import { topicText, type Row } from '../../cli/help.mjs';
import { st } from '../../cli/styling.mjs';
import { commandPaths } from './commands.mjs';

const byLabel = (a: Row, b: Row) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0);

/** Rows of command aliases: the path with the alias in place of the name (`ontology chk`), and the path it stands for. */
export function commandAliasRows(): Row[] {
  return commandPaths(commands())
    .flatMap(([path, c]) => {
      const parent = path.split(' ').slice(0, -1);
      return (c.aliases ?? []).map((alias): Row => {
        const label = [...parent, alias].join(' ');
        return { label, pieces: [['cliCommand', label]], description: st`${st.cmd(`tg ${path}`)}` };
      });
    })
    .sort(byLabel);
}

/** Rows of help topic aliases: the alias and the topic it shows. */
export function topicAliasRows(): Row[] {
  return helpTopics()
    .flatMap((t) => (t.aliases ?? []).map((alias): Row => ({ label: alias, pieces: [['cliTopic', alias]], description: st`${st.cmd('tg help')} ${st.topic(t.name)}` })))
    .sort(byLabel);
}

/** `tg help aliases`: every alias of a command, a sub-command or a help topic, and what it stands for. */
// @tg: implements:: [[openspec:tg-cli#Help topics]]
export const aliasesTopic = command({
  name: 'aliases',
  aliases: ['alias'],
  summary: 'Alternative names for commands and help topics',
  help: (fmt) => {
    const commandRows = commandAliasRows();
    return topicText(
      'Other names for commands, sub-commands and help topics, and what each stands for.',
      [['Command aliases', commandRows], ['Help topic aliases', topicAliasRows()]],
      fmt,
      commandRows.length ? [] : ['No command declares aliases.'],
    );
  },
});
