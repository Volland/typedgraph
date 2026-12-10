import { command, EXIT_ERROR, EXIT_OK, printHelp, register } from '../cli.mjs';

// @tg: implements:: [[openspec:tg-cli#Help, version and usage errors]]
export const help = command({
  name: 'help',
  summary: 'Show the options of a command (tg help <command>), or this overview',
  args: [{ name: 'command', kind: 'string', variadic: true, description: 'command, then sub-commands, to describe (default: all commands)' }],
  noProject: true,
  exitCodes: {
    [EXIT_OK]: 'help printed',
    [EXIT_ERROR]: 'unknown command',
  },
  run: (ctx, args) => printHelp(args, ctx),
});

register(help);
