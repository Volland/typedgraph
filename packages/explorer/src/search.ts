import { fileIcon } from './icons.js';
import type { SearchGroup, SearchHit, SearchPart } from './types.js';

/** The parts of the results in the order they are shown. */
const PARTS: readonly SearchPart[] = ['Design docs', 'Requirements', 'Code', 'Tests'];
const KINDS: SearchHit['kind'][] = ['requirement', 'section', 'scenario', 'file', 'symbol', 'test'];

/** The word for a hit: a section's type or what a symbol declares, else its kind. The search can be narrowed to it. */
export const kindWord = (h: SearchHit): string => (h.of ?? h.kind).toLowerCase();

const isCodeFile = (h: SearchHit): boolean => h.kind === 'file' && fileIcon(h.title).icon === 'file-code';
/** Words that stand for several kinds. They have to be written in full, and a kind of that name comes first. */
const WIDER = new Map<string, (h: SearchHit) => boolean>([
  ['code', (h) => h.kind === 'symbol' || isCodeFile(h)],
  ['symbol', (h) => h.kind === 'symbol'],
  ['design', (h) => h.part === 'Design docs'],
]);

/** `traceRequirements` and `trace-html.mts` as separate words, lower-cased. */
const words = (s: string): string[] => s.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

interface Entry { hit: SearchHit; kind: string; name: string; words: string[]; context: string }

/** Names to search, prepared once per version of the files. */
export class NameSearch {
  private entries: Entry[];

  constructor(hits: SearchHit[]) {
    this.entries = hits.map((hit) => ({ hit, kind: kindWord(hit), name: hit.title.toLowerCase(), words: words(hit.title), context: hit.context.toLowerCase() }));
  }

  /**
   * Names that hold every word of the query, in parts that are left out when nothing in them matches. `decision: cache`
   * looks at decisions only, `d:` lists everything whose kind starts with `d`, and `code:`, `symbol:` and `design:` take
   * several kinds together. Within a part the best come first:
   * the whole name, then names that start with the query, then names whose words start with the query's, then the rest.
   * A word may also be found in the context (the capability or path), as long as one is in the name.
   */
  // @tg: implements:: [[openspec:explorer#Explorer search]] {confidence: partial}
  // @tg: implements:: [[openspec:explorer#Search by kind]]
  find(query: string, limit = 10): SearchGroup[] {
    const asked = query.trim().toLowerCase().replace(/\s+/g, ' ');
    const colon = /^([^\s:]+): ?(.*)$/.exec(asked);
    const entries = colon ? this.ofKind(colon[1]!) : this.entries;
    const text = colon ? colon[2]! : asked;
    const terms = text.split(' ').filter(Boolean);
    if (!terms.length && !colon) return [];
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

  /** The names of the kind that is called `kind`, or what the word stands for, or the names of each kind that starts with it. */
  private ofKind(kind: string): Entry[] {
    const exact = this.entries.filter((e) => e.kind === kind);
    const wider = WIDER.get(kind);
    return exact.length ? exact : this.entries.filter((e) => (wider ? wider(e.hit) : e.kind.startsWith(kind)));
  }
}
