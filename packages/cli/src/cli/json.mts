import { st } from '@typedgraph/core';
import { flag } from './args.mjs';
import type { Ctx } from './context.mjs';
import type { StyledText } from './styling.mjs';
import { UsageError } from './usage-error.mjs';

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

/** The `--format` values that ask for JSON in a given format: `json:pretty`, `json:compact` and `json:minify`. */
export const JSON_FORMAT_CHOICES = ['json:pretty', 'json:compact', 'json:minify'] as const satisfies readonly `json:${JsonFormat}`[];

/**
 * The `--format` option of a command that prints JSON among other formats: a `choice` over `choices`, which must
 * include `json`, that also takes `json:<format>` (`JSON_FORMAT_CHOICES`, hidden in help and completion, but named in
 * the description and the error message). Read it with `outputFormat`.
 */
// @tg: implements:: [[cli#JSON output#JSON formats in --format]]
export const formatFlag = <const C extends readonly string[]>(choices: C, description: StyledText) => {
  const expected = choices.map((c) => (c === 'json' ? 'json[:pretty|compact|minify]' : c));
  return flag({
    kind: 'choice',
    choices,
    hiddenChoices: JSON_FORMAT_CHOICES,
    description: st`${description}; ${st.value('json:')}${st.placeholder('<format>')} lays JSON out as ${st.flag('--json=')}${st.placeholder('<format>')} does`,
    errorMessage: (v: string) => `unknown format "${v}"; expected ${expected.slice(0, -1).join(', ')} or ${expected.at(-1)}`,
  });
};

/**
 * The output a command prints, read from its `--format` value (`given`) and `--json`: `[format, jsonFormat]`, where
 * `json:minify` is `['json', 'minify']` and any other value is itself with `ctx.jsonFormat`. Without `--format`, it is
 * `json` under `--json` and `fallback` otherwise. `--json` beside a `--format` that is not JSON (`--json --format md`)
 * asks for two outputs, and `--json=<format>` beside `--format json:<other format>` for two layouts: each is a
 * `UsageError`. `--json` alone goes with any `json:<format>`, and `--format json` follows `--json=<format>`.
 */
// @tg: implements:: [[cli#JSON output#JSON formats in --format]]
// @tg: implements:: [[cli#JSON output#Conflicting output options]]
export function outputFormat<F extends string>(
  ctx: Pick<Ctx, 'json' | 'jsonFormat' | 'jsonFormatGiven'>,
  given: F | undefined,
  fallback: Exclude<F, 'json' | `json:${string}`>,
): [Exclude<F, `json:${string}`> | 'json', JsonFormat] {
  if (given === undefined) return [ctx.json ? 'json' : (fallback as Exclude<F, `json:${string}`>), ctx.jsonFormat];
  const colon = given.indexOf(':');
  const format = (colon === -1 ? given : given.slice(0, colon)) as Exclude<F, `json:${string}`> | 'json';
  if (ctx.json && format !== 'json') throw new UsageError(`--json and --format ${given} ask for different output; give one of them`);
  if (colon === -1) return [format, ctx.jsonFormat];
  const layout = given.slice(colon + 1) as JsonFormat;
  if (ctx.jsonFormatGiven !== undefined && ctx.jsonFormatGiven !== layout) {
    throw new UsageError(`--json=${ctx.jsonFormatGiven} and --format ${given} ask for different JSON layouts; give one of them`);
  }
  return [format, layout];
}
