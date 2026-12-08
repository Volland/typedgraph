import { WriteStream } from "node:tty";
import type { MessagePart, MessageRole } from "@obsigraph/core";
import { InspectColor, styleText } from "node:util";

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

export type StyledType =
  | "description"
  | "instructions"
  | "placeholder"
  | "header"
  | "subHeader"
  | "number"
  | "elementName"
  | "elementNameRef"
  | "nodeType"
  | "nodeTypeRef"
  | "nodeTypeAny"
  | "edgeType"
  | "edgeTypeRef"
  | "propertyName"
  | "propertyType"
  | "propertyValue"
  | "propertyRequired"
  | "sectionPrefix"
  | "sectionHeading"
  | "filePath"
  | "location"
  | "wikiLink"
  | "success"
  | "error"
  | "warning"
  | "summary"
  | "diagnosticCode"
  | "heading"
  | "muted"
  | "diffHeader"
  | "diffAdded"
  | "diffRemoved"
  | "diffHunk"

export type StyleOptions = Record<StyledType, TextStyle | TextStyle[] | StyledType>;

export const DEFAULT_STYLE_OPTIONS: StyleOptions = {
  placeholder: ['gray'],
  description: ['white', 'italic'],
  instructions: ['gray'],
  header: ['green', 'bold'],
  subHeader: ['green'],
  number: ['blue'],
  elementName: ['magenta'],
  elementNameRef: ['magenta'],
  nodeType: ['bold', 'red'],
  nodeTypeRef: ['white'],
  nodeTypeAny: 'placeholder',
  edgeType: ['yellow'],
  edgeTypeRef: 'edgeType',
  propertyName: ['blue'],
  propertyType: ['cyan'],
  propertyValue: ['gray'],
  propertyRequired: ['blue'],
  sectionPrefix: ['gray'],
  sectionHeading: ['white'],
  filePath: ['gray'],
  location: 'filePath',
  wikiLink: ['cyan'],
  success: ['green'],
  error: ['red'],
  warning: ['yellow'],
  summary: ['gray'],
  diagnosticCode: ['gray'],
  heading: ['bold'],
  muted: ['gray'],
  diffHeader: ['bold'],
  diffAdded: 'success',
  diffRemoved: 'error',
  diffHunk: ['cyan'],
};

export function resolveStyleOption(styleOptions: StyleOptions, key: StyledType): TextStyle[] {
  const recursionLimit = 10;
  for (let i = 0; i < recursionLimit; i++) {
    const value = styleOptions[key];
    if (typeof value === "string" && value in styleOptions) {
      key = value as StyledType;
      continue;
    } else if (typeof value === "string") {
      return [value];
    } else if (Array.isArray(value)) {
      return value;
    }
    throw new Error(`Invalid style for key '${key}': ${JSON.stringify(styleOptions[key])}`);
  }
  throw new Error(`Failed to resolve style for key '${key}' within recursion limit`);
}

export function resolveStyleOptions(styleOptions: StyleOptions): Record<StyledType, TextStyle[]> {
  const resolved: Record<StyledType, TextStyle[]> = {} as Record<StyledType, TextStyle[]>;
  for (const key in styleOptions) {
    const resolvedValue = resolveStyleOption(styleOptions, key as StyledType);
    resolved[key as StyledType] = resolvedValue;
  }
  return resolved;
}

export type Formatter<Options extends Record<string, TextStyle | TextStyle[]>> = {
  [Key in keyof Options]: {
    (text: string): string;
    (text: string | null): string | null;
  };
};

export function createFormatter(styleOptions: StyleOptions, color: boolean): Formatter<StyleOptions> {
  const resolved = resolveStyleOptions(styleOptions as StyleOptions);
  const formatter: Partial<Formatter<StyleOptions>> = {};
  for (const key in resolved) {
    const styles = resolved[key as StyledType];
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
const ROLE_STYLES: Record<MessageRole, StyledType> = {
  edge: 'edgeTypeRef',
  type: 'nodeTypeRef',
  property: 'propertyName',
  value: 'propertyValue',
  path: 'location',
  element: 'elementNameRef',
  section: 'sectionHeading',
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
