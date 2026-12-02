import { resolve } from 'node:path';
import { parseArgs, type ArgInfo, type FlagInfo } from './args.mjs';
import { commandHelpText, helpText, usageText } from './help.mjs';

export type { ArgInfo, FlagInfo };
import { findRoot, hasProject } from './root.mjs';

declare const __TG_VERSION__: string;
export const VERSION = typeof __TG_VERSION__ === 'string' ? __TG_VERSION__ : 'dev';

/** Exit codes: findings are not errors in the tool itself. */
export const EXIT_OK = 0;
// @tg: implements:: [[openspec:tg-cli#Output and exit codes]]
export const EXIT_FINDINGS = 1;
export const EXIT_ERROR = 2;

export interface Io {
  cwd: string;
  out: (text: string) => void;
  err: (text: string) => void;
  env: Record<string, string | undefined>;
  /** Network access for embeddings; injectable so tests never touch a real server. */
  fetch?: typeof fetch;
  /** Whole standard input, for hooks; absent when none is piped. */
  stdin?: () => string;
  /** Ask the person at the terminal for a line; absent when stdin or stdout is not a terminal, so commands never block. */
  ask?: (question: string) => Promise<string>;
  /** Let the person at the terminal tick items in a checklist; absent outside a terminal, like `ask`. */
  choose?: (title: string, items: { id: string; label: string; checked: boolean }[]) => Promise<string[]>;
  /** Let the person at the terminal pick one item; absent outside a terminal, like `ask`. */
  select?: (title: string, items: { id: string; label: string }[]) => Promise<string>;
  /** Run an external program in `cwd` with the terminal attached and return its exit code; absent in hosts that cannot, so installers are only suggested. */
  exec?: (argv: string[], cwd: string) => Promise<number>;
  /** Newest published version of tg, for the update check of `init` and `upgrade`; absent in hosts and tests that must not reach the registry. */
  latestVersion?: () => Promise<string | null>;
  /** Version of the running tg; defaults to the build's. */
  version?: string;
}

export interface Ctx extends Io {
  /** Project root; commands that need one never see null. */
  root: string;
  json: boolean;
  verbose: boolean;
}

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

const HELP_FLAG: FlagInfo = { kind: 'bool', description: 'show help' };
const VERSION_FLAG: FlagInfo = { kind: 'bool', description: 'print the version' };

const GLOBAL_FLAGS: Record<string, FlagInfo> = {
  dir: { kind: 'string', placeholder: 'path', description: 'project root (default: nearest lat.md/, tg.md/ or .tg/ above the cwd)' },
  json: { kind: 'bool', description: 'machine-readable output' },
  'no-color': { kind: 'bool', description: 'disable color' },
  verbose: { kind: 'bool', description: 'extra diagnostics' },
  version: VERSION_FLAG,
  V: VERSION_FLAG,
  help: HELP_FLAG,
  h: HELP_FLAG,
};

const registry: Command[] = [];

export function register(...cmds: Command[]): void {
  for (const c of cmds) if (!registry.some((r) => r.name === c.name)) registry.push(c);
}

export function commands(): readonly Command[] {
  return registry;
}

/** Run the CLI; returns the exit code and never throws. */
// @tg: implements:: [[openspec:tg-cli#Output and exit codes]]
export async function run(argv: string[], io: Io): Promise<number> {
  try {
    const first = argv.findIndex((a) => !a.startsWith('-') && !isFlagValue(argv, a));
    const top = first === -1 ? undefined : registry.find((c) => c.name === argv[first]);
    const path = top ? selectSubCommands(argv, top) : [];
    // The nearest command on the path that runs; its options are the ones parsed.
    let runs = path.length - 1;
    while (runs >= 0 && !path[runs]!.run) runs--;
    const parsed = parseArgs(argv, { ...GLOBAL_FLAGS, ...(path[runs === -1 ? path.length - 1 : runs]?.flags ?? {}) });
    if (parsed.flags.has('version') || parsed.flags.has('V')) {
      io.out(`${VERSION}\n`);
      return EXIT_OK;
    }
    const name = parsed.positionals[0];
    if (!name || parsed.flags.has('help') || parsed.flags.has('h')) {
      // Words after the command select sub-commands while they match; the rest are its arguments.
      return printHelp(parsed.positionals, io, false);
    }
    if (parsed.errors.length) {
      io.err(`${parsed.errors.join('\n')}\n`);
      return EXIT_ERROR;
    }
    if (!top) {
      io.err(`unknown command "${name}"; run tg --help\n`);
      return EXIT_ERROR;
    }
    const command = path[runs];
    if (!command?.run) {
      const leaf = path[path.length - 1]!;
      io.err(`usage: ${usageText(leaf, parsed.positionals.slice(0, path.length))}\n`);
      return EXIT_ERROR;
    }
    const noProject = path.some((c) => c.noProject);
    const dirFlag = parsed.flags.get('dir');
    let root: string | null;
    if (typeof dirFlag === 'string') {
      root = resolve(io.cwd, dirFlag);
      if (!noProject && !hasProject(root)) {
        io.err(`${root} has no lat.md/, tg.md/ or .tg/; run tg init\n`);
        return EXIT_ERROR;
      }
    } else {
      root = findRoot(io.cwd);
      if (!root && !noProject) {
        io.err('no lat.md/, tg.md/ or .tg/ found here or above; run tg init\n');
        return EXIT_ERROR;
      }
    }
    const ctx: Ctx = { ...io, root: root ?? resolve(io.cwd), json: parsed.flags.has('json'), verbose: parsed.flags.has('verbose') };
    return await command.run(ctx, parsed.positionals.slice(runs + 1), parsed.flags);
  } catch (e) {
    io.err(`tg: ${e instanceof Error ? e.message : String(e)}\n`);
    return EXIT_ERROR;
  }
}

/**
 * `tg --help`, `tg <command> [sub-command...] --help` and `tg help [command...]`. With `strict`
 * (the help command) every name must select a sub-command; otherwise names after the last match are arguments.
 * An unknown command is a usage error.
 */
// @tg: implements:: [[cli#Help]]
export function printHelp(names: readonly string[], io: Pick<Io, 'out' | 'err'>, strict = true): number {
  if (!names.length) {
    io.out(helpText(registry, GLOBAL_FLAGS));
    return EXIT_OK;
  }
  let cmd = registry.find((c) => c.name === names[0]);
  let depth = 1;
  for (; cmd && depth < names.length; depth++) {
    const sub = cmd.subCommands?.[names[depth]!];
    if (!sub) break;
    cmd = sub;
  }
  if (!cmd || (strict && depth < names.length)) {
    io.err(`unknown command "${names.slice(0, depth + 1).join(' ')}"; run tg --help\n`);
    return EXIT_ERROR;
  }
  io.out(commandHelpText(cmd, GLOBAL_FLAGS, names.slice(0, depth)));
  return EXIT_OK;
}

/**
 * The command and the sub-commands that the words after it select, outermost first: each next positional that
 * names a sub-command of the last one. Options are skipped with the flags of the whole sub-command tree, so an
 * option before a sub-command's name does not hide it.
 */
// @tg: implements:: [[openspec:tg-cli#Sub-command dispatch]]
export function selectSubCommands(argv: string[], top: Command): Command[] {
  const { positionals } = parseArgs(argv, { ...GLOBAL_FLAGS, ...treeFlags(top) });
  const path = [top];
  for (let sub = subCommandOf(top, positionals[1]); sub; sub = subCommandOf(sub, positionals[path.length])) path.push(sub);
  return path;
}

function subCommandOf(cmd: Command, name: string | undefined): Command | undefined {
  return name !== undefined && cmd.subCommands && Object.hasOwn(cmd.subCommands, name) ? cmd.subCommands[name] : undefined;
}

function treeFlags(cmd: Command): Record<string, FlagInfo> {
  return Object.assign({}, ...Object.values(cmd.subCommands ?? {}).map(treeFlags), cmd.flags);
}

// `--dir x check`: x is a flag value, not the command.
function isFlagValue(argv: string[], a: string): boolean {
  const i = argv.indexOf(a);
  return i > 0 && argv[i - 1] === '--dir';
}
