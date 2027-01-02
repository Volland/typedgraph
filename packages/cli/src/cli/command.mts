import type { ArgInfo, FlagInfo, ParsedArgs, ParsedFlags } from './args.mjs';
import type { Ctx } from './context.mjs';
import type { Formatter, StyleOptions } from '../colors.mjs';
import type { GLOBAL_FLAGS } from '../cli.mjs';
import type { StyledText } from './styling.mjs';

/** What a `See also:` entry points at: a command, listed as `tg <command> <subcommand>`, or a help topic, as `tg help <topic>`. */
export type HelpTopicKind = 'topic' | 'command';

/**
 * One `See also:` entry: a command by its path after `tg` (`['ontology', 'check']`), or a help topic by its name
 * (`['aliases']`). Help lists it with the summary of what it points at.
 */
export type HelpTopicLink = { type: HelpTopicKind; target: string[] };

export interface Command {
  name: string;
  /**
   * Other names the command can be invoked by (`tg ls` for `tg locate`), wherever its name is accepted: at the top
   * level, as a sub-command and in `tg help`. Help lists them by their full path (`tg ls`) under `Aliases:` and names the command by `name`.
   */
  aliases?: string[];
  /**
   * Top-level words that stand for this command's whole path (`tg drift` for `tg requirements drift`): the CLI
   * replaces such a word with the path before dispatch, so options, usage errors and help are the target's. A
   * top-level command and its aliases win over a global alias. Help lists them on the target's `Aliases:` line as
   * `tg <alias>` and in `tg help aliases`, never in `tg --help`. On a main command (`subCommands['']`) the alias
   * stands for the parent's path.
   */
  globalAliases?: string[];
  /** One line on what the command does, in help and command lists; styled pieces follow the conventions of `st`. */
  summary: StyledText;
  /**
   * A short paragraph below the summary in the command's own help, for what the summary has no room for: what the
   * command reads and writes, and when to use it. Command lists leave it out. A command with a main command
   * (`subCommands['']`) shows the main command's, else its own.
   */
  description?: StyledText;
  /**
   * Help section that lists this command (`Search and read`); a command without one is listed under `Commands:`
   * (`Subcommands:` in its parent's help), and each group gets a section of its own after it, headed by the group's
   * summary and in the order of `ALL_GROUPS`; a group missing there is headed by its name and comes first.
   */
  group?: string;
  /** Options of this command. Keys that share one `FlagInfo` object are aliases (`-h, --help`). */
  flags?: Record<string, FlagInfo>;
  /** Positional arguments, in order; `run()` refuses any beyond them as a usage error. */
  args?: ArgInfo[];
  /** Arguments beyond the declared ones are no usage error, for this command and its sub-commands: exit 2 from `tg hook` would block the agent. */
  ignoresExtraArgs?: true;
  /**
   * Sub-commands selected by the words after the command (`tg ontology export`, `tg hook claude Stop`). `run()`
   * dispatches to the deepest one the words name and parses only that one's `flags`. The key `''` holds the main
   * command (`{ name: '', run }`), which runs when the words select no other sub-command (`tg ontology`); help
   * lists it first, under the parent's own path, and shows its arguments and options as the parent's.
   */
  subCommands?: Record<string, Command>;
  /**
   * Exit codes of the command and what each means (`{ [EXIT_OK]: 'all checks passed' }`); help lists them under
   * `Exit codes:`, in ascending order, after every other section. A command with a main command (`subCommands['']`)
   * shows the main command's, else its own.
   */
  exitCodes?: Record<number, StyledText>;
  /**
   * Related commands and help topics; help lists them under `See also:`, after every other section, in the order
   * given, each with the summary of what it points at. A command with a main command (`subCommands['']`) shows the
   * main command's, else its own; a help topic shows its own after its text.
   */
  seeAlso?: HelpTopicLink[];
  /** Commands that work without a project (init, gen); a sub-command works without one when any command on its path does. */
  noProject?: boolean;
  /** Whether the command shows only what `Io.role` sees; one without this is refused when a role is set. */
  supportsRole?: true;
  /**
   * Runs the command with the arguments after its path. A command has either `run` or `subCommands`, never both:
   * a command with sub-commands runs through its main command, `subCommands['']`. When the words name no
   * sub-command, the main command of the nearest command on the path that has one gets the remaining words, and
   * with none the usage lines are a usage error (exit 2).
   */
  run?(ctx: Ctx, args: string[], flags: Map<string, string | true>): Promise<number> | number;
  /**
   * Makes the command a help topic rather than one that runs: the text `tg help <name>` prints, styled with `fmt`
   * when it is given. A topic is declared as a sub-command of `help`, has neither `run` nor `subCommands`, gets no
   * usage line, and `tg help` lists it under `Additional help topics:`.
   */
  help?(fmt?: Formatter<StyleOptions>): string;
}

/** Whether a command is a help topic (`Command.help`) rather than one that runs. */
export function isHelpTopic(cmd: Command): boolean {
  return cmd.help !== undefined;
}

/** A command's own declaration of a global option replaces the global one, in parsing and in the types of `run`'s flags. */
export function command<
  const A extends ArgInfo[],
  const F extends Record<string, FlagInfo>,
>(
  command: Omit<Command, "args" | "flags" | "run"> & {
    args?: A;
    flags?: F;
    run?(ctx: Ctx, args: string[], flags: NoInfer<ParsedFlags<F & Omit<typeof GLOBAL_FLAGS, keyof F>>>): Promise<number> | number;
  }
): (Omit<Command, "args" | "flags"> & { args: A; flags: F; }) {
  if (command.run && command.subCommands) {
    throw new Error(`command "${command.name}" declares both run and subCommands; declare its main command as subCommands['']`);
  }
  if (command.help && (command.run || command.subCommands)) {
    throw new Error(`help topic "${command.name}" declares help together with run or subCommands; a topic only prints its help`);
  }
  return {
    ...command,
    args: command.args ?? [] as unknown as A,
    flags: command.flags ?? {} as F,
    run: command.run as any,
  };
};
