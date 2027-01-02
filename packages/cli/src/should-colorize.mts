import { WriteStream } from "node:tty";

/**
 * Whether tg colors its output. `--color` (true) turns it on and `--no-color` (false) off, whatever the environment
 * says; the parser keeps the last of them written. Otherwise
 * this mirrors node:util `styleText` for stdout, through Node's own color-depth logic: a `FORCE_COLOR` that is
 * present decides alone (`''`, `1`, `true`, `2`, `3` color, `0` and `false` do not), even over `NO_COLOR`; without
 * it, any `NO_COLOR` (empty included) turns color off, and stdout must be an interactive terminal whose environment
 * supports color (`TERM` not `dumb`, no `NODE_DISABLE_COLORS`).
 */
// @tg: implements:: [[openspec:tg-cli#Color opt-out]]
// @tg: implements:: [[openspec:tg-cli#Color by default]]
// @tg: implements:: [[openspec:tg-cli#Color override]]
export function shouldColorize(colorFlag: boolean | undefined, isTTY: boolean, env: Record<string, string | undefined>): boolean {
  if (colorFlag !== undefined) return colorFlag;
  const forced = env.FORCE_COLOR !== undefined;
  // Any NO_COLOR, empty included, turns color off unless FORCE_COLOR is set; checked here because Node 26 ignores an empty one.
  if (!forced && env.NO_COLOR !== undefined) return false;
  // With FORCE_COLOR present Node ignores NO_COLOR anyway; dropping it spares the warning Node prints about that.
  const { NO_COLOR, ...rest } = env;
  const depth = (WriteStream.prototype.getColorDepth as (env: Record<string, string | undefined>) => number).call(undefined, forced ? rest : env);
  return (forced || isTTY) && depth > 2;
}
