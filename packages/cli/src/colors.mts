import { WriteStream } from "node:tty";
import { STYLE_KEYS, type StyledPart, type StyleKey, type StyleKeys } from "@typedgraph/core";
import { readFileSync } from "node:fs";
import { InspectColor, styleText } from "node:util";
import brightTheme from "./themes/bright.json" with { type: "json" };
import daylightTheme from "./themes/daylight.json" with { type: "json" };
import monochromeTheme from "./themes/monochrome.json" with { type: "json" };
import nocturneTheme from "./themes/nocturne.json" with { type: "json" };
import pastelTheme from "./themes/pastel.json" with { type: "json" };
import signalTheme from "./themes/signal.json" with { type: "json" };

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

export type TextStyle = string;

// The style keys are declared in core, next to the styled text that names them.
export { STYLE_KEYS };
export type { StyleKey, StyleKeys };

export type StyleOptions = { [Key in keyof typeof STYLE_KEYS]: TextStyle | keyof typeof STYLE_KEYS | (TextStyle | keyof typeof STYLE_KEYS)[] };

export const EMPTY_STYLE_OPTIONS: StyleOptions = Object.fromEntries(
  Object.keys(STYLE_KEYS).map((key) => [key, []])
) as {} as StyleOptions;

export const BASE_STYLE_OPTIONS: StyleOptions = {
  ...EMPTY_STYLE_OPTIONS,
  nodeTypeHeading: 'header',
  edgeTypeHeading: 'header',
  elementHeading: 'subHeader',
  edgeHeading: 'subHeader',
  propertyHeading: 'subHeader',
  attributeHeading: 'subHeader',
  sectionHeading: 'subHeader',
  diffAdded: 'success',
  diffRemoved: 'error',
  cliHeading: 'header',
};

export interface ThemeInfo {
  key: string;
  styles: StyleOptions;
  name?: string;
  description?: string;
}

export interface PartialThemeInfo {
  name?: string;
  description?: string;
  styles: Partial<StyleOptions>;
}

export const DEFAULT_STYLE_OPTIONS: StyleOptions = parseThemeFromJson(signalTheme).styles;

const DEFAULT_THEMES: Record<string, Omit<ThemeInfo, "key">> = {
  default: { styles: DEFAULT_STYLE_OPTIONS, name: "Default", description: 'The theme tg uses without --theme, the same as signal' },
  monochrome: parseThemeFromJson(monochromeTheme),
  bright: parseThemeFromJson(brightTheme),
  nocturne: parseThemeFromJson(nocturneTheme),
  daylight: parseThemeFromJson(daylightTheme),
  pastel: parseThemeFromJson(pastelTheme),
  signal: parseThemeFromJson(signalTheme),
};

/** The names `--theme` accepts, in the order help and errors list them. */
export const THEME_NAMES = Object.keys(DEFAULT_THEMES) as readonly string[];

/** Returns an array of all predefined themes. */
export function themes(): ThemeInfo[] {
  return Object.entries(DEFAULT_THEMES).map(([key, value]) => ({ key, ...value }));
}

/** Styles `setMockTheme` put in place of predefined themes, by theme name. */
const MOCK_THEMES = new Map<string, StyleOptions>();

/**
 * For tests: makes `resolveTheme(name)` return `styles` instead of the predefined theme, so output that tg styles
 * with that theme (`default` unless `--theme` names another) uses a fixed palette whatever the shipped themes look
 * like. `undefined` removes the override. Returns a function that puts back what was in place before the call.
 */
export function setMockTheme(styles: StyleOptions | undefined, name = 'default'): () => void {
  const previous = MOCK_THEMES.get(name);
  if (styles) MOCK_THEMES.set(name, styles);
  else MOCK_THEMES.delete(name);
  return () => void (previous ? MOCK_THEMES.set(name, previous) : MOCK_THEMES.delete(name));
}

/** The style options of a predefined theme; throws on a name that is not in `THEME_NAMES`. */
// @tg: implements:: [[openspec:tg-cli#Color themes]]
export function resolveTheme(theme: string): StyleOptions {
  const mock = MOCK_THEMES.get(theme);
  if (mock) return mock;
  if (Object.hasOwn(DEFAULT_THEMES, theme)) {
    return DEFAULT_THEMES[theme as keyof typeof DEFAULT_THEMES]!.styles;
  }
  throw new Error(`Unknown theme: ${theme}`);
}

export function parseThemeFromJson(theme: PartialThemeInfo): Omit<ThemeInfo, "key"> {
  return {
    ...theme,
    styles: {
      ...BASE_STYLE_OPTIONS,
      ...theme.styles,
    }
  };
}

/** Whether a `--theme` value is the path of a theme file rather than a theme name: it contains `/`, `\` or `:`. */
export function isThemePath(value: string): boolean {
  return /[\\/:]/.test(value);
}

/** Whether the running Node's `styleText` takes `style` as a format; it checks formats even with color off. */
function isTextStyle(style: string): boolean {
  try {
    styleText(style as InspectColor, "", { validateStream: false });
    return true;
  } catch {
    return false;
  }
}

/** Why `isTextStyle` rejected a format, for the error message. */
function formatProblem(key: string, style: string): string {
  const hex = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(style);
  return `style of "${key}": ${hex ? `hex colors such as "${style}" need Node 26.1 or later (this is ${process.version})` : `unknown format or style key "${style}"; tg help themes describes them`}`;
}

/**
 * Reads a theme file, JSON in the shape of the predefined themes in `themes/`: `{ name?, description?, styles }`,
 * where `styles` maps style keys to a format, another key's name, or an array of those. Keys it leaves out take
 * the base styles, as in a predefined theme. Throws an error that says what is wrong with the file.
 */
// @tg: implements:: [[openspec:tg-cli#Color themes]]
export function loadThemeFile(path: string): Omit<ThemeInfo, "key"> {
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    throw new Error(err.code === "ENOENT" ? "no such file" : err.code === "EISDIR" ? "is a directory" : err instanceof SyntaxError ? `not valid JSON: ${err.message}` : err.message);
  }
  if (typeof json !== "object" || json === null || Array.isArray(json)) throw new Error("not a JSON object");
  const { name, description, styles } = json as Record<string, unknown>;
  if (name !== undefined && typeof name !== "string") throw new Error(`"name" is not a string`);
  if (description !== undefined && typeof description !== "string") throw new Error(`"description" is not a string`);
  if (typeof styles !== "object" || styles === null || Array.isArray(styles)) throw new Error(`"styles" is missing or not an object`);
  for (const [key, value] of Object.entries(styles)) {
    if (!Object.hasOwn(STYLE_KEYS, key)) throw new Error(`unknown style key "${key}"; tg help themes lists them`);
    const parts: unknown[] = Array.isArray(value) ? value : [value];
    for (const part of parts) {
      if (typeof part !== "string") throw new Error(`style of "${key}" is not a string or an array of strings`);
      if (!Object.hasOwn(STYLE_KEYS, part) && !isTextStyle(part)) throw new Error(formatProblem(key, part));
    }
  }
  const theme = parseThemeFromJson({ name, description, styles: styles as Partial<StyleOptions> });
  resolveStyleOptions(theme.styles); // throws on a cycle of key references
  return theme;
}

export function resolveStyleOption(styleOptions: StyleOptions, key: StyleKey): TextStyle[] {
  const recursionLimit = 10;
  const resolve = (value: StyleOptions[keyof StyleOptions], currentKey: StyleKey, currentRecursion: number): TextStyle[] => {
    if (currentRecursion > recursionLimit) {
      throw new Error(`Failed to resolve style for key '${key}' within recursion limit`);
    }
    if (typeof value === "string") {
      if (value in styleOptions) {
        return resolve(styleOptions[value as StyleKey], value as StyleKey, currentRecursion + 1);
      } else {
        return [value];
      }
    } else if (Array.isArray(value)) {
      return value.flatMap((v) => resolve(v, currentKey, currentRecursion + 1));
    } else {
      throw new Error(`Invalid style for key '${currentKey}'${currentKey !== key ? ` (while resolving request for '${key}')` : ''}: ${value}`);
    }
  };
  return resolve(styleOptions[key], key, 0);
}

export function resolveStyleOptions(styleOptions: StyleOptions): Record<StyleKey, TextStyle[]> {
  const resolved: Record<StyleKey, TextStyle[]> = {} as Record<StyleKey, TextStyle[]>;
  for (const key in styleOptions) {
    const resolvedValue = resolveStyleOption(styleOptions, key as StyleKey);
    resolved[key as StyleKey] = resolvedValue;
  }
  return resolved;
}

export type Formatter<Options extends Record<string, TextStyle | TextStyle[]>> = {
  -readonly [Key in keyof Options]: {
    (text: string): string;
    (text: string | null): string | null;
  };
};

export function createFormatter(styleOptions: StyleOptions, color: boolean): Formatter<StyleOptions> {
  const resolved = resolveStyleOptions(styleOptions as StyleOptions);
  const formatter: Partial<Formatter<StyleOptions>> = {};
  for (const key in resolved) {
    const styles = resolved[key as StyleKey];
    formatter[key as keyof StyleOptions] = (styles.length == 0 || !color ? (text: string | null) => text : (text: string | null) => {
      return text ? styleText(styles as InspectColor[], text) : text;
    }) as {
      (text: string): string;
      (text: string | null): string | null;
    };
  }
  return formatter as Formatter<StyleOptions>;
}

/** Highlights every `[[wiki link]]` in a line of a message, so a broken target stands out. */
export function highlightLinks(fmt: Formatter<StyleOptions>, text: string): string {
  return text.replace(/\[\[[^\]\n]*\]\]/g, (link) => fmt.wikiLink(link));
}

/** `file:line` in the location style; the line is left out when it is null or undefined. */
export function formatLocation(fmt: Formatter<StyleOptions>, file: string, line?: number | null): string {
  return fmt.location(`${file}${line == null ? '' : `:${line}`}`);
}

/**
 * A finding's message: its styled pieces in their styles when the finding has `messageParts`, `[[links]]` highlighted
 * in the plain runs. Falls back to the plain message when the parts are absent or do not spell it.
 */
export function formatMessage(fmt: Formatter<StyleOptions>, message: string, parts?: readonly StyledPart[]): string {
  if (!parts || parts.map((p) => (typeof p === 'string' ? p : p[1])).join('') !== message) return highlightLinks(fmt, message);
  return parts.map((p) => (typeof p === 'string' ? highlightLinks(fmt, p) : fmt[p[0]](p[1]))).join('');
}

/**
 * The `file:line: message` core that `check`, `ontology check`, `okf check` and `validate` share; each command adds
 * its own bullet or severity around it. Only pieces are wrapped, so without color the text is exactly the plain one.
 */
// @tg: implements:: [[openspec:tg-cli#Colored findings]]
export function formatFinding(fmt: Formatter<StyleOptions>, file: string, line: number | null | undefined, message: string, parts?: readonly StyledPart[]): string {
  return `${formatLocation(fmt, file, line)}: ${formatMessage(fmt, message, parts)}`;
}
