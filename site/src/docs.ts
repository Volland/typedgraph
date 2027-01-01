// The documentation's pages in reading order, grouped as the sidebar and the overview show them.
// @tg: implements:: [[openspec:website#Documentation split into pages]]
import { getCollection, render } from 'astro:content';

const GROUPS: { title: string; pages: string[]; links?: { href: string; title: string }[] }[] = [
  { title: 'Start', pages: ['install'] },
  { title: 'Modelling', pages: ['edges', 'schemas', 'asciidoc'] },
  { title: 'Querying', pages: ['queries', 'graph-view'], links: [{ href: 'query-cheatsheet.html', title: 'Query cheat sheet' }] },
  { title: 'Sidecar', pages: ['sidecar'] },
  { title: 'CLI (tg)', pages: ['cli', 'ci', 'changes', 'roles', 'writes', 'code', 'agents', 'export'] },
  { title: 'More', pages: ['settings', 'faq'] },
];

export type DocsPage = Awaited<ReturnType<typeof load>>[number]['pages'][number];

async function load() {
  const entries = new Map((await getCollection('docs')).map((entry) => [entry.id, entry]));
  const groups = await Promise.all(
    GROUPS.map(async ({ title: group, pages, links = [] }) => ({
      title: group,
      links,
      pages: await Promise.all(
        pages.map(async (slug) => {
          const entry = entries.get(slug);
          if (!entry) throw new Error(`site/src/docs.ts lists ${slug}, which is not in docs/user-guide/`);
          entries.delete(slug);
          const { Content, headings } = await render(entry);
          const title = headings.find((h) => h.depth === 1)?.text;
          if (!title) throw new Error(`docs/user-guide/${slug}.md has no title`);
          return { slug, group, title, href: `docs/${slug}.html`, description: entry.data.description, sections: headings.filter((h) => h.depth === 2), Content };
        }),
      ),
    })),
  );
  if (entries.size) throw new Error(`site/src/docs.ts does not list ${[...entries.keys()].join(', ')}`);
  return groups;
}

/** Every group with its pages. Links are relative to the site's root. */
export const docsGroups = load();
