import { runInNewContext } from 'node:vm';
import { beforeAll, describe, expect, it } from 'vitest';
import formerPages from './former-pages.json';
import { attributes, buildSite, DIST, exists, filesBelow, readPage, target } from './built-site';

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
});
