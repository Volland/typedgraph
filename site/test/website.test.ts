import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { parse } from 'yaml';
import { beforeAll, describe, expect, it } from 'vitest';
import formerPages from './former-pages.json';
import { attributes, buildSite, DIST, exists, filesBelow, readPage, REPO, target, textOf } from './built-site';

const ARTICLES = join(REPO, 'articles');
const articles = readdirSync(ARTICLES)
  .filter((file) => file.endsWith('.md'))
  .map((file) => {
    const [, frontmatter = '', body = ''] = /^(?:---\n([^]*?)\n---\n)?([^]*)$/.exec(readFileSync(join(ARTICLES, file), 'utf8'))!;
    return { file, details: (parse(frontmatter) ?? {}) as { page?: string; pageTitle?: string; description?: string }, heading: /^# (.+)$/m.exec(body)![1]! };
  });

let pages: string[] = [];

beforeAll(() => {
  buildSite();
  pages = filesBelow(DIST, '.html');
}, 180_000);

describe('website', () => {
  // @tg: verifies:: [[openspec:website#Page for missing addresses#Missing address in a folder]]
  // @lat: [[tests/website#Missing address in a folder]]
  it('has a page for missing addresses that works in every folder', () => {
    const address = 'docs/cli/edgs.html';
    const html = readPage('404.html');
    let shown = '';
    const element = { replaceChildren: (code: { textContent: string }) => (shown = code.textContent) };
    const script = /<script>([^]*?)<\/script>/.exec(html)![1]!;
    runInNewContext(script, { location: { pathname: `/${address}` }, document: { createElement: () => ({}), getElementById: () => element } });
    expect(shown).toBe(`/${address}`);

    const used = [...attributes(html, 'href'), ...attributes(html, 'src')].map((href) => target(address, href)?.file ?? href);
    expect(used).toEqual(expect.arrayContaining(['index.html', 'docs.html', 'assets/style.css', 'assets/logo.svg']));
    expect(used.filter((file) => !exists(file))).toEqual([]);

    expect(html).not.toMatch(/<nav|<footer/);
    expect(html).toContain('<meta name="robots" content="noindex">');
  });

  // @tg: verifies:: [[openspec:website#Addresses stay#Former pages exist]]
  // @lat: [[tests/website#Former pages exist]]
  it('still has every page it had before Astro', () => {
    expect(formerPages.filter((page) => !exists(page))).toEqual([]);
  });

  // @tg: verifies:: [[openspec:website#One build for the website#Nothing from other origins]]
  // @lat: [[tests/website#Nothing from other origins]]
  it('loads nothing from other origins', () => {
    const loaded = pages.flatMap((page) => {
      const html = readPage(page);
      const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).filter((tag) => /rel="(stylesheet|icon|preload|modulepreload|preconnect|dns-prefetch)"/i.test(tag));
      return [...attributes(html, 'src'), ...attributes(html, 'poster'), ...links.flatMap((tag) => attributes(tag, 'href'))].map((url) => `${page}: ${url}`);
    });
    expect(loaded.length).toBeGreaterThan(pages.length);
    expect(loaded.filter((entry) => /: (https?:)?\/\//.test(entry))).toEqual([]);
  });

  // @tg: verifies:: [[openspec:website#Text pages written in Markdown#Article from Markdown]]
  // @lat: [[tests/website#Article from Markdown]]
  it('renders each article that names a page', () => {
    const published = articles.filter((article) => article.details.page);
    expect(published.length).toBeGreaterThan(20);
    for (const { details, heading } of published) {
      const html = readPage(`${details.page}.html`);
      expect(textOf(/<title>([^]*?)<\/title>/.exec(html)![1]!)).toBe(details.pageTitle);
      expect(attributes(html, 'content', 'meta')).toContain(details.description);
      expect(textOf(/<h1[^>]*>([^]*?)<\/h1>/.exec(html)![1]!)).toBe(heading.replaceAll('`', ''));
      expect(html).toContain('<h2');
      expect(attributes(html, 'href', 'a').filter((href) => /^[^/:]+\.md\b/.test(href))).toEqual([]);
    }
  });

  // @tg: verifies:: [[openspec:website#Text pages written in Markdown#Unpublished article]]
  // @lat: [[tests/website#Unpublished article]]
  it('leaves out an article that names no page', () => {
    const unpublished = articles.filter((article) => !article.details.page);
    expect(unpublished.map((article) => article.file)).toContain('intent-graph-not-generated.md');
    const headings = pages.flatMap((page) => [...readPage(page).matchAll(/<h1[^>]*>([^]*?)<\/h1>/g)].map((m) => textOf(m[1]!)));
    expect(unpublished.filter((article) => headings.includes(article.heading.replaceAll('`', '')))).toEqual([]);
  });
});
