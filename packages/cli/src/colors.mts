import { WriteStream } from "node:tty";
import type { MessagePart, MessageRole } from "@obsigraph/core";
import { InspectColor, styleText } from "node:util";
import brightTheme from "./themes/bright.json" with { type: "json" };
import daylightTheme from "./themes/daylight.json" with { type: "json" };
import monochromeTheme from "./themes/monochrome.json" with { type: "json" };
import nocturneTheme from "./themes/nocturne.json" with { type: "json" };
import pastelTheme from "./themes/pastel.json" with { type: "json" };
import signalTheme from "./themes/signal.json" with { type: "json" };

/**
 * Whether tg colors its output. `--no-color` turns it off whatever the environment says. Otherwise
 * this mirrors node:util `styleText` for stdout, through Node's own color-depth logic: a `FORCE_COLOR` that is
 * present decides alone (`''`, `1`, `true`, `2`, `3` color, `0` and `false` do not), even over `NO_COLOR`; without
 * it, any `NO_COLOR` (empty included) turns color off, and stdout must be an interactive terminal whose environment
 * supports color (`TERM` not `dumb`, no `NODE_DISABLE_COLORS`).
 */
// @tg: implements:: [[openspec:tg-cli#Color opt-out]]
// @tg: implements:: [[openspec:tg-cli#Color by default]]
export function shouldColorize(noColorFlag: boolean, isTTY: boolean, env: Record<string, string | undefined>): boolean {
  if (noColorFlag) return false;
  const forced = env.FORCE_COLOR !== undefined;
  // With FORCE_COLOR present Node ignores NO_COLOR anyway; dropping it spares the warning Node prints about that.
  const { NO_COLOR, ...rest } = env;
  const depth = (WriteStream.prototype.getColorDepth as (env: Record<string, string | undefined>) => number).call(undefined, forced ? rest : env);
  return (forced || isTTY) && depth > 2;
}

export type TextStyle = string;

const GENERIC_STYLE_KEYS = {
  /** Generic: A file path, or a location within a file. */
  location: {},
  /** Generic: A wikilink. */
  wikiLink: {},
  /** Generic: A numeric value that should be highlighted. */
  number: {},
  /** Generic: A block of instructions for the user. */
  instructions: {},
  /** Generic: A summary message, like `Scanned 5 files in 230 ms`. */
  summary: {},
  /** Generic: A diagnostic code. */
  diagnosticCode: {},
  /** Status/Success: A success message, a successful test or similar. */
  success: {},
  /** Status/Error: An error message, a failed test, or similar. */
  error: {},
  /** Status/Warning: A warning message. */
  warning: {},
  /** Status/Muted: A skipped or disabled test. */
  muted: {},
} as const;

const TRACE_STYLE_KEYS = {
  /** Generic: A heading text. */
  heading: {},
} as const;

const ONTOLOGY_STYLE_KEYS = {
  /** Ontology: The `Types` and `Edge types` headers. */
  header: {},
  /** Ontology: The `properties:`, `elements:` etc. sub-headers. */
  subHeader: {},
  /** Ontology: The description of an element, node type, edge type, property or section. */
  description: {},

  /** Ontology: The `elements:` heading in an ontology. */
  elementHeading: {},
  /** Ontology: The name of an element at its declaration site */
  elementName: {},
  /** Ontology: A reference to an element */
  elementNameRef: {},

  /** Ontology: The `Types` heading in an ontology. */
  nodeTypeHeading: {},
  /** Ontology: The name of a node type at its declaration site */
  nodeType: {},
  /** Ontology: A reference to a node type */
  nodeTypeRef: {},
  /** Ontology: A keyword representing `any` node type. */
  nodeTypeAny: {},

  /** Ontology: The `Edge types` heading in an ontology. */
  edgeTypeHeading: {},
  /** The `edges:` heading in an ontology. */
  edgeHeading: {},
  /** Ontology: The name of an edge type at its declaration site */
  edgeType: {},
  /** Ontology: A reference to an edge type */
  edgeTypeRef: {},

  /** The `properties:` heading in an ontology. */
  propertyHeading: {},
  /** The `attributes:` heading in an ontology. */
  attributeHeading: {},
  /** Ontology: The name of a property. */
  propertyName: {},
  /** Ontology: The type of a property. */
  propertyType: {},
  /** Ontology: A value of a property. */
  propertyValue: {},
  /** Ontology: Keyword marking that a property is required. */
  propertyRequired: {},

  /** Ontology: The `sections:` heading in an ontology. */
  sectionHeading: {},
  /** Ontology: The prefix for a section (i.e. `##`). */
  sectionPrefix: {},
  /** Ontology: The heading for a section. */
  sectionName: {},
} as const;

const DIFF_STYLE_KEYS = {
  /** Diff: The header for a diff */
  diffHeader: {},
  /** Diff: A line added in a diff */
  diffAdded: {},
  /** Diff: The line removed in a diff */
  diffRemoved: {},
  /** Diff: An unchanged context line in a diff; plain unless a theme styles it */
  diffUnchanged: {},
  /** Diff: The header for a diff hunk */
  diffHunk: {}
} as const;

export const STYLE_KEYS = {
  ...GENERIC_STYLE_KEYS,
  ...ONTOLOGY_STYLE_KEYS,
  ...TRACE_STYLE_KEYS,
  ...DIFF_STYLE_KEYS,
} as const;

export type StyleKeys = typeof STYLE_KEYS;

export type StyleKey = keyof typeof STYLE_KEYS;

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
  default: { styles: DEFAULT_STYLE_OPTIONS, name: "Default", description: `The default "Signal" theme.` },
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

/** The style of each kind of name a message marks (see `msg` in core). */
const ROLE_STYLES: Record<MessageRole, StyleKey> = {
  edge: 'edgeTypeRef',
  type: 'nodeTypeRef',
  property: 'propertyName',
  value: 'propertyValue',
  path: 'location',
  element: 'elementNameRef',
  section: 'sectionName',
};

/**
 * A finding's message: its marked names in their styles when the finding has `messageParts`, `[[links]]` highlighted
 * in the plain runs. Falls back to the plain message when the parts are absent or do not spell it.
 */
export function formatMessage(fmt: Formatter<StyleOptions>, message: string, parts?: readonly MessagePart[]): string {
  if (!parts || parts.map((p) => (typeof p === 'string' ? p : p.text)).join('') !== message) return highlightLinks(fmt, message);
  return parts.map((p) => (typeof p === 'string' ? highlightLinks(fmt, p) : fmt[ROLE_STYLES[p.role]](p.text))).join('');
}

/**
 * The `file:line: message` core that `check`, `ontology check`, `okf check` and `validate` share; each command adds
 * its own bullet or severity around it. Only pieces are wrapped, so without color the text is exactly the plain one.
 */
// @tg: implements:: [[openspec:tg-cli#Colored findings]]
export function formatFinding(fmt: Formatter<StyleOptions>, file: string, line: number | null | undefined, message: string, parts?: readonly MessagePart[]): string {
  return `${formatLocation(fmt, file, line)}: ${formatMessage(fmt, message, parts)}`;
}
