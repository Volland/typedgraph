import type { ArgInfo, FlagInfo } from './args.mjs';
import type { Ctx } from './context.mjs';

export interface Command {
  name: string;
  summary: string;
  /** Options of this command. Keys that share one `FlagInfo` object are aliases (`-h, --help`). */
  flags?: Record<string, FlagInfo>;
  /** Positional arguments, in order. */
  args?: ArgInfo[];
  /**
   * Sub-commands selected by the words after the command (`tg schema export`, `tg hook claude Stop`). `run()`
   * dispatches to the deepest one the words name and parses only that one's `flags`.
   */
  subCommands?: Record<string, Command>;
  /** Whether a command with sub-commands also runs without one (`tg ontology`); it then gets a usage line of its own. */
  runsAlone?: boolean;
  /** Commands that work without a project (init, gen); a sub-command works without one when any command on its path does. */
  noProject?: boolean;
  /**
   * Runs the command with the arguments after its path. A command without `run` only groups sub-commands; when
   * the words name none of them, the nearest command on the path that has a `run` gets the remaining words, and
   * with none the usage lines are a usage error (exit 2).
   */
  run?(ctx: Ctx, args: string[], flags: Map<string, string | true>): Promise<number> | number;
}
