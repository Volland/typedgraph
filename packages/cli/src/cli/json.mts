import { st } from '@typedgraph/core';
import { flag } from './args.mjs';

/** How `--json` output is laid out: `pretty` indents, `minify` has no whitespace, `compact` is `minify` for now. */
export type JsonFormat = 'pretty' | 'compact' | 'minify';

/** The formats `--json` takes; `--json` alone is the first. */
export const JSON_FORMATS = ['pretty', 'compact', 'minify'] as const satisfies readonly JsonFormat[];

/**
 * A value as JSON for `--json` output, laid out as `format` says (`ctx.jsonFormat`; indented by default), without the
 * `messageParts` that findings carry for colored text, so JSON output is the same whether or not a message was marked.
 * `compact` is the same as `minify` for now.
 */
// @tg: implements:: [[cli#JSON output]]
// @tg: implements:: [[openspec:tg-cli#Output and exit codes]]
export const toJson = (value: unknown, format: JsonFormat = 'pretty'): string =>
  JSON.stringify(value, (key, v: unknown) => (key === 'messageParts' ? undefined : v), format === 'pretty' ? 2 : undefined);

/**
 * The `--json` option, `--json` alone meaning `defaultChoice`. The global one means `pretty`; a command whose output
 * scripts and agents read line by line declares its own with `minify` (`tg locate`, `tg search`, `tg cypher`).
 */
// @tg: implements:: [[cli#JSON output]]
export const jsonFlag = <const D extends JsonFormat>(defaultChoice: D) =>
  flag({
    kind: 'choice-bool',
    choices: JSON_FORMATS,
    defaultChoice,
    placeholder: 'format',
    description: st`machine-readable JSON output: ${st.value(defaultChoice)} (the default), ${st.join(JSON_FORMATS.filter((f) => f !== defaultChoice).map(st.value), ', ', ' or ')}`,
  });
