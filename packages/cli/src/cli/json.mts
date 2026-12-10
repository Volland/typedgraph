/** How `--json` output is laid out: `pretty` indents, `minify` has no whitespace, `compact` is `minify` for now. */
export type JsonFormat = 'pretty' | 'compact' | 'minify';

/**
 * A value as JSON for `--json` output, laid out as `format` says (indented by default), without the
 * `messageParts` that findings carry for colored text, so JSON output is the same whether or not a message was marked.
 * `compact` is the same as `minify` for now.
 */
// @tg: implements:: [[openspec:tg-cli#Output and exit codes]]
export const toJson = (value: unknown, format: JsonFormat = 'pretty'): string =>
  JSON.stringify(value, (key, v: unknown) => (key === 'messageParts' ? undefined : v), format === 'pretty' ? 2 : undefined);
