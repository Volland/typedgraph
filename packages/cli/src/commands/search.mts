import { join } from 'node:path';
import { buildSearchDocs, exactMatches, identifierTokens, LexicalIndex, rankSections, vectorRank, type ListName, type RankedHit, type SearchDoc, type SearchHit } from '@typedgraph/core';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register, type Ctx, toJson, jsonFlag } from '../cli.mjs';
import { usageText } from '../cli/help.mjs';
import { embedConfig, minSimilarity, VectorCache, type EmbedConfig } from '../embed.mjs';
import { describeSpec, specEntries } from '../lookup.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { hiddenLines, type HiddenMatch, type RoleLens } from '../roles.mjs';
import { st } from '../cli/styling.mjs';

const quote = (s: string): string => (s ? s.split('\n').map((l) => (l ? `  > ${l}` : '  >')).join('\n') : '  > (no leading paragraph)');

function open(ctx: Ctx): Project | null {
  try {
    return new Project(ctx.root);
  } catch (e) {
    if (e instanceof NoLatDir) {
      ctx.err(`${e.message}\n`);
      return null;
    }
    throw e;
  }
}

const LIST_LENGTH = 50;

/** The visible documents with the text the role may read, so hidden words neither match nor weigh in the ranking. */
const visibleDocs = (docs: SearchDoc[], lens: RoleLens): SearchDoc[] =>
  docs.filter((d) => lens.sees(d.id)).map((d) => {
    const body = (lens.text(d.id) ?? '').split('\n').slice(1).join('\n');
    return { ...d, summary: lens.lead(d.id, d.summary), body, idents: identifierTokens(`${d.id}\n${d.file}\n${body}`) };
  });

/** One search document per requirement and scenario, with the text as written. */
function specDocs(project: Project): SearchDoc[] {
  return specEntries(project).map((e) => {
    const body = (project.specIndex()?.source(e.id)?.lines ?? []).slice(1).map((l) => l.text).join('\n');
    const { endLine, summary } = describeSpec(project, null, e);
    return { id: e.id, file: e.file, startLine: e.startLine, endLine, title: `${e.name} ${e.id}`, summary, body, idents: identifierTokens(`${e.id}\n${e.file}\n${body}`) };
  });
}

/** What a role finds: the visible documents ranked among themselves, and the hidden ones that would be among the first `limit`. */
function rankFor(lens: RoleLens, docs: SearchDoc[], query: string, limit: number, vector: SearchHit[] | null): { hits: RankedHit[]; hiddenIds: string[] } {
  const visible = visibleDocs(docs, lens);
  const byId = new Map(visible.map((d) => [d.id, d]));
  const rank = (among: SearchDoc[], vec: SearchHit[] | null) => {
    const lists: Partial<Record<ListName, SearchHit[]>> = { lexical: new LexicalIndex(among).search(query, LIST_LENGTH), ...(vec ? { vector: vec.slice(0, LIST_LENGTH) } : {}) };
    return rankSections({ exact: exactMatches(among, query), lists, limit });
  };
  const hits = rank(visible, vector && vector.flatMap((h) => (byId.has(h.id) ? [{ ...h, doc: byId.get(h.id)! }] : [])));
  return { hits, hiddenIds: rank(docs, vector).map((h) => h.id).filter((id) => !lens.sees(id)) };
}

// @tg: implements:: [[openspec:tg-search#Hybrid ranking]] {reviewed: "fp:75be72e4355d"}
export const search = command({
  name: 'search',
  summary: 'Search docs and notes by words, and by meaning when embeddings are set up',
  description: st`Searches the sections of the docs folder and of the notes that ${st.prop('notes')} in ${st.loc('.tg/config.json')} names, not requirements and scenarios, which ${st.cmd('tg locate')} finds. Without embeddings nothing leaves this machine.`,
  seeAlso: [{ type: 'command', target: ['locate'] }, { type: 'command', target: ['section'] }, { type: 'command', target: ['reindex'] }, { type: 'topic', target: ['embeddings'] }],
  group: 'Search and read',
  args: [{ name: 'query', kind: 'string', required: true, variadic: true, description: 'what to search for (words are joined)' }],
  flags: {
    json: jsonFlag('minify'),
    limit: { kind: 'int', placeholder: 'n', description: st`most results to show (default: ${st.default('5')})` },
    lexical: { kind: 'bool', description: 'rank by words only, also when embeddings are set up' },
  },
  exitCodes: {
    [EXIT_OK]: 'matches found',
    [EXIT_FINDINGS]: 'nothing matches',
    [EXIT_ERROR]: 'usage error or search failed',
  },
  supportsRole: true,
  async run(ctx, args, flags) {
    const lens = ctx.role?.current().lens ?? null;
    const project = ctx.role?.current().project ?? open(ctx);
    if (!project) return EXIT_ERROR;
    const query = args.join(' ').trim();
    if (!query) {
      ctx.err(`usage: ${usageText(search)}\n`);
      return EXIT_ERROR;
    }
    const limit = Math.max(1, flags.get('limit') ?? 5);
    const docs = buildSearchDocs(project.index(), (p) => project.text(p));
    const lexical = lens ? [] : new LexicalIndex(docs).search(query, LIST_LENGTH);

    let config: EmbedConfig | null = null;
    let floor = 0;
    if (!flags.get('lexical')) {
      try {
        config = embedConfig(ctx.env, ctx.fetch);
        if (config) floor = minSimilarity(ctx.env, config.label);
      } catch (e) {
        ctx.err(`${(e as Error).message}\n`);
        return EXIT_ERROR;
      }
    }
    const exact = lens ? [] : exactMatches(docs, query);
    let hits: RankedHit[] = rankSections({ exact, lists: { lexical }, limit });
    let ranked: SearchHit[] | null = null;
    let mode = 'lexical';
    let notice: string | null = null;
    if (config) {
      try {
        // Every section is embedded, whoever searches: the cache is rewritten to hold exactly what it is given.
        // @tg: implements:: [[openspec:tg-agent-integration#Role search cache]] {reviewed: "fp:0ed620ec9f12"}
        const cache = new VectorCache(join(ctx.root, '.tg'));
        const { vectors } = await cache.sectionVectors(docs, config);
        const [q] = await config.provider.embed([query]);
        const vector = vectorRank(docs, vectors, q!, { limit: lens ? docs.length : LIST_LENGTH, floor });
        if (lens) ranked = vector;
        else hits = rankSections({ exact, lists: { lexical, vector }, limit });
        mode = 'hybrid';
      } catch (e) {
        notice = `embeddings unavailable (${(e as Error).message}); showing lexical results`;
      }
    }
    let requirements: RankedHit[] = [];
    let hidden: HiddenMatch[] = [];
    if (lens) {
      // @tg: implements:: [[openspec:tg-agent-integration#Role results]] {reviewed: "fp:0ed620ec9f12"}
      const sections = rankFor(lens, docs, query, limit, ranked);
      // @tg: implements:: [[openspec:tg-agent-integration#Role requirement lookup]] {reviewed: "fp:0ed620ec9f12"}
      const specs = rankFor(lens, specDocs(project), query, limit, null);
      hits = sections.hits;
      requirements = specs.hits;
      hidden = lens.matches([...sections.hiddenIds, ...specs.hiddenIds]);
    }
    const any = hits.length + requirements.length > 0;
    if (ctx.json) {
      const out = hits.map((h) => ({ id: h.id, score: h.score, file: h.doc.file, startLine: h.doc.startLine, endLine: h.doc.endLine, summary: h.doc.summary, tier: h.tier, ranks: h.ranks, ...(h.similarity === undefined ? {} : { similarity: h.similarity }) }));
      const found = lens ? { requirements: requirements.map((h) => ({ id: h.id, score: h.score, file: h.doc.file, startLine: h.doc.startLine, endLine: h.doc.endLine, summary: h.doc.summary })), ...(hidden.length ? { hidden } : {}) } : {};
      ctx.out(`${toJson({ mode, notice, query, hits: out, ...found }, ctx.jsonFormat)}\n`);
      return any ? EXIT_OK : EXIT_FINDINGS;
    }
    if (!any) {
      ctx.out(`No sections found for "${query}"\n${hiddenLines(hidden).map((l) => `${l}\n`).join('')}${notice ? `Note: ${notice}\n` : ''}`);
      return EXIT_FINDINGS;
    }
    const label = mode === 'hybrid' ? 'hybrid match' : 'lexical match';
    const lines = [`## Search results for "${query}":`, ''];
    for (const h of hits) lines.push(`* Section: [[${h.id}]] (${h.tier === 'exact' ? 'exact match' : label})`, `  Defined in ${h.doc.file}:${h.doc.startLine}-${h.doc.endLine}`, '', quote(h.doc.summary), '');
    lines.push('## To navigate further:', '', '* `tg section "section#id"` — show full content with outgoing/incoming refs', '* `tg search "new query"` — search for something else');
    if (requirements.length) lines.push('## Requirements and scenarios:', '', ...requirements.flatMap((h) => [`* [[${h.id}]]`, `  Defined in ${h.doc.file}:${h.doc.startLine}-${h.doc.endLine}`, '', quote(h.doc.summary), '']));
    if (hidden.length) lines.push(...hiddenLines(hidden));
    if (notice) lines.push('', `Note: ${notice}`);
    ctx.out(`${lines.join('\n')}\n`);
    return EXIT_OK;
  },
});

// @tg: implements:: [[openspec:tg-search#Derived cache]] {reviewed: "fp:cbf9ac10cfd0"}
export const reindex = command({
  name: 'reindex',
  summary: st`Update the embedding cache in ${st.loc('.tg/')} that ${st.cmd('tg search')} uses to rank by meaning`,
  description: st`Embeds the sections that are new or changed since the last run. ${st.cmd('tg search')} does the same when it runs, so this command only fills the cache ahead of time. Without an embedding provider it does nothing; with one, the text of the sections is sent to it.`,
  seeAlso: [{ type: 'command', target: ['search'] }, { type: 'topic', target: ['embeddings'] }],
  group: 'Search and read',
  exitCodes: {
    [EXIT_OK]: 'cache up to date, or no embedding provider set up',
    [EXIT_ERROR]: 'usage error or embedding failed',
  },
  async run(ctx) {
    const project = open(ctx);
    if (!project) return EXIT_ERROR;
    let config: EmbedConfig | null;
    try {
      config = embedConfig(ctx.env, ctx.fetch);
    } catch (e) {
      ctx.err(`${(e as Error).message}\n`);
      return EXIT_ERROR;
    }
    if (!config) {
      ctx.out('Lexical search needs no index. Set TG_EMBED_PROVIDER (ollama or openai) or TG_EMBED_KEY to enable embeddings.\n');
      return EXIT_OK;
    }
    const docs = buildSearchDocs(project.index(), (p) => project.text(p));
    try {
      const { embedded, reused } = await new VectorCache(join(ctx.root, '.tg')).sectionVectors(docs, config);
      ctx.out(`Indexed ${docs.length} sections as ${embedded + reused} chunks with ${config.label}: ${embedded} embedded, ${reused} reused.\n`);
      return EXIT_OK;
    } catch (e) {
      ctx.err(`embedding failed: ${(e as Error).message}\n`);
      return EXIT_ERROR;
    }
  },
});

register(search, reindex);
