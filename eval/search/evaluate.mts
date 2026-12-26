// Ranking evaluation for `tg search` over this repository's lat.md/.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { exactMatches, LexicalIndex, rankSections, vectorRank, type SearchDoc } from '@typedgraph/core';

export type Kind = 'identifier' | 'keyword' | 'meaning' | 'nonsense';
export type Split = 'tune' | 'holdout';

export interface Query {
  q: string;
  kind: Kind;
  split: Split;
  relevant: string[];
}

/** One ranked answer: section ids, best first, and whether the vector list contributed any hit. */
export interface Ranked {
  ids: string[];
  vectorHits?: number;
}

export interface Config {
  name: string;
  rank: (q: string) => Promise<Ranked> | Ranked;
}

export interface Metrics {
  n: number;
  mrr: number;
  ndcg: number;
  recall5: number;
  /** Nonsense queries only: share that return nothing at all. */
  empty?: number;
  /** Nonsense queries only, hybrid configurations: share with no vector hit. */
  noVector?: number;
}

/** The labeled query set, `eval/search/queries.json` under the repository root. */
export function loadQueries(root: string): Query[] {
  return (JSON.parse(readFileSync(join(root, 'eval/search/queries.json'), 'utf8')) as { queries: Query[] }).queries;
}
const DEPTH = 10;

export function lexicalConfigs(docs: SearchDoc[]): Config[] {
  const index = new LexicalIndex(docs);
  return [
    { name: 'lexical previous', rank: (q) => ({ ids: index.search(q, DEPTH).map((h) => h.id) }) },
    { name: 'lexical new', rank: (q) => ({ ids: rankSections({ exact: exactMatches(docs, q), lists: { lexical: index.search(q, 50) }, limit: DEPTH }).map((h) => h.id) }) },
  ];
}

/** What the previous ranking embedded: the start of the whole section. */
export const previousText = (d: SearchDoc): string => `${d.id}\n${d.summary}\n${d.body}`.slice(0, 2000);

export interface Vectors {
  /** One vector per section, of its {@link previousText}. */
  previous: number[][];
  /** The vectors of each section's chunks. */
  chunks: number[][][];
  embed: (q: string) => Promise<number[]>;
  /** The similarity floor of the new ranking. */
  floor: number;
}

/** Hybrid configurations: the ranking before the exact tier, that with whole sections, and today's with chunks and a floor. */
export function hybridConfigs(docs: SearchDoc[], v: Vectors): Config[] {
  const index = new LexicalIndex(docs);
  const queries = new Map<string, Promise<number[]>>();
  const embed = (q: string) => queries.get(q) ?? queries.set(q, v.embed(q)).get(q)!;
  const whole = v.previous.map((x) => [x]);
  const config = (name: string, exact: boolean, chunks: number[][][], floor: number): Config => ({
    name,
    rank: async (q) => {
      const vector = vectorRank(docs, chunks, await embed(q), { floor });
      return { ids: rankSections({ exact: exact ? exactMatches(docs, q) : [], lists: { lexical: index.search(q, 50), vector }, limit: DEPTH }).map((h) => h.id), vectorHits: vector.length };
    },
  });
  return [config('hybrid previous', false, whole, 0), config('hybrid exact tier', true, whole, 0), config('hybrid chunks, no floor', true, v.chunks, -1), config('hybrid new', true, v.chunks, v.floor)];
}

function scoreOne(query: Query, r: Ranked): { mrr: number; ndcg: number; recall5: number } {
  const rel = new Set(query.relevant);
  const top = r.ids.slice(0, DEPTH);
  const first = top.findIndex((id) => rel.has(id));
  const dcg = top.reduce((s, id, i) => s + (rel.has(id) ? 1 / Math.log2(i + 2) : 0), 0);
  let idcg = 0;
  for (let i = 0; i < Math.min(rel.size, DEPTH); i++) idcg += 1 / Math.log2(i + 2);
  return {
    mrr: first >= 0 ? 1 / (first + 1) : 0,
    ndcg: idcg ? dcg / idcg : 0,
    recall5: rel.size ? top.slice(0, 5).filter((id) => rel.has(id)).length / rel.size : 0,
  };
}

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Metrics for one configuration, grouped by `all`, each split and each kind. */
// @tg: implements:: [[openspec:tg-search#Ranking evaluation]]
export async function evaluate(config: Config, queries: Query[]): Promise<Record<string, Metrics>> {
  const rows: { query: Query; r: Ranked }[] = [];
  for (const query of queries) rows.push({ query, r: await config.rank(query.q) });
  const groups: Record<string, typeof rows> = { all: rows };
  for (const row of rows) {
    (groups[row.query.split] ??= []).push(row);
    (groups[row.query.kind] ??= []).push(row);
  }
  const out: Record<string, Metrics> = {};
  for (const [name, group] of Object.entries(groups)) {
    const answerable = group.filter((g) => g.query.kind !== 'nonsense');
    const nonsense = group.filter((g) => g.query.kind === 'nonsense');
    const scored = answerable.map((g) => scoreOne(g.query, g.r));
    const m: Metrics = { n: answerable.length, mrr: mean(scored.map((s) => s.mrr)), ndcg: mean(scored.map((s) => s.ndcg)), recall5: mean(scored.map((s) => s.recall5)) };
    if (nonsense.length) {
      m.empty = mean(nonsense.map((g) => (g.r.ids.length ? 0 : 1)));
      if (nonsense.some((g) => g.r.vectorHits !== undefined)) m.noVector = mean(nonsense.map((g) => (g.r.vectorHits ? 0 : 1)));
    }
    out[name] = m;
  }
  return out;
}
