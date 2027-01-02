// Finding documentation sections. Runs in the browser on the index that the build writes, so a query is sent nowhere.

export interface Section {
  title: string;
  /** Group and page, such as `Modelling › Edges and nodes`. */
  page: string;
  /** Relative to the root of the site. */
  href: string;
  text: string;
}
/** A piece of an excerpt; `match` pieces are highlighted. */
export interface Piece {
  text: string;
  match: boolean;
}
export type Hit = Section & { excerpt: Piece[] };

const words = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean);
const startsWord = (text: string, word: string) => text.startsWith(word) || new RegExp(`[^\\p{L}\\p{N}]${word.replace(/[^\p{L}\p{N}\s]/gu, '\\$&')}`, 'u').test(text);

/** The text around the query, or else around its longest word found, with every word marked. */
function excerpt(text: string, query: string[], length: number): Piece[] {
  const lower = text.toLowerCase();
  const around = [query.join(' '), ...[...query].sort((a, b) => b.length - a.length)].find((part) => lower.includes(part));
  const first = around ? lower.indexOf(around) : 0;
  let start = first > length / 3 ? first - Math.round(length / 3) : 0;
  if (start > 0) start = Math.min(first, text.indexOf(' ', start) + 1);
  let end = Math.min(text.length, start + length);
  if (end < text.length) end = Math.max(text.lastIndexOf(' ', end), first + 1, start + length / 2);
  const pieces: Piece[] = [];
  const add = (from: number, to: number, match: boolean) => to > from && pieces.push({ text: text.slice(from, to), match });
  let at = start;
  while (at < end) {
    const found = query.map((word) => ({ at: lower.indexOf(word, at), length: word.length })).filter((m) => m.at >= 0 && m.at < end);
    const next = found.sort((a, b) => a.at - b.at || b.length - a.length)[0];
    add(at, next?.at ?? end, false);
    if (!next) break;
    add(next.at, next.at + next.length, true);
    at = next.at + next.length;
  }
  if (start > 0) pieces.unshift({ text: '… ', match: false });
  if (end < text.length) pieces.push({ text: ' …', match: false });
  return pieces;
}

/** Sections that hold every word of the query. Those with all words in the title come first, then the order of the docs decides between equals. */
// @tg: implements:: [[openspec:website#Documentation search]]
export function search(sections: Section[], query: string, limit = 6): Hit[] {
  const wanted = words(query);
  if (!wanted.length) return [];
  const phrase = wanted.join(' ');
  return sections
    .flatMap((section) => {
      const [title, page, text] = [section.title, section.page, section.text].map((s) => s.toLowerCase()) as [string, string, string];
      if (!wanted.every((word) => title.includes(word) || page.includes(word) || text.includes(word))) return [];
      let score = wanted.every((word) => title.includes(word)) ? 100 : 0;
      if (title === phrase) score += 20;
      else if (title.startsWith(phrase)) score += 10;
      for (const word of wanted) score += (startsWord(title, word) ? 6 : title.includes(word) ? 3 : 0) + (startsWord(text, word) ? 2 : text.includes(word) ? 1 : 0);
      if (text.includes(phrase)) score += 2;
      return [{ section, score }];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ section }) => ({ ...section, excerpt: excerpt(section.text, wanted, 140) }));
}
