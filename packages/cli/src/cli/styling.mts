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
