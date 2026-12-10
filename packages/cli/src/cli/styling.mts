import { Formatter, StyleKey, StyleOptions } from "../colors.mjs";

/**
 * Help text in pieces: a plain string, or a `[style key, text]` pair.
 * Layout measures the plain text, and only rendering applies the styles,
 * so colored help line up like plain help and strips back to it.
 */
export type StyledPart = string | readonly [StyleKey, string];

/**
 * Help text in pieces: a plain string, or an array of styled parts containing
 * plain text and associated styles. Layout measures the plain text, and only rendering
 * applies the styles, so colored help lines up like plain help and strips back to it.
 */
export type StyledText = string | readonly StyledPart[];

/** Flattens and normalizes a `StyledText` value into an array of styled parts. */
export function parts(text: StyledText): readonly StyledPart[] {
  return Array.isArray(text) ? text as readonly StyledPart[] : [text as StyledPart];
}

/** The text of pieces without styles. */
export function plain(pieces: StyledText): string;
export function plain(pieces: StyledText | undefined): string | undefined;
export function plain(pieces: StyledText | undefined): string | undefined {
  return pieces === undefined ? undefined : parts(pieces).map((p) => (typeof p === 'string' ? p : p[1])).join('');
}

/** Pieces as text, each styled piece in its style when `fmt` is given, else plain. */
// @tg: implements:: [[openspec:tg-cli#Colored help]]
export function render(pieces: StyledText, fmt?: Formatter<StyleOptions>): string;
export function render(pieces: StyledText | undefined, fmt?: Formatter<StyleOptions>): string | undefined;
export function render(pieces: StyledText | undefined, fmt?: Formatter<StyleOptions>): string | undefined {
  return pieces === undefined ? undefined : parts(pieces).map((p) => (typeof p === 'string' ? p : fmt ? fmt[p[0]](p[1]) : p[1])).join('');
}

/** A value interpolated into `st`: styled text, or a number written as is. */
type Interpolated = StyledText | number;

/**
 * Builds help text from a template literal: the literal text stays plain, and each interpolated value keeps its
 * styles (`` st`apply it with ${st.flag('--write')}` ``). Without styled values the result is a plain string.
 * The helpers on `st` style one piece each, following the conventions of the help output.
 */
function styledTemplate(strings: TemplateStringsArray, ...values: Interpolated[]): StyledText {
  const out: StyledPart[] = [];
  const push = (part: StyledPart) => {
    const last = out[out.length - 1];
    if (typeof part === 'string') {
      if (!part) return;
      if (typeof last === 'string') out[out.length - 1] = last + part;
      else out.push(part);
    } else out.push(part);
  };
  strings.forEach((s, i) => {
    push(s);
    if (i < values.length) {
      const v = values[i]!;
      for (const p of typeof v === 'number' ? [String(v)] : parts(v)) push(p);
    }
  });
  return out.every((p) => typeof p === 'string') ? out.join('') : out;
}

/** Text as one piece in `key`: a one-piece `StyledText`, which a bare `[key, text]` pair is not. */
const piece = (key: StyleKey) => (text: string): StyledPart[] => [[key, text]];

/**
 * The help text template tag (`st`) and its helpers, one per convention: a `tg` command, an option (`--write`), a file
 * or folder (`lat.md/`), a wiki link (`[[refs]]`), a literal value or choice (`json`), a default value, a placeholder
 * (`<ref>`), a finding code, an edge type, a type and a help topic.
 */
// @tg: implements:: [[openspec:tg-cli#Colored help]]
export const st = Object.assign(styledTemplate, {
  cmd: piece('cliCommand'),
  flag: piece('cliFlag'),
  loc: piece('location'),
  link: piece('wikiLink'),
  value: piece('cliEnum'),
  default: piece('cliDefault'),
  placeholder: piece('cliPlaceholder'),
  code: piece('diagnosticCode'),
  edge: piece('edgeTypeRef'),
  type: piece('nodeTypeRef'),
  topic: piece('cliTopic'),
});
