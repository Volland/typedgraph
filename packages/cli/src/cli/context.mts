import type { Formatter, StyleOptions } from '../colors.mjs';
import type { RoleScope } from '../role-scope.mjs';
import type { JsonFormat } from './json.mjs';


export interface Io {
  cwd: string;
  out: (text: string) => void;
  err: (text: string) => void;
  env: Record<string, string | undefined>;
  /**
   * The host's guess whether a person is at a terminal to answer prompts (in `main.mts`: stdin and stdout are both terminals);
   * false for scripts, CI, hooks and hosts. `--interactive` and `--no-interactive` override it, and `run` sets the result on `Ctx`.
   */
  // @tg: implements:: [[openspec:tg-cli#Interactive mode]] {reviewed: "fp:e2b351edb74d"}
  // @tg: implements:: [[cli#Interactive mode]] {reviewed: "fp:e2b351edb74d"}
  interactive: boolean;
  /** Network access for embeddings; injectable so tests never touch a real server. */
  fetch?: typeof fetch;
  /** Whole standard input, for hooks; absent when none is piped. */
  stdin?: () => string;
  /** Ask the person at the terminal for a line; `run` drops it (and `choose` and `select`) when not interactive, so commands never block. */
  ask?: (question: string) => Promise<string>;
  /** Let the person at the terminal tick items in a checklist; absent when not interactive, like `ask`. `run` passes `color` from `Ctx.color`. */
  choose?: (title: string, items: { id: string; label: string; checked: boolean; }[], options?: { color: boolean }) => Promise<string[]>;
  /** Let the person at the terminal pick one item; absent when not interactive, like `ask`. `run` passes `color` from `Ctx.color`. */
  select?: (title: string, items: { id: string; label: string; }[], options?: { color: boolean }) => Promise<string>;
  /** Run an external program in `cwd` with the terminal attached and return its exit code; absent in hosts that cannot, so installers are only suggested. */
  exec?: (argv: string[], cwd: string) => Promise<number>;
  /** Newest published version of tg, for the update check of `init` and `upgrade`; absent in hosts and tests that must not reach the registry. */
  latestVersion?: () => Promise<string | null>;
  /** Whether stdout is an interactive terminal; absent counts as not, so hosts and tests get plain text unless `FORCE_COLOR` asks for color (see `shouldColorize`). */
  isTTY?: boolean;
  /** Version of the running tg; defaults to the build's. */
  version?: string;
  /** The role the output is for, set only by `tg mcp --role`; `run` refuses commands without `supportsRole`. */
  // @tg: implements:: [[cli#Roles]]
  role?: RoleScope;
}

export interface Ctx extends Io {
  /** Project root; commands that need one never see null. */
  root: string;
  /** The folder `--dir` names, absolute; null when it is not given. `targetFolder` and the hooks read it, everything else `root`. */
  dir: string | null;
  /** Whether `--json` was given, in any of its formats. */
  json: boolean;
  /**
   * The format `--json=<format>` chose; when `--json` came alone or not at all, the `defaultChoice` of the command's
   * `json` option (`pretty` for the global one). `--format json` uses it too; pass it to `toJson`.
   */
  jsonFormat: JsonFormat;
  /**
   * The format written out after `--json=` (`--json=minify`), undefined for `--json` alone, `--json=true` or no
   * `--json`; `outputFormat` checks it against a `--format json:<format>` given beside it.
   */
  jsonFormatGiven?: JsonFormat;
  verbose: boolean;
  color: boolean;
  /**
   * Styles text with the theme chosen with `--theme` (`default` when none is), built once by `run()`. With
   * `color` off every style returns its text unchanged, so commands style through it unconditionally.
   */
  fmt: Formatter<StyleOptions>;
}
