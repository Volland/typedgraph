import { asked, entryOf, KINDS, ofKind, type Entry } from './search.js';
import type { SearchHit, TextHit, TextPart } from './types.js';

/** What the full-text search reads. `code` and `all` are to follow. */
export type FullText = 'off' | 'docs';
export const FULL_TEXT: readonly FullText[] = ['off', 'docs'];
/** Levels that are planned, so that they are told apart from a typo. */
export const FULL_TEXT_LATER: readonly string[] = ['code', 'all'];

/** A passage below one heading, with the hit that leads to it. */
export interface Passage { hit: SearchHit; text: string }

/** Lines of Markdown as running text: no markup, links by their name. */
export const runningText = (lines: string[]): string =>
  lines
    .filter((l) => !/^\s*(```|~~~|\|?[\s:|-]*-{3,}[\s:|-]*$|<\/?[a-z][\w-]*(\s+[\w:-]+="[^"]*")*\s*\/?>\s*$)/i.test(l))
    .map((l) => l.replace(/^\s*(>\s*)*(([-*+]|\d+[.)])\s+(\[[ x]\]\s+)?)?/i, ''))
    .join(' ')
    .replace(/<!--.*?-->/g, ' ')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target: string, alias?: string) => alias ?? target.split('#').pop()!)
    .replace(/!?\[([^\]]*)\]\([^()\s]*\)/g, '$1')
    .replace(/\*\*|`/g, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const escaped = (s: string): string => s.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');
/** Characters before the first word found, and in a whole snippet: about two lines of the list. */
const LEAD = 40;
const LENGTH = 150;

/** The part of a text with the most words of the query, or with all of it in a row, and those words marked. */
export function snippet(text: string, query: string, terms: string[]): TextPart[] {
  const matches = !terms.length ? [] : [...text.matchAll(new RegExp([...terms].sort((a, b) => b.length - a.length).map(escaped).join('|'), 'giu'))];
  const phrase = terms.length ? text.toLowerCase().indexOf(query) : -1;
  const near = (i: number): number => new Set(matches.filter((m) => m.index >= i && m.index + m[0].length <= i + LENGTH - LEAD).map((m) => m[0].toLowerCase())).size;
  let first = matches[0]?.index ?? 0;
  if (phrase >= 0) first = phrase;
  else for (const m of matches) if (near(m.index) > near(first)) first = m.index;
  let from = Math.max(0, first - LEAD);
  if (from > 0) from = Math.min(first, text.indexOf(' ', from) + 1 || first);
  let to = Math.min(text.length, from + LENGTH);
  if (to < text.length) to = Math.max(text.lastIndexOf(' ', to), first + query.length);
  const out: TextPart[] = [];
  const add = (s: string, found: boolean): void => void (s && out.push({ text: s, found }));
  let at = from;
  for (const m of matches) {
    if (m.index < at || m.index + m[0].length > to) continue;
    add((at === from && from > 0 ? '…' : '') + text.slice(at, m.index), false);
    add(m[0], true);
    at = m.index + m[0].length;
  }
  add(text.slice(at, to) + (to < text.length ? '…' : ''), false);
  return out;
}

/** The passages of a project's documents, prepared once per version of the files. */
export class TextSearch {
  private readonly passages: (Entry & { text: string; lower: string })[];

  constructor(passages: Passage[]) {
    this.passages = passages.map((p) => ({ ...entryOf(p.hit), text: p.text, lower: p.text.toLowerCase() }));
  }

  /**
   * Passages that hold the words of the query, of which some but not all may be in the name or context instead. The
   * query in one piece comes first, then words that start with the query's. `known` are found by their names already.
   */
  // @tg: implements:: [[openspec:explorer#Full-text search]] {confidence: partial}
  // @tg: implements:: [[explorer#Text after names]]
  // @lat: [[explorer#Text after names]]
  find(query: string, known: (hit: SearchHit) => boolean, limit = 10): { found: number; hits: TextHit[] } {
    const { kind, text, terms } = asked(query);
    // A single letter is in every passage.
    if (!terms.some((t) => t.length > 1)) return { found: 0, hits: [] };
    const starts = terms.map((t) => new RegExp(`(?<![\\p{L}\\p{N}])${escaped(t)}`, 'iu'));
    const ranked = (kind === null ? this.passages : ofKind(this.passages, kind)).flatMap((p) => {
      if (!terms.some((t) => p.lower.includes(t)) || !terms.every((t) => p.lower.includes(t) || p.name.includes(t) || p.context.includes(t)) || known(p.hit)) return [];
      return [{ p, score: p.lower.includes(text) ? 0 : starts.every((s) => s.test(p.text)) ? 1 : 2 }];
    });
    ranked.sort((a, b) => a.score - b.score || KINDS.indexOf(a.p.hit.kind) - KINDS.indexOf(b.p.hit.kind) || a.p.hit.title.localeCompare(b.p.hit.title) || a.p.hit.context.localeCompare(b.p.hit.context));
    return { found: ranked.length, hits: ranked.slice(0, limit).map(({ p }) => ({ ...p.hit, text: snippet(p.text, text, terms) })) };
  }
}
