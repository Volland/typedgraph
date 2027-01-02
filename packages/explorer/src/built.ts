import { dataPath } from './folder.js';
import { capabilityId, capabilityOf, parseAt } from './links.js';
import { NameSearch } from './search.js';
import { closest, docsNotShown, excerpt, markdownAt, noCapability, noMarkdown, noRequirement, noSection, notShown, noWord, requirementPart } from './source.js';
import type { Answer, CapabilityView, Doc, FileView, Index, Requirement, SearchHit, WordUse } from './types.js';

const same = (a: string, b: string): boolean => a.replace(/\s+/g, ' ').toLowerCase() === b.replace(/\s+/g, ' ').toLowerCase();

/**
 * Answers the requests of the pages from the data files of a static build, as the server answers them from the
 * project. `load` gives the content of a file under `data/`, null when there is none, and throws when it cannot tell.
 */
// @tg: implements:: [[openspec:explorer-static-site#Same pages as dev]] {confidence: partial, reviewed: "fp:03941b82687c"}
// @tg: implements:: [[explorer#One set of answers]] {reviewed: "fp:03941b82687c"}
// @lat: [[explorer#One set of answers]]
export function builtAnswers(load: (path: string) => Promise<unknown>): (url: string) => Promise<Answer<unknown>> {
  const kept = new Map<string, Promise<unknown>>();
  const read = <T>(path: string): Promise<T | null> => {
    let p = kept.get(path);
    if (!p) {
      kept.set(path, (p = load(path)));
      p.catch(() => kept.delete(path));
    }
    return p as Promise<T | null>;
  };
  const index = async (): Promise<Index> => {
    const i = await read<Index>('index.json');
    if (!i) throw new Error('the build has no index');
    return i;
  };
  const view = (file: string): Promise<FileView | null> => (file ? read<FileView>(dataPath('source', file)) : Promise.resolve(null));
  let names: Promise<NameSearch> | null = null;

  async function requirement(id: string, change: string | null): Promise<Answer<Requirement>> {
    const { capabilities } = await index();
    const all = capabilities.flatMap((c) => c.items.map((i) => ({ ...i, capability: c.name })));
    const item = all.find((i) => same(i.id, requirementPart(id)));
    const versions = item && (await read<Record<string, Requirement[]>>(dataPath('requirements', item.capability)))?.[item.id];
    // The first version is the active one, or the only one of a requirement that is not active yet.
    const found = change ? versions?.find((v) => v.change === change) : versions?.[0];
    if (found) return { ok: found };
    const near = item ?? closest(all, id);
    return noRequirement(id, item ? change : null, near && { id: near.id, title: near.name });
  }

  async function capability(id: string): Promise<Answer<CapabilityView>> {
    const all = (await index()).capabilities.map((c) => ({ id: capabilityId(c.name), name: c.name }));
    const name = capabilityOf(id) ?? id;
    const c = all.find((x) => same(x.name, name));
    const found = c && (await read<CapabilityView>(dataPath('capabilities', c.name)));
    if (found) return { ok: found };
    const near = closest(all, id);
    return noCapability(name, near && { id: near.id, title: near.name });
  }

  async function doc(id: string): Promise<Answer<Doc>> {
    const { docs, show } = await index();
    if (show.docs !== 'full') return docsNotShown();
    const all = docs.flatMap((d) => [{ id: d.id, title: d.title, file: d.file }, ...d.sections.map((s) => ({ id: s.id, title: s.title, file: d.file }))]);
    const s = all.find((x) => same(x.id, id));
    const found = s && (await read<Record<string, Doc>>(dataPath('docs', s.file)))?.[s.id];
    if (found) return { ok: found };
    const near = closest(all, id);
    return noSection(id, near && { id: near.id, title: near.title });
  }

  return async (url) => {
    const { pathname, searchParams } = new URL(url, 'http://localhost');
    const p = (name: string): string => searchParams.get(name) ?? '';
    const { file, line } = parseAt(p('at'));
    switch (pathname) {
      case '/api/index':
        return { ok: await index() };
      case '/api/requirement':
        return requirement(p('id'), p('change') || null);
      case '/api/capability':
        return capability(p('id'));
      case '/api/doc':
        return doc(p('id'));
      case '/api/source': {
        const v = await view(file);
        return v ? { ok: excerpt(v, line, p('whole') === '1') } : notShown(file);
      }
      case '/api/markdown': {
        const v = await view(file);
        return v ? markdownAt(v, line ?? 1) : noMarkdown(file);
      }
      case '/api/word': {
        const use = (await read<WordUse[]>('words.json'))?.find((w) => same(w.word, p('word')));
        return use ? { ok: use } : noWord(p('word'));
      }
      case '/api/search':
        names ??= read<SearchHit[]>('names.json').then((n) => new NameSearch(n ?? []));
        names.catch(() => (names = null));
        return { ok: (await names).find(p('q')) };
      default:
        return { missing: { error: 'Not found' } };
    }
  };
}
