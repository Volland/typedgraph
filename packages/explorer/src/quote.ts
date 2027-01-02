import type { ParsedEdge } from '@typedgraph/core';
import { capital, describeProps, edgeLabel } from './edges.js';
import type { QuotePart } from './types.js';

/** About this much text stands on each side of the link. */
const AROUND = 130;
const LINK = /\[\[([^[\]|]+?)\\?(?:\|([^[\]]+))?\]\]/g;
/** Where one sentence ends and the next begins. */
const BETWEEN = /[.!?]\s+(?=[\p{Lu}\p{N}`"“([])/gu;

/** The lines of the paragraph, list item or table row that holds line `at` (0-based), as one line. */
function paragraph(lines: string[], at: number): string {
  const starts = (l: string): boolean => /^\s*(?:[-*+]|\d+[.)]|>)\s/.test(l);
  const row = (l: string): boolean => /^\s*\|/.test(l);
  const ends = (l: string | undefined): boolean => l === undefined || !l.trim() || /^\s*(?:#{1,6}\s|```|~~~|<)/.test(l);
  let [from, to] = [at, at + 1];
  if (!row(lines[at]!)) {
    while (!starts(lines[from]!) && !ends(lines[from - 1])) from--;
    while (!ends(lines[to]) && !starts(lines[to]!)) to++;
  }
  const text = lines.slice(from, to).join(' ').replace(/\s+/g, ' ').trim();
  return row(text) ? text.replace(/^\||\|$/g, '').replace(/(?<!\\)\|/g, '·').trim() : text.replace(/^(?:[-*+]|\d+[.)]|>) /, '');
}

/** Markdown as parts of a quote: code stays apart, links are their names, other markup is dropped. */
function parts(text: string, title: (target: string) => string, chosen: (target: string) => boolean): QuotePart[] {
  const out: QuotePart[] = [];
  const put = (t: string, as: QuotePart['as']): void => {
    const last = out[out.length - 1];
    if (as === 'text' && last?.as === 'text') last.text += t;
    else if (t) out.push({ text: t, as });
  };
  for (const piece of text.split(/(`[^`]+`|\[\[[^[\]]+\]\])/)) {
    const link = [...piece.matchAll(LINK)][0];
    if (/^`.+`$/.test(piece)) put(piece.slice(1, -1), 'code');
    else if (link) put(link[2]?.trim() ?? title(link[1]!.trim()), chosen(link[1]!.trim()) ? 'link' : 'text');
    else put(piece.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|__|(?<![\p{L}\p{N}])[*_]|[*_](?![\p{L}\p{N}])/gu, ''), 'text');
  }
  return out;
}

/** `text` cut to `length` from its end or start without splitting a word, a link or code. */
function cut(text: string, length: number, keep: 'start' | 'end'): string {
  if (text.length <= length) return text;
  const pieces = text.match(/`[^`]+`|\[\[[^[\]]+\]\]\S*|\S+|\s+/g) ?? [];
  if (keep === 'end') pieces.reverse();
  let size = 0;
  const kept = pieces.slice(0, pieces.findIndex((p) => (size += p.length) > length));
  return (keep === 'end' ? kept.reverse() : kept).join('').trim();
}

/** The first sentence of `text`. */
const sentence = (text: string): string => {
  const end = text.matchAll(BETWEEN).next().value;
  return end ? text.slice(0, end.index + 1) : text;
};

/**
 * The text around a link, to say why it is there. A link in prose is quoted with its sentence. An edge is not a
 * sentence, so it follows the first sentence of its section, in words.
 */
// @tg: implements:: [[openspec:explorer#Design doc pages]] {confidence: partial}
export function quoteAt(lines: string[], link: { line: number; target: string; edge: ParsedEdge | null }, heading: number, title: (target: string) => string): QuotePart[] {
  const same = (target: string): boolean => target === link.target;
  if (link.edge) {
    const first = lines.findIndex((l, i) => i >= heading && l.trim());
    const lead = first >= 0 && first < link.line - 1 ? cut(sentence(paragraph(lines, first)), 2 * AROUND, 'start') : '';
    const { notes } = describeProps(link.edge.props);
    return parts(`${lead ? `${lead} … ` : ''}${capital(edgeLabel(link.edge.sign, link.edge.type))} [[${link.target}${link.edge.alias ? `|${link.edge.alias}` : ''}]]${notes.length ? `: ${notes.join('; ')}` : ''}`, title, same);
  }
  const text = paragraph(lines, link.line - 1);
  const at = [...text.matchAll(LINK)].find((m) => same(m[1]!.trim()));
  if (!at) return [];
  const breaks = [...text.matchAll(BETWEEN)].map((m) => m.index + m[0].length);
  const from = breaks.filter((b) => b <= at.index).pop() ?? 0;
  const to = breaks.find((b) => b > at.index) ?? text.length;
  const end = at.index + at[0].length;
  const before = cut(text.slice(from, at.index), AROUND, 'end');
  const after = cut(text.slice(end, to).trimEnd(), AROUND, 'start');
  const space = (t: string): string => (/\s$/.test(text.slice(from, at.index)) && t && !/\s$/.test(t) ? `${t} ` : t);
  const open = from > 0 || before.length < text.slice(from, at.index).trim().length;
  const more = to < text.length || after.length < text.slice(end, to).trim().length;
  const gap = after && /^\s/.test(text.slice(end, to)) && !/^\s/.test(after) ? ' ' : '';
  return parts(`${open ? '… ' : ''}${space(before)}${at[0]}${gap}${after}${more ? ' …' : ''}`, title, same);
}
