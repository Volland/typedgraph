import { plainText, st, styledParts, type StyledPart, type StyledText } from '@typedgraph/core';
import type { Formatter, StyleOptions } from '../colors.mjs';

// Styled text and the `st` template tag live in core, so findings built there carry their styles too.
export { st, styledParts as parts, plainText as plain };
export type { StyledPart, StyledText };

/** Pieces as text, each styled piece in its style when `fmt` is given, else plain. */
// @tg: implements:: [[openspec:tg-cli#Colored help]]
export function render(pieces: StyledText, fmt?: Formatter<StyleOptions>): string;
export function render(pieces: StyledText | undefined, fmt?: Formatter<StyleOptions>): string | undefined;
export function render(pieces: StyledText | undefined, fmt?: Formatter<StyleOptions>): string | undefined {
  return pieces === undefined ? undefined : styledParts(pieces).map((p) => (typeof p === 'string' ? p : fmt ? fmt[p[0]](p[1]) : p[1])).join('');
}
