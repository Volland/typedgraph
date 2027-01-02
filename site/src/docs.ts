// The documentation's pages in reading order, grouped as the sidebar and the overview show them.
// @tg: implements:: [[openspec:website#Documentation split into pages]] {reviewed: "fp:d385ac5de7a7"}
import { getCollection, render } from 'astro:content';
import formerAnchors from './former-docs-anchors.json';

/** A sub-page, such as `cli/check`, follows the page it belongs to, and can have sub-pages too. */
const GROUPS: { title: string; pages: string[]; links?: { href: string; title: string }[] }[] = [
  { title: 'Start', pages: ['install'] },
  { title: 'Modelling', pages: ['edges', 'schemas', 'asciidoc'] },
  { title: 'Querying', pages: ['queries', 'graph-view'], links: [{ href: 'query-cheatsheet.html', title: 'Query cheat sheet' }] },
  { title: 'Sidecar', pages: ['sidecar'] },
  { title: 'CLI (tg)', pages: ['cli', 'cli/search', 'cli/check', 'cli/query', 'cli/ontology', 'cli/trace', 'cli/edit', 'cli/agents', 'cli/setup', 'cli/help', 'cli/topics', 'cli/topics/configuration', 'cli/topics/finding-codes', 'cli/topics/theming', 'ci', 'changes', 'roles', 'writes', 'code', 'agents', 'export'] },
  { title: 'More', pages: ['settings', 'faq'] },
];

/** Copied from Lucide (https://lucide.dev), as its package is large. To add one, copy its file to src/icons/. */
const ICONS = import.meta.glob<string>('./icons/*.svg', { query: '?raw', import: 'default', eager: true });

export type DocsPage = Awaited<ReturnType<typeof load>>[number]['pages'][number];

async function load() {
  const entries = new Map((await getCollection('docs')).map((entry) => [entry.id, entry]));
  const groups = await Promise.all(
    GROUPS.map(async ({ title: group, pages, links = [] }) => ({
      title: group,
      links,
      pages: await Promise.all(
        pages.map(async (slug) => {
          const parent = slug.includes('/') ? slug.slice(0, slug.lastIndexOf('/')) : undefined;
          if (parent && !pages.includes(parent)) throw new Error(`site/src/docs.ts lists ${slug} without the page ${parent}`);
          const entry = entries.get(slug);
          if (!entry) throw new Error(`site/src/docs.ts lists ${slug}, which is not in docs/user-guide/`);
          entries.delete(slug);
          const icon = ICONS[`./icons/${entry.data.icon}.svg`];
          if (!parent && !icon) throw new Error(`docs/user-guide/${slug}.md needs an icon from site/src/icons/`);
          const { Content, headings } = await render(entry);
          const title = headings.find((h) => h.depth === 1)?.text;
          if (!title) throw new Error(`docs/user-guide/${slug}.md has no title`);
          return { slug, parent, group, title, href: `docs/${slug}.html`, description: entry.data.description, icon, sections: headings.filter((h) => h.depth === 2), anchors: headings.map((h) => h.slug), html: entry.rendered?.html ?? '', Content };
        }),
      ),
    })),
  );
  if (entries.size) throw new Error(`site/src/docs.ts does not list ${[...entries.keys()].join(', ')}`);
  return groups;
}

/** Every group with its pages. Links are relative to the site's root. */
export const docsGroups = load();

/** Where each section of the former single docs.html is now: its anchor and the page that holds it. */
export async function movedSections(): Promise<Record<string, string>> {
  const pages = (await docsGroups).flatMap((group) => group.pages);
  return Object.fromEntries(
    formerAnchors.map((anchor) => {
      const page = pages.find((p) => p.anchors.includes(anchor));
      if (!page) throw new Error(`No documentation page has the section #${anchor}, which published links point to`);
      return [anchor, page.href];
    }),
  );
}
