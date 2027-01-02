// The text of every documentation section, for the search field (site/src/docs-page.ts).
import { docsGroups } from '../../docs';
import type { Section } from '../../docs-search';

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ' };
const plain = (html: string) =>
  html
    .replace(/<\/(?:p|li|t[dhr]|pre|figcaption|div|h\d)>|<br[^>]*>/g, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex || dec ? String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec)) : (ENTITIES[name] ?? all)))
    .replace(/\s+/g, ' ')
    .trim();

export async function GET() {
  const pages = (await docsGroups).flatMap((group) => group.pages);
  const path = (page: (typeof pages)[number]) => [page.group, ...pages.filter((p) => page.slug.startsWith(`${p.slug}/`)).map((p) => p.title), page.title].filter(Boolean).join(' › ');
  const sections: Section[] = pages.flatMap((page) =>
    page.html.split(/(?=<h[1-6][ >])/).flatMap((part) => {
      const [, level, id, title, text] = /^<h([1-6])[^>]*? id="([^"]+)"[^>]*>([^]*?)<\/h\1>([^]*)$/.exec(part) ?? [];
      if (!level) return [];
      return [{ title: plain(title!), page: path(page), href: level === '1' ? page.href : `${page.href}#${id}`, text: plain(text!) }];
    }),
  );
  return new Response(JSON.stringify(sections));
}
