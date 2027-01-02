import { fileIcon } from './icons.js';
import type { SearchGroup, SearchHit, SearchPart } from './types.js';

/** The parts of the results in the order they are shown. */
const PARTS: readonly SearchPart[] = ['Design docs', 'Requirements', 'Code', 'Tests'];
export const KINDS: SearchHit['kind'][] = ['requirement', 'section', 'scenario', 'file', 'symbol', 'test'];

/** The word for a hit: a section's type or what a symbol declares, else its kind. The search can be narrowed to it. */
export const kindWord = (h: { kind: string; of: string | null }): string => (h.of ?? h.kind).toLowerCase();

const isCodeFile = (h: SearchHit): boolean => h.kind === 'file' && fileIcon(h.title).icon === 'file-code';
/** Words that stand for several kinds. They have to be written in full, and a kind of that name comes first. */
const WIDER = new Map<string, (h: SearchHit) => boolean>([
  ['code', (h) => h.kind === 'symbol' || isCodeFile(h)],
  ['symbol', (h) => h.kind === 'symbol'],
  ['design', (h) => h.part === 'Design docs'],
]);

/** `traceRequirements` and `trace-html.mts` as separate words, lower-cased. */
const words = (s: string): string[] => s.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

export interface Entry { hit: SearchHit; kind: string; name: string; words: string[]; context: string }

export const entryOf = (hit: SearchHit): Entry => ({ hit, kind: kindWord(hit), name: hit.title.toLowerCase(), words: words(hit.title), context: hit.context.toLowerCase() });

/** A query's kind, if it names one, and its words. */
export function asked(query: string): { kind: string | null; text: string; terms: string[] } {
  const all = query.trim().toLowerCase().replace(/\s+/g, ' ');
  const colon = /^([^\s:]+): ?(.*)$/.exec(all);
  const text = colon ? colon[2]! : all;
  return { kind: colon ? colon[1]! : null, text, terms: text.split(' ').filter(Boolean) };
}

/** The entries of the kind that is called `kind`, or what the word stands for, or those of each kind that starts with it. */
export function ofKind<T extends Entry>(entries: T[], kind: string): T[] {
  const exact = entries.filter((e) => e.kind === kind);
  const wider = WIDER.get(kind);
  return exact.length ? exact : entries.filter((e) => (wider ? wider(e.hit) : e.kind.startsWith(kind)));
}

/** Names to search, prepared once per version of the files. */
export class NameSearch {
  private entries: Entry[];

  constructor(hits: SearchHit[]) {
    this.entries = hits.map(entryOf);
  }

  /**
   * Names that hold every word of the query, in parts that are left out when nothing in them matches. `decision: cache`
   * looks at decisions only, `d:` lists everything whose kind starts with `d`, and `code:`, `symbol:` and `design:` take
   * several kinds together. Within a part the best come first:
   * the whole name, then names that start with the query, then names whose words start with the query's, then the rest.
   * A word may also be found in the context (the capability or path), as long as one is in the name.
   */
  // @tg: implements:: [[openspec:explorer#Explorer search]] {confidence: partial, reviewed: "fp:1460c62774c1"}
  // @tg: implements:: [[openspec:explorer#Search by kind]] {reviewed: "fp:1460c62774c1"}
  find(query: string, limit = 10): SearchGroup[] {
    const { kind, text, terms } = asked(query);
    const entries = kind === null ? this.entries : ofKind(this.entries, kind);
    if (!terms.length && kind === null) return [];
    const ranked: { hit: SearchHit; score: number }[] = [];
    for (const e of entries) {
      const inName = terms.filter((t) => e.name.includes(t));
      if (terms.length && (!inName.length || !terms.every((t) => e.name.includes(t) || e.context.includes(t)))) continue;
      const starts = terms.every((t) => e.words.some((w) => w.startsWith(t)));
      const score = e.name === text ? 0 : e.name.startsWith(text) ? 1 : starts ? 2 : inName.length === terms.length ? 3 : 4;
      ranked.push({ hit: e.hit, score });
    }
    ranked.sort((a, b) => a.score - b.score || KINDS.indexOf(a.hit.kind) - KINDS.indexOf(b.hit.kind) || a.hit.title.length - b.hit.title.length || a.hit.title.localeCompare(b.hit.title));
    return PARTS.flatMap((name) => {
      const all = ranked.filter((r) => r.hit.part === name);
      return all.length ? [{ name, found: all.length, hits: all.slice(0, limit).map((r) => r.hit) }] : [];
    });
  }
}
