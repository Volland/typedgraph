import type { SearchHit } from './types.js';

const KINDS: SearchHit['kind'][] = ['requirement', 'section', 'scenario', 'file', 'symbol'];

/** `traceRequirements` and `trace-html.mts` as separate words, lower-cased. */
const words = (s: string): string[] => s.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Names to search, prepared once per version of the files. */
export class NameSearch {
  private entries: { hit: SearchHit; name: string; words: string[]; context: string }[];

  constructor(hits: SearchHit[]) {
    this.entries = hits.map((hit) => ({ hit, name: hit.title.toLowerCase(), words: words(hit.title), context: hit.context.toLowerCase() }));
  }

  /**
   * Names that hold every word of the query, best first: the whole name, then names that start with the query, then
   * names whose words start with the query's, then the rest. A word may also be found in the context (the capability
   * or path), as long as one is in the name. Ties go to requirements, then to the shorter name.
   */
  // @tg: implements:: [[openspec:explorer#Explorer search]] {confidence: partial}
  find(query: string, limit = 30): SearchHit[] {
    const text = query.trim().toLowerCase().replace(/\s+/g, ' ');
    const terms = text.split(' ').filter(Boolean);
    if (!terms.length) return [];
    const ranked: { hit: SearchHit; score: number }[] = [];
    for (const e of this.entries) {
      const inName = terms.filter((t) => e.name.includes(t));
      if (!inName.length || !terms.every((t) => e.name.includes(t) || e.context.includes(t))) continue;
      const starts = terms.every((t) => e.words.some((w) => w.startsWith(t)));
      const score = e.name === text ? 0 : e.name.startsWith(text) ? 1 : starts ? 2 : inName.length === terms.length ? 3 : 4;
      ranked.push({ hit: e.hit, score });
    }
    return ranked
      .sort((a, b) => a.score - b.score || KINDS.indexOf(a.hit.kind) - KINDS.indexOf(b.hit.kind) || a.hit.title.length - b.hit.title.length || a.hit.title.localeCompare(b.hit.title))
      .slice(0, limit)
      .map((r) => r.hit);
  }
}
