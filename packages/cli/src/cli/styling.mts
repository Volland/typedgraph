import { Formatter, StyleKey, StyleOptions } from "../colors.mjs";

/**
 * Help text in pieces: a plain string, or a `[style key, text]` pair.
 * Layout measures the plain text, and only rendering applies the styles,
 * so colored help lines up like plain help and strips back to it.
 */
export type StyledPart = string | readonly [StyleKey, string];

/** The text of pieces without styles. */
export function plain(pieces: readonly StyledPart[]): string {
  return pieces.map((p) => (typeof p === 'string' ? p : p[1])).join('');
}

/** Pieces as text, each styled piece in its style when `fmt` is given, else plain. */
// @tg: implements:: [[openspec:tg-cli#Colored help]]
export function render(pieces: readonly StyledPart[], fmt?: Formatter<StyleOptions>): string {
  return pieces.map((p) => (typeof p === 'string' ? p : fmt ? fmt[p[0]](p[1]) : p[1])).join('');
}
