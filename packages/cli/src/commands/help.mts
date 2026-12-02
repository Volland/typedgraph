import { printHelp, register, type Command } from '../cli.mjs';

// @tg: implements:: [[openspec:tg-cli#Help, version and usage errors]]
export const help: Command = {
  name: 'help',
  summary: 'Show the options of a command (tg help <command>), or this overview',
  usage: 'help [command...]',
  args: [{ name: 'command', kind: 'string', variadic: true, description: 'command, then sub-commands, to describe (default: all commands)' }],
  noProject: true,
  run: (ctx, args) => printHelp(args[0], ctx),
};

register(help);
