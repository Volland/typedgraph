const CODES = { bold: [1, 22], dim: [2, 22], red: [31, 39], green: [32, 39], yellow: [33, 39], cyan: [36, 39], bgGreen: [42, 49] } as const;

export type Style = Record<keyof typeof CODES, (text: string) => string>;

/** The terminal styles the command uses, which leave text as it is without `color`. Written here because `styleText` needs Node 20.12. */
export const styles = (color: boolean): Style =>
  Object.fromEntries(Object.entries(CODES).map(([name, [on, off]]) => [name, (t: string) => (color && t ? `\x1b[${on}m${t}\x1b[${off}m` : t)])) as Style;

/** The command's name and version, which open its output as they do in `astro dev`. */
export const banner = (s: Style, version: string): string => `${s.bgGreen(s.bold(' tg-explorer '))} ${s.green(`v${version}`)}`;

/** The help text with its headings and the names of commands and options set apart. */
export const styledHelp = (s: Style, help: string): string =>
  help.replace(/^(Usage|Commands|Options):/gm, (t) => s.bold(t)).replace(/^ {2}(-{0,2}[a-z]+(?:-[a-z]+)*(?: [<[][a-z]+[>\]])?)(?= {2,}|$)/gm, (_, name: string) => `  ${s.cyan(name)}`);
