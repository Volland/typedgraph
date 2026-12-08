import type { Formatter, StyleOptions } from '../colors.mjs';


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
  /** Let the person at the terminal tick items in a checklist; absent outside a terminal, like `ask`. `run` passes `color` from `Ctx.color`. */
  choose?: (title: string, items: { id: string; label: string; checked: boolean; }[], options?: { color: boolean }) => Promise<string[]>;
  /** Let the person at the terminal pick one item; absent outside a terminal, like `ask`. `run` passes `color` from `Ctx.color`. */
  select?: (title: string, items: { id: string; label: string; }[], options?: { color: boolean }) => Promise<string>;
  /** Run an external program in `cwd` with the terminal attached and return its exit code; absent in hosts that cannot, so installers are only suggested. */
  exec?: (argv: string[], cwd: string) => Promise<number>;
  /** Newest published version of tg, for the update check of `init` and `upgrade`; absent in hosts and tests that must not reach the registry. */
  latestVersion?: () => Promise<string | null>;
  /** Whether stdout is an interactive terminal; absent counts as not, so hosts and tests get plain text unless `FORCE_COLOR` asks for color (see `shouldColorize`). */
  isTTY?: boolean;
  /** Version of the running tg; defaults to the build's. */
  version?: string;
}

export interface Ctx extends Io {
  /** Project root; commands that need one never see null. */
  root: string;
  json: boolean;
  verbose: boolean;
  color: boolean;
  /**
   * Styles text with the theme chosen with `--theme` (`default` when none is), built once by `run()`. With
   * `color` off every style returns its text unchanged, so commands style through it unconditionally.
   */
  fmt: Formatter<StyleOptions>;
}
