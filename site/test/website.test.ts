import { beforeAll, describe, expect, it } from 'vitest';
import formerPages from './former-pages.json';
import { attributes, buildSite, DIST, exists, filesBelow, readPage } from './built-site';

let pages: string[] = [];

beforeAll(() => {
  buildSite();
  pages = filesBelow(DIST, '.html');
}, 180_000);

describe('website', () => {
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
