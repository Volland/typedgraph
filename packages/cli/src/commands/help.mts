import { command, EXIT_ERROR, EXIT_OK, printHelp, register, type Command } from '../cli.mjs';
import { aliasesTopic } from './help-topics/aliases.mjs';
import { commandsTopic } from './help-topics/commands.mjs';
import { configFileTopic } from './help-topics/config-file.mjs';
import { diagnosticsTopic } from './help-topics/diagnostics.mjs';
import { embeddingsTopic } from './help-topics/embeddings.mjs';
import { themesTopic } from './help-topics/themes.mjs';
import { topicsTopic } from './help-topics/topics.mjs';
import { st } from '../cli/styling.mjs';

/**
 * The help topics, `tg help <topic>`: sub-commands of `help` that declare `help` instead of `run`. `tg help` lists them
 * under `Additional help topics:`.
 */
export const HELP_TOPICS: Command[] = [topicsTopic, commandsTopic, aliasesTopic, diagnosticsTopic, configFileTopic, embeddingsTopic, themesTopic];

// @tg: implements:: [[openspec:tg-cli#Help, version and usage errors]] {reviewed: "fp:1d91dfaee4af"}
// @tg: implements:: [[openspec:tg-cli#Help topics]] {reviewed: "fp:1d91dfaee4af"}
export const help = command({
  name: 'help',
  summary: st`Show the options of a command (${st.cmd('tg help')} ${st.placeholder('<command>')}), a help topic (${st.cmd('tg help')} ${st.placeholder('<topic>')}), or this overview`,
  noProject: true,
  subCommands: {
    '': command({
      name: '',
      summary: st`Show the options of a command (${st.cmd('tg help')} ${st.placeholder('<command>')}), a help topic (${st.cmd('tg help')} ${st.placeholder('<topic>')}), or this overview`,
      args: [{ name: 'command', kind: 'string', variadic: true, complete: 'command', description: st`command, then sub-commands, or a help topic to describe (default: all commands)` }],
      exitCodes: {
        [EXIT_OK]: 'help printed',
        [EXIT_ERROR]: 'unknown command or help topic',
      },
      run: (ctx, args) => printHelp(args, ctx),
    }),
    ...Object.fromEntries(HELP_TOPICS.map((t) => [t.name, t])),
  },
});

register(help);
