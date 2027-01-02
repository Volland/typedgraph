import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { unzipSync } from 'fflate';
import { markdownToHtml } from 'satteri';
import { parse } from 'yaml';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { commands, printHelp } from '../../packages/cli/src/cli.mjs';
import { commandPaths } from '../../packages/cli/src/commands/help-topics/commands.mjs';
import { exitCodesHtml, helpHtml } from '../src/cli-help';
import { type Hit, search, type Section } from '../src/docs-search';
import { ontologyDownloads } from '../src/ontology-downloads';
import formerAnchors from '../src/former-docs-anchors.json';
import formerPages from './former-pages.json';
import { attributes, buildSite, DIST, exists, filesBelow, openPage, readPage, REPO, target, textOf } from './built-site';

const ARTICLES = join(REPO, 'articles');
const articles = readdirSync(ARTICLES)
  .filter((file) => file.endsWith('.md'))
  .map((file) => {
    const [, frontmatter = '', body = ''] = /^(?:---\n([^]*?)\n---\n)?([^]*)$/.exec(readFileSync(join(ARTICLES, file), 'utf8'))!;
    return { file, details: (parse(frontmatter) ?? {}) as { page?: string; pageTitle?: string; description?: string; date?: string; guide?: boolean; summary?: string; tags?: string[] }, heading: /^# (.+)$/m.exec(body)![1]! };
  });

let pages: string[] = [];
let sections: Section[] = [];

beforeAll(() => {
  buildSite();
  pages = filesBelow(DIST, '.html');
  sections = JSON.parse(readPage('assets/docs-search.json')) as Section[];
}, 180_000);

describe('website', () => {
  // @tg: verifies:: [[openspec:website#One build for the website#Pull request that changes the website]]
  // @lat: [[tests/website#Pull request that changes the website]]
  it('is built but not published for pull requests that change it', () => {
    const { on, jobs } = parse(readFileSync(join(REPO, '.github/workflows/pages.yml'), 'utf8')) as { on: Record<string, { paths: string[] }>; jobs: Record<string, { if?: string; steps: { if?: string; uses?: string }[] }> };
    const made = ['site', 'docs/user-guide', 'docs/query-cheatsheet', 'articles', 'spec', 'ontologies', 'packages', 'openspec', 'docs/adr', 'lat.md'];
    expect(on.pull_request!.paths).toEqual(expect.arrayContaining(made.map((folder) => `${folder}/**`)));
    expect(on.pull_request!.paths).toEqual(on.push!.paths);
    const skipped = "github.event_name != 'pull_request'";
    expect([jobs.deploy!.if, jobs.build!.steps.find((step) => step.uses?.includes('upload'))!.if]).toEqual([skipped, skipped]);
  });

  // @tg: verifies:: [[openspec:website#One frame for every page#Same frame on every page]]
  // @lat: [[tests/website#Same frame on every page]]
  it('has the same navigation and footer on every page, with its own entry marked', () => {
    const framed = pages.filter((page) => !/^(?:spec|ns|trace)\/|^(?:docs\/index|404)\.html$/.test(page));
    expect(framed.length).toBeGreaterThan(60);
    const links = (page: string, part: RegExp) => attributes(part.exec(readPage(page))![0], 'href', 'a').map((href) => target(page, href)?.file ?? href);
    const nav = /<nav class="nav">[^]*?<\/nav>/;
    const footer = /<footer>[^]*?<\/footer>/;
    for (const page of framed) {
      expect(links(page, nav), page).toEqual(links('index.html', nav));
      expect(links(page, footer), page).toEqual(links('index.html', footer));
    }
    const marked = (page: string) => [...nav.exec(readPage(page))![0].matchAll(/<a [^>]*class="active"[^>]*>/g)].map((m) => target(page, attributes(m[0], 'href', 'a')[0]!)!.file);
    for (const page of links('index.html', nav).filter((href) => href.endsWith('.html'))) expect(marked(page)).toEqual([page]);

    const sources = join(REPO, 'site/src/pages');
    expect(filesBelow(sources, '.html')).toEqual([]);
    for (const file of filesBelow(sources, '.astro')) expect(readFileSync(join(sources, file), 'utf8'), file).not.toMatch(/<head>|<footer>|site-header/);
  });

  // @tg: verifies:: [[openspec:website#Page for missing addresses#Missing address in a folder]]
  // @lat: [[tests/website#Missing address in a folder]]
  it('has a page for missing addresses that works in every folder', async () => {
    const address = 'docs/cli/edgs.html';
    const html = readPage('404.html');
    const { window, document, type, options } = openPage('404.html', {}, address);
    window.eval([...document.querySelectorAll('script:not([src])')].map((script) => script.textContent).join('\n'));
    expect(textOf(document.querySelector('.missing p')!.innerHTML)).toContain(`no page at /${address}.`);

    const used = [...attributes(html, 'href'), ...attributes(html, 'src'), ...attributes(html, 'data-index')].map((href) => target(address, href)?.file ?? href);
    expect(used).toEqual(expect.arrayContaining(['index.html', 'docs.html', 'assets/style.css', 'assets/logo.svg', 'assets/docs-search.json']));
    expect(used.filter((file) => !exists(file))).toEqual([]);
    await type('schema');
    expect(options().length).toBeGreaterThan(0);
    for (const option of options()) expect(exists(target(address, option.href)!.file), option.href).toBe(true);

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

  // @tg: verifies:: [[openspec:website#Blog list from the articles#Blog lists every article]]
  // @lat: [[tests/website#Blog lists every article]]
  it('lists every article but the guides on the blog, newest first', () => {
    const cards = [...openPage('blog.html').document.querySelectorAll('.post-card')].map((card) => ({
      href: card.getAttribute('href')!,
      text: ['.meta', 'h2', 'p'].map((part) => card.querySelector(part)!.textContent),
    }));
    const listed = articles.filter(({ details }) => details.page && !details.guide);
    for (const { details, heading } of listed) {
      expect(cards.filter((card) => card.href === `${details.page}.html`).map((card) => card.text)).toEqual([[[details.date, ...details.tags!].join(' · '), heading.replaceAll('`', ''), details.summary]]);
    }
    expect(cards.map((card) => card.href).filter((href) => !listed.some(({ details }) => href === `${details.page}.html`))).toEqual(['guides.html', 'example.html']);
    expect(cards.filter((card) => !pages.includes(card.href))).toEqual([]);
    const dates = cards.map((card) => Date.parse(card.text[0]!.split(' · ')[0]!)).filter((date) => !Number.isNaN(date));
    expect(dates).toEqual(dates.toSorted((a, b) => b - a));
  });

  // @tg: verifies:: [[openspec:ontology-gallery#Gallery downloads#Per-ontology zip]]
  // @lat: [[tests/website#Ontology downloads]]
  it('offers each ontology with what it builds on, all of them together, and the schema notes', () => {
    const unzip = (name: string) => unzipSync(readFileSync(join(DIST, `ontologies/${name}.zip`)));
    expect(Object.keys(unzip('zettelkasten'))).toContain('Types/core-types.md');
    expect(Object.keys(unzip('requirements'))).toEqual(expect.arrayContaining(['Types/core-types.md', 'Types/code-types.md', 'Types/Requirements.md', 'README.md']));
    const all = Object.keys(unzip('all'));
    // tg's own node types are not part of the gallery.
    expect(all.filter((path) => path.includes('builtin'))).toEqual([]);
    expect(existsSync(join(DIST, 'ontologies/builtin.zip'))).toBe(false);
    const ids = readdirSync(join(REPO, 'ontologies'), { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name !== 'builtin').map((entry) => entry.name);
    for (const id of ids) {
      if (id !== 'core') expect(all).toContain(`Examples/${id}/README.md`);
      for (const note of readdirSync(join(REPO, 'ontologies', id, 'Types'))) {
        expect(all).toContain(`Types/${note}`);
        expect(readFileSync(join(DIST, 'ontologies', id, note)).equals(readFileSync(join(REPO, 'ontologies', id, 'Types', note)))).toBe(true);
      }
    }
  });

  // @lat: [[tests/website#Unchanged downloads are kept]]
  it('packs only the downloads again whose files changed', async () => {
    const root = mkdtempSync(join(tmpdir(), 'site-'));
    try {
      cpSync(join(REPO, 'ontologies'), join(root, 'ontologies'), { recursive: true });
      const entries = new Map<string, { id: string; digest: string }>();
      let made: string[] = [];
      const store = { get: (id: string) => entries.get(id), keys: () => [...entries.keys()], delete: (id: string) => entries.delete(id), set: (entry: { id: string; digest: string }) => (made.push(entry.id), entries.set(entry.id, entry)) };
      const load = async () => {
        made = [];
        await ontologyDownloads().load({ store, config: { root: pathToFileURL(join(root, 'site/')) }, generateDigest: (data: string) => data, logger: { info() {} } } as never);
        return made.sort();
      };
      expect((await load()).length).toBeGreaterThan(10);
      expect(await load()).toEqual([]);
      appendFileSync(join(root, 'ontologies/okf/README.md'), 'More.');
      expect(await load()).toEqual(['all.zip', 'okf.zip']);
      rmSync(join(root, 'ontologies/okf'), { recursive: true });
      expect(await load()).toEqual(['all.zip']);
      expect([...entries.keys()].filter((id) => id.startsWith('okf'))).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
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

  const topics = () => pages.filter((page) => page.startsWith('docs/') && page !== 'docs/index.html');

  // @tg: verifies:: [[openspec:website#Documentation split into pages#No section lost]]
  // @lat: [[tests/website#No section lost]]
  it('keeps every section of the former single page on exactly one topic page', () => {
    const ids = topics().flatMap((page) => attributes(readPage(page), 'id', 'h[1-6]'));
    expect(formerAnchors.length).toBeGreaterThan(30);
    expect(formerAnchors.filter((anchor) => ids.filter((id) => id === anchor).length !== 1)).toEqual([]);
  });

  // @tg: verifies:: [[openspec:website#Documentation split into pages#Overview lists every page]]
  // @lat: [[tests/website#Overview lists every page]]
  it('lists every topic page on the overview in the groups of the sidebar', () => {
    const [sidebar, main] = readPage('docs.html').split('<main') as [string, string];
    const grouped = (html: string, title: RegExp) => html.split(title).slice(1).map((group) => attributes(group, 'href', 'a').filter((href) => href.startsWith('docs/')));
    expect(grouped(main, /<h2/)).toEqual(grouped(sidebar, /<div class="group"/));
    expect(grouped(main, /<h2/).flat().sort()).toEqual(topics().sort());
    for (const card of main.split('<h3').slice(1)) expect(textOf(/<p>([^]*?)<\/p>/.exec(card)![1]!)).not.toBe('');
    expect(main.match(/<div[^>]*>\s*<span class="icon" aria-hidden="true">[^]*?<svg/g)).toHaveLength(main.split('<h3').length - 1);
    expect(attributes(readPage('docs/index.html'), 'content', 'meta')).toContain('0; url=../docs.html');
  });

  // @tg: verifies:: [[openspec:website#Documentation navigation#Current page marked]]
  // @lat: [[tests/website#Current page marked]]
  it('marks the current page, lists its sections and links its neighbors', () => {
    const html = readPage('docs/edges.html');
    const sidebar = html.slice(html.indexOf('<nav class="docs-nav"'), html.indexOf('<main'));
    expect([...sidebar.matchAll(/<a [^>]*aria-current="page"[^>]*>([^]*?)<\/a>/g)].map((m) => textOf(m[1]!))).toEqual(['Edges and nodes']);
    expect(attributes(sidebar, 'href', 'a').filter((href) => href.startsWith('#'))).toEqual(['#edges', '#nodes', '#embeds']);
    expect(textOf(/<div class="docs-path">([^]*?)<\/div>/.exec(html)![1]!)).toBe('Docs › Modelling');
    const neighbors = html.slice(html.indexOf('<nav class="docs-neighbors"'));
    expect(attributes(neighbors, 'href', 'a').slice(0, 2)).toEqual(['../docs/install.html', '../docs/schemas.html']);
  });

  // @tg: verifies:: [[openspec:website#Documentation navigation#Sidebar keeps its place]]
  // @lat: [[tests/website#Sidebar keeps its place]]
  it('keeps the page that was followed at its height in the sidebar', () => {
    const ROW = 30;
    /** The list on a page after its script ran, with rows of one height and room for ten of them. */
    const open = (path: string, stored?: string) => {
      const { window, document } = openPage(path);
      const list = document.querySelector<HTMLElement>('.docs-pages')!;
      const rows = [...list.querySelectorAll<HTMLElement>('a')].filter((link) => !link.closest('[hidden]'));
      for (const link of list.querySelectorAll('a')) {
        const row = rows.indexOf(link);
        Object.defineProperties(link, { offsetParent: { value: row < 0 ? null : list }, offsetTop: { value: Math.max(row, 0) * ROW }, offsetHeight: { value: row < 0 ? 0 : ROW } });
      }
      Object.defineProperty(list, 'clientHeight', { value: 10 * ROW });
      if (stored) window.sessionStorage.setItem('typedgraph-docs-nav', stored);
      window.eval(document.querySelector('.docs-nav > script')!.textContent!);
      const height = (title: string) => rows.find((link) => link.textContent === title)!.offsetTop - list.scrollTop;
      const leave = () => {
        window.dispatchEvent(new window.Event('pagehide'));
        return window.sessionStorage.getItem('typedgraph-docs-nav') ?? undefined;
      };
      return { list, height, leave };
    };
    const first = open('docs/cli.html');
    first.list.scrollTop = 16 * ROW;
    const clicked = first.height('Set up and migrate');
    expect(clicked).toBeGreaterThan(0);
    const second = open('docs/cli/setup.html', first.leave());
    expect([second.height('Set up and migrate'), second.list.scrollTop < first.list.scrollTop]).toEqual([clicked, true]);

    const far = open('docs/install.html', second.leave());
    expect([far.list.scrollTop, far.height('Install and quick start')]).toEqual([ROW, 0]);
    far.list.scrollTop = 0;
    expect(far.leave()).toBeUndefined();
    expect(open('docs/faq.html').height('FAQ')).toBe(9 * ROW);
  });

  // @tg: verifies:: [[openspec:website#Documentation navigation#Edit link]]
  // @lat: [[tests/website#Edit link]]
  it('links each topic page to its source on GitHub, above its neighbors', () => {
    const topics = pages.filter((page) => page.startsWith('docs/') && page !== 'docs/index.html');
    expect(topics).toContain('docs/cli/check.html');
    for (const page of topics) {
      const { document } = openPage(page);
      const link = document.querySelector<HTMLAnchorElement>('.docs-edit a')!;
      expect([page, link.textContent]).toEqual([page, 'Edit this page on GitHub']);
      const [, file] = /^https:\/\/github\.com\/Volland\/typedgraph\/edit\/main\/(.+)$/.exec(link.href)!;
      expect(file).toBe(page.replace(/^docs\/(.+)html$/, 'docs/user-guide/$1md'));
      expect(existsSync(join(REPO, file!))).toBe(true);
      expect(document.querySelector('.docs-edit')!.nextElementSibling!.className).toBe('docs-neighbors');
    }
  });

  // @tg: verifies:: [[openspec:website#Documentation navigation#Sub-pages]]
  // @lat: [[tests/website#Sub-pages]]
  it('lists sub-pages beneath their page, unfolded while one of them is open', () => {
    const page = openPage('docs/cli/check.html');
    const children = page.document.querySelector<HTMLElement>('.docs-pages .children')!;
    expect([...children.querySelectorAll('a:not(.section)')].map((a) => a.getAttribute('href'))).toEqual(['search', 'check', 'query', 'ontology', 'trace', 'edit', 'agents', 'setup', 'help', 'topics', 'topics/configuration', 'topics/finding-codes', 'topics/theming'].map((name) => `../../docs/cli/${name}.html`));
    expect([children.hidden, children.querySelector('[aria-current="page"]')!.textContent]).toEqual([false, 'Check']);
    expect([...page.document.querySelectorAll('.docs-path a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Docs', '../../docs.html'], ['Commands', '../../docs/cli.html']]);

    const deeper = openPage('docs/cli/topics/theming.html').document;
    expect([...deeper.querySelectorAll<HTMLElement>('.docs-pages .children')].map((list) => list.hidden)).toEqual([false, false]);
    expect([...deeper.querySelectorAll('.docs-path a')].map((a) => a.textContent)).toEqual(['Docs', 'Commands', 'Additional topics']);

    const other = openPage('docs/edges.html');
    const folded = other.document.querySelector<HTMLElement>('.docs-pages .children')!;
    const button = other.document.querySelector<HTMLButtonElement>('.docs-pages .page button')!;
    expect([folded.hidden, button.getAttribute('aria-expanded'), button.getAttribute('aria-controls')]).toEqual([true, 'false', folded.id]);
    button.click();
    expect([folded.hidden, button.getAttribute('aria-expanded')]).toEqual([false, 'true']);
  });

  /** Where the overview sends a reader who opens it with this anchor, or null when it stays open. */
  const forwarded = (hash: string): string | null => {
    const script = [...readPage('docs.html').matchAll(/<script>([^]*?)<\/script>/g)].map((m) => m[1]!).find((code) => code.includes('location.replace'))!;
    let address: string | null = null;
    runInNewContext(script, { location: { hash, search: '', replace: (to: string) => (address = to) }, addEventListener: () => undefined });
    return address;
  };

  // @tg: verifies:: [[openspec:website#Old documentation links forward#Old link to a section]]
  // @lat: [[tests/website#Old link to a section]]
  it('forwards every former anchor to the page that holds the section', () => {
    expect(forwarded('#roles')).toBe('docs/roles.html#roles');
    for (const anchor of formerAnchors) {
      const to = target('docs.html', forwarded(`#${anchor}`)!)!;
      expect(to.anchor).toBe(anchor);
      expect(attributes(readPage(to.file), 'id')).toContain(anchor);
    }
  });

  // @tg: verifies:: [[openspec:website#Old documentation links forward#Unknown anchor]]
  // @lat: [[tests/website#Unknown anchor]]
  it('stays on the overview for an unknown anchor', () => {
    for (const hash of ['', '#no-such-section', '#toString']) expect(forwarded(hash)).toBeNull();
  });

  // @tg: verifies:: [[openspec:website#Links reach their target#Links inside the site]]
  // @lat: [[tests/website#Links inside the site]]
  it('links only to pages and anchors that exist', () => {
    const anchors = new Map(pages.map((page) => [page, new Set(attributes(readPage(page), 'id'))]));
    const broken = pages.flatMap((page) =>
      attributes(readPage(page), 'href')
        .filter((href) => {
          if (/^(?!https?:)[a-z-]+:/i.test(href)) return false;
          const to = target(page, href);
          // The Pages workflow adds the requirement trace after the build.
          if (!to || to.file.startsWith('trace/')) return false;
          return !exists(to.file) || (to.anchor !== '' && !anchors.get(to.file)?.has(to.anchor));
        })
        .map((href) => `${page}: ${href}`),
    );
    expect(broken).toEqual([]);
  });

  // @tg: verifies:: [[openspec:website#Links reach their target#Documentation read on GitHub]]
  // @lat: [[tests/website#Documentation read on GitHub]]
  it('links from the documentation to Markdown files that exist, and to those pages on the website', () => {
    const guide = join(REPO, 'docs/user-guide');
    const cheatSheet = '../query-cheatsheet/cheatsheet.md';
    const links = [...filesBelow(guide, '.md'), cheatSheet].flatMap((file) =>
      [...readFileSync(join(guide, file), 'utf8').replace(/^```[^]*?^```|`[^`\n]*`/gm, '').matchAll(/\]\((?![a-z]+:|#)([^)#]*)[^)]*\)/g)].map((m) => ({ file, to: m[1]! })),
    );
    expect(links.length).toBeGreaterThan(50);
    expect(links.filter(({ file, to }) => (!to.endsWith('.md') && file !== 'README.md') || !existsSync(join(guide, file, '..', to)))).toEqual([]);
    expect(attributes(readPage('query-cheatsheet.html').split('<main')[1]!, 'href', 'a')).toContain('docs/queries.html#cypher');
    expect(attributes(readPage('docs/cli/query.html'), 'href', 'a')).toContain('../../query-cheatsheet.html#tg');
    const hrefs = attributes(readPage('docs/cli/trace.html').split('<main')[1]!, 'href', 'a');
    expect(hrefs).toEqual(expect.arrayContaining(['../changes.html', '../../spec-frameworks.html']));
    expect(attributes(readPage('docs/cli/check.html'), 'href', 'a')).toEqual(expect.arrayContaining(['../../blog-okf-ready.html', '../../spec/tgs/v0.2/#9-validation']));
  });

  // @tg: verifies:: [[openspec:website#Links reach their target#Links from the repository]]
  // @lat: [[tests/website#Links from the repository]]
  it('has no link in the repository that needs forwarding, and none to a missing section', () => {
    const files = execFileSync('git', ['grep', '-lE', 'docs(/[a-z-]+)*\\.html#', '--', '*.md', '*.html', '*.ts', '*.mts', '*.mjs', '*.yml', ':!openspec', ':!site/test', ':!lat.md', ':!**/CHANGELOG.md'], { cwd: REPO, encoding: 'utf8' }).trim().split('\n');
    expect(files).toContain('README.md');
    const links = files.flatMap((file) => [...readFileSync(join(REPO, file), 'utf8').matchAll(/\b(docs(?:\/[a-z-]+)*\.html)#([\w-]+)/g)].map((m) => ({ file, page: m[1]!, anchor: m[2]! })));
    expect(links.filter(({ page, anchor }) => page === 'docs.html' || !exists(page) || !attributes(readPage(page), 'id').includes(anchor))).toEqual([]);
  });
});

describe('query cheat sheet', () => {
  // @tg: verifies:: [[openspec:website#Query cheat sheet from Markdown#Width from the heading]]
  // @lat: [[tests/website#Width from the heading]]
  it('makes a box of each section, as wide as its heading says, and links to it', () => {
    const source = readFileSync(join(REPO, 'docs/query-cheatsheet/cheatsheet.md'), 'utf8');
    const expected = [...source.matchAll(/^## .*\{#([\w-]+) \.(full|half)-width\}$/gm)].map((m) => ({ id: m[1]!, width: `${m[2]}-width` }));
    expect(expected).toHaveLength(source.match(/^## /gm)!.length);
    expect(new Set(expected.map((box) => box.width)).size).toBe(2);
    const page = readPage('query-cheatsheet.html');
    expect([...page.matchAll(/<div class="cheat-card ([\w-]+)"><h2 id="([\w-]+)"/g)].map((m) => ({ id: m[2]!, width: m[1]! }))).toEqual(expected);
    expect(attributes(/<nav class="cheat-jump"[^]*?<\/nav>/.exec(page)![0], 'href', 'a')).toEqual(expected.map((box) => `#${box.id}`));
  });

  // @tg: verifies:: [[openspec:website#Query cheat sheet from Markdown#Section without a width]]
  // @lat: [[tests/website#Section without a width]]
  it('fails on a section without a width, and on one with both', async () => {
    const { cheatSheet } = await import('../markdown.mjs');
    const render = async (heading: string) =>
      markdownToHtml(`# Sheet\n\n## ${heading}\n\nText.\n`, { fileURL: pathToFileURL(join(REPO, 'docs/query-cheatsheet/cheatsheet.md')), features: { headingAttributes: true }, hastPlugins: [cheatSheet] });
    await expect(render('Functions {#functions}')).rejects.toThrow('"Functions" needs the class .full-width or .half-width');
    await expect(render('Functions {.full-width .half-width}')).rejects.toThrow('"Functions" needs the class');
    await expect(render('Functions {.half-width}')).resolves.toBeDefined();
  });

  // @tg: verifies:: [[openspec:website#Query cheat sheet from Markdown#Colors in running text]]
  // @lat: [[tests/website#Colors in running text]]
  it('colors parts of queries in text and tables like in blocks, and leaves paths and names alone', () => {
    const page = readPage('query-cheatsheet.html');
    const colors = (html: string) => [...html.matchAll(/<span style="color:var\(--([\w-]+)\)">([^<]*)<\/span>/g)].map((m) => `${textOf(m[2]!).trim()} ${m[1]}`);
    const blocks = [...page.matchAll(/<pre[^]*?<\/pre>/g)].map((m) => m[0]);
    const text = page.replace(/<pre[^]*?<\/pre>/g, '');
    expect(colors(text)).toEqual(expect.arrayContaining(['{{path}} code-name', '{{fm.*}} code-name', '$activeFile code-name', '"Plan.md" code-string', '1200 code-number', 'keys code-link', '-distrusts code-negative', 'WHERE accent']));
    expect(blocks.flatMap(colors)).toEqual(expect.arrayContaining(['{{path}} code-name', '{{folder}} code-name', '$activeFile code-name']));
    expect(colors(blocks.find((block) => textOf(block).includes('tg cypher "MATCH (q'))!)).toEqual(expect.arrayContaining(['OPTIONAL accent', 'count code-link']));
    for (const plain of ['src/auth/token.ts#refresh', 'graph-query', 'adr:0003', 'UserStory']) expect(text).toContain(`<code>${plain}</code>`);
  });

  // @tg: verifies:: [[openspec:website#Query cheat sheet from Markdown#Columns of code]]
  // @lat: [[tests/website#Columns of code]]
  it('marks the table columns that hold only code', () => {
    const { document } = openPage('query-cheatsheet.html');
    const marked = [...document.querySelectorAll<HTMLTableElement>('.cheat-card table')].map((table) => {
      const rows = [...table.tBodies[0]!.rows].map((row) => [...row.cells].map((cell) => cell.className === 'code-only'));
      expect(new Set(rows.map(String)).size).toBe(1);
      return [...table.tHead!.rows[0]!.cells].map((cell) => cell.textContent).filter((_, column) => rows[0]![column]);
    });
    expect(marked.slice(0, 2)).toEqual([['Variable', 'Becomes'], ['Parameter']]);
    expect(marked.at(-1)).toEqual(['Label', 'Id looks like']);
    const names = [...document.querySelectorAll('td.code-only:first-child span[style="color:var(--code-name)"]')].map((span) => span.textContent);
    expect(names).toEqual(expect.arrayContaining(['{{path}}', '$activeFile', '$<name>', 'Section', 'Requirement', 'Decision', 'CodeSymbol']));
    const properties = [...document.querySelectorAll('#tg ~ .table-scroll td:nth-child(2) code')].filter((code) => /^\w+$/.test(code.textContent));
    expect(properties.map((code) => code.textContent)).toEqual(expect.arrayContaining(['section', 'removedBy', 'signature']));
    for (const code of properties) expect(code.innerHTML).toBe(`<span style="color:var(--code-name)">${code.textContent}</span>`);
  });
});

const marked = (hit: Hit) => hit.excerpt.filter((piece) => piece.match).map((piece) => piece.text.toLowerCase());

describe('documentation search', () => {
  // @tg: verifies:: [[openspec:website#Documentation search#Find a section]]
  // @lat: [[tests/website#Find a section]]
  it('lists sections with the word in the title first and opens them from the keyboard', async () => {
    const hits = search(sections, 'edge');
    const inTitle = hits.map((hit) => hit.title.toLowerCase().includes('edge'));
    expect(inTitle.slice(0, 3)).toEqual([true, true, true]);
    expect(inTitle.indexOf(false)).toBeGreaterThan(inTitle.lastIndexOf(true));
    for (const hit of hits) expect(marked(hit)).toContain('edge');

    const page = openPage('docs/roles.html');
    page.press('/');
    expect(page.document.activeElement).toBe(page.input);
    await page.type('edge');
    expect(page.options().map((option) => option.querySelector('strong')!.textContent)).toEqual(hits.map((hit) => hit.title));
    expect(page.options()[0]!.querySelector('mark')!.textContent!.toLowerCase()).toBe('edge');
    page.press('ArrowDown');
    page.press('ArrowDown');
    page.press('ArrowUp');
    expect(page.options().map((option) => option.getAttribute('aria-selected')).indexOf('true')).toBe(1);
    page.press('Enter');
    expect(page.opened).toEqual([`https://typedgraph.org/${hits[1]!.href}`]);

    await page.type('roles');
    page.press('Escape');
    expect(page.results.hidden).toBe(true);
  });

  it('leads to sections that exist and knows every one', () => {
    for (const { href } of sections) {
      const to = target('docs.html', href)!;
      expect(exists(to.file), href).toBe(true);
      if (to.anchor) expect(attributes(readPage(to.file), 'id')).toContain(to.anchor);
    }
    expect(search(sections, 'agents  ROLE')[0]!.title).toBe('Agents behind a role');
    expect(search(sections, '$activeFile {{').length).toBeGreaterThan(0);
    expect(search(sections, 'ltrim')[0]!.href).toBe('docs/queries.html#cypher');
  });

  // @tg: verifies:: [[openspec:website#Documentation search#No match]]
  // @lat: [[tests/website#No match]]
  it('says when nothing matches', async () => {
    const page = openPage('docs.html');
    await page.type('no such thing anywhere');
    expect(page.options()).toEqual([]);
    expect(page.results.textContent!.trim()).toBe('No section matches. Try a command or a type name.');
  });

  // @tg: verifies:: [[openspec:website#Documentation search#Query stays in the browser]]
  // @lat: [[tests/website#Query stays in the browser]]
  it('requests only the index', async () => {
    const page = openPage('docs/edges.html');
    expect(page.requests).toEqual([]);
    page.input.focus();
    await page.type('secret');
    await page.type('another');
    expect(page.requests).toEqual(['https://typedgraph.org/assets/docs-search.json']);
  });
});

describe('page contents on phones', () => {
  // @tg: verifies:: [[openspec:website#Page contents on phones#Jump to a section]]
  // @lat: [[tests/website#Jump to a section]]
  it('lists the page and its sections behind a button and closes on a choice, Esc or a tap outside', () => {
    const page = openPage('docs/edges.html');
    const button = page.document.querySelector<HTMLButtonElement>('.docs-contents button')!;
    const list = page.document.querySelector<HTMLElement>('.docs-contents nav')!;
    const links = [...list.querySelectorAll('a')];
    const label = () => button.querySelector('.label span:not([aria-hidden])')!.textContent;
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([['Edges and nodes', '#'], ['Edges', '#edges'], ['Typed nodes', '#nodes'], ['Edge property embeds', '#embeds']]);
    // jsdom has no layout: first every section is below the screen, then the second one is at its top.
    const layout = (top: Record<string, number>) => {
      for (const [id, y] of Object.entries(top)) page.document.getElementById(id)!.getBoundingClientRect = () => ({ top: y }) as DOMRect;
    };
    layout({ edges: 900, nodes: 1300, embeds: 1700 });
    button.click();
    expect(label()).toBe('On this page');
    button.click();
    layout({ edges: -400, nodes: 100, embeds: 700 });

    expect(list.hidden).toBe(true);
    button.click();
    expect([list.hidden, button.getAttribute('aria-expanded')]).toEqual([false, 'true']);
    expect(links.filter((link) => link.hasAttribute('aria-current')).map((link) => link.textContent)).toEqual(['Typed nodes']);
    expect([...page.document.querySelectorAll('.docs-pages a.section[aria-current]')].map((link) => link.textContent)).toEqual(['Typed nodes']);
    expect(label()).toBe('Typed nodes');
    links[3]!.click();
    expect(page.opened).toEqual(['https://typedgraph.org/docs/edges.html#embeds']);
    expect([list.hidden, button.getAttribute('aria-expanded')]).toEqual([true, 'false']);

    button.click();
    page.press('Escape');
    expect([list.hidden, page.document.activeElement]).toEqual([true, button]);
    button.click();
    page.document.querySelector('h1')!.dispatchEvent(new page.window.Event('pointerdown', { bubbles: true }) as unknown as Event);
    expect(list.hidden).toBe(true);
  });

  // @tg: verifies:: [[openspec:website#Page contents on phones#Unpinned button]]
  // @lat: [[tests/website#Unpinned button]]
  it('scrolls away with the page once unpinned, on other pages too, until pinned again', () => {
    const parts = (path: string, stored = {}) => {
      const { window, document } = openPage(path, stored);
      const contents = document.querySelector<HTMLElement>('.docs-contents')!;
      const pin = contents.querySelector<HTMLButtonElement>('.pin')!;
      return { stored: () => ({ ...window.localStorage }), button: contents.querySelector('button')!, pin, state: () => [contents.classList.contains('unpinned'), pin.getAttribute('aria-pressed')] };
    };
    const first = parts('docs/edges.html');
    expect([first.state(), first.stored()]).toEqual([[false, 'true'], {}]);
    first.button.click();
    first.pin.click();
    expect(first.state()).toEqual([false, 'false']); // in view while its list is open
    first.button.click();
    expect(first.state()).toEqual([true, 'false']);

    const second = parts('docs/queries.html', first.stored());
    expect(second.state()).toEqual([true, 'false']);
    second.button.click();
    second.pin.click();
    second.button.click();
    expect([second.state(), second.stored()]).toEqual([[false, 'true'], {}]);
  });

  // @tg: verifies:: [[openspec:website#Page contents on phones#Reduced motion]]
  // @lat: [[tests/website#Reduced motion]]
  it('keeps its place and changes at once with reduced motion', () => {
    const { document } = openPage('docs/edges.html');
    const style = document.createElement('style');
    style.textContent = readPage('assets/style.css');
    document.head.append(style);
    const reduced = ([...style.sheet!.cssRules] as CSSMediaRule[]).filter((rule) => rule.media?.mediaText.includes('prefers-reduced-motion')).flatMap((rule) => [...rule.cssRules] as CSSStyleRule[]);
    const last = (selector: string, property: string) => reduced.filter((rule) => rule.selectorText.split(', ').includes(selector)).at(-1)?.style.getPropertyValue(property);
    expect(last('.docs-contents', 'position')).toBe('relative');
    expect(last('.docs-contents .pin', 'display')).toBe('none');
    for (const part of ['button', '.label', '.label span', '.chevron', '.lines i']) expect(last(`.docs-contents ${part}`, 'transition'), part).toBe('none');
  });

  // @tg: verifies:: [[openspec:website#Page contents on phones#Wide screen]]
  // @lat: [[tests/website#Wide screen]]
  it('hides the button on wide screens, and leaves it out where a page has no sections', () => {
    const { window, document } = openPage('docs/edges.html');
    const style = document.createElement('style');
    // Without the rules for narrow screens, the style sheet is what a wide screen gets.
    style.textContent = readPage('assets/style.css');
    document.head.append(style);
    for (const rule of [...style.sheet!.cssRules].reverse()) if ('media' in rule) style.sheet!.deleteRule([...style.sheet!.cssRules].indexOf(rule));
    expect(window.getComputedStyle(document.querySelector('.docs-contents') as never).display).toBe('none');
    expect(window.getComputedStyle(document.querySelector('.docs-nav') as never).display).toBe('flex');
    expect(readPage('docs/settings.html')).not.toContain('docs-contents');
  });
});

describe('code blocks', () => {
  const blocks = () => {
    const { document } = openPage('docs/edges.html');
    return [...document.querySelectorAll('main figure.code-file')];
  };

  // @tg: verifies:: [[openspec:website#Readable code blocks#Edge lines in color]]
  // @lat: [[tests/website#Edge lines in color]]
  it('colors the parts of an edge line and leaves its text alone', () => {
    const code = blocks()[0]!.querySelector('code')!;
    expect(code.textContent!.split('\n').slice(1, 3)).toEqual(['knows:: [[Carol]] {since: 2018, label: "met at conf"}', '-distrusts:: [[Eve]]']);
    const color = (text: string) => [...code.querySelectorAll('.line > span')].find((span) => span.textContent!.trim() === text)?.getAttribute('style');
    expect(['knows', '-distrusts', 'Carol', 'since', '2018', '"met at conf"'].map(color)).toEqual(['accent', 'code-negative', 'code-link', 'code-name', 'code-number', 'code-string'].map((name) => `color:var(--${name})`));
    const css = readPage('assets/style.css');
    // Once for light and twice for dark: by system setting and by the page's switch.
    for (const name of ['code-negative', 'code-link', 'code-name', 'code-number', 'code-string']) expect(css.match(new RegExp(`--${name}: #`, 'g')), name).toHaveLength(3);
  });

  // @tg: verifies:: [[openspec:website#Readable code blocks#Copy a code block]]
  // @lat: [[tests/website#Copy a code block]]
  it('copies the code of a block, and of a terminal session only the commands', async () => {
    const copy = async (page: string, start: string) => {
      const { window, document } = openPage(page);
      const before = document.querySelectorAll('.copy-code').length;
      let copied = '';
      window.matchMedia = (() => ({ matches: false })) as never;
      Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: async (text: string) => void (copied = text) } });
      window.eval(readPage('assets/site.js'));
      const highlighted = [...document.querySelectorAll('pre[data-language]')];
      expect([before, document.querySelectorAll('.copy-code').length]).toEqual([0, highlighted.length]);
      const button = highlighted.find((pre) => pre.textContent!.startsWith(start))!.parentElement!.querySelector<HTMLButtonElement>('.copy-code')!;
      expect(button.getAttribute('aria-label')).toBe('Copy code');
      button.click();
      await vi.waitFor(() => expect(button.getAttribute('aria-label')).toBe('Copied'));
      return copied;
    };
    const edges = blocks()[0]!.querySelector('pre')!.textContent!;
    expect(await copy('docs/edges.html', edges.slice(0, 10))).toBe(edges);
    expect(await copy('index.html', '$ tg sessions enable')).toBe('$ tg sessions enable\n$ tg sessions index\n$ tg harvest'.replaceAll('$ ', ''));
    const query = await copy('agents.html', "$ tg cypher 'MATCH");
    expect(query.split('\n')).toHaveLength(3);
    expect(query).toMatch(/^tg cypher 'MATCH [^]* c\.symbol'$/);
    expect(await copy('docs/writes.html', '$ tg dashboard')).toMatch(/^tg dashboard tg\.md\/why\.excalidraw\.md \\\n +--query "MATCH .* r, b"$/);

    const { window, document } = openPage('docs/edges.html');
    window.matchMedia = (() => ({ matches: false })) as never;
    window.eval(readPage('assets/site.js'));
    expect(document.querySelectorAll('.copy-code, .code-block')).toHaveLength(0);
  });

  // @tg: verifies:: [[openspec:website#Readable code blocks#Terminal sessions in color]]
  // @lat: [[tests/website#Terminal sessions in color]]
  it('colors the commands of a terminal session, and little of their output', () => {
    const sessions = ['agents.html', 'index.html'].flatMap((page) => [...openPage(page).document.querySelectorAll('pre[data-language="session"]')]);
    const colors = (start: string) => {
      const block = sessions.find((pre) => pre.textContent!.startsWith(start))!;
      return [...block.querySelectorAll('.line > span')].map((span) => `${span.textContent!.trim()} ${/--([\w-]+)/.exec(span.getAttribute('style')!)![1]}`);
    };
    expect(colors('$ tg review')).toEqual(expect.arrayContaining(['$ muted', 'tg code-link', 'review code-string', '--since code-number', 'Nothing blocks, 3 warnings since b500a02 text']));
    expect(colors("$ tg cypher 'MATCH")).toEqual(expect.arrayContaining(['MATCH accent', 'RETURN accent', '"option" code-string']));
    expect(colors('$ tg record Constraint')).toEqual(expect.arrayContaining(['--summary code-number', 'evidenced_by accent', 'session:claude/...#t4 code-link']));
    expect(colors('<option')).toEqual(expect.arrayContaining(['option code-name', '@tg: code-name', 'function accent']));
    for (const page of pages.filter((p) => existsSync(join(REPO, 'site/src/pages', p.replace(/\.html$/, '.astro'))))) {
      const plain = [...openPage(page).document.querySelectorAll('main pre:not([data-language])')].map((pre) => pre.textContent);
      expect(plain.filter((text) => !/→|^obsidian:/.test(text!)), page).toEqual([]);
    }
  });

  // @tg: verifies:: [[openspec:website#Readable code blocks#File name on top]]
  // @lat: [[tests/website#File name on top]]
  it('shows the file name above the code, and none above commands', () => {
    expect(blocks().map((block) => block.querySelector('figcaption')!.textContent)).toEqual(['People/Alice.md', 'People/Alice.md', 'People/Bob.md']);
    expect(blocks().every((block) => block.firstElementChild!.tagName === 'FIGCAPTION')).toBe(true);
    const { document } = openPage('docs/sidecar.html');
    expect([...document.querySelectorAll('main pre[data-language="bash"]')].some((pre) => pre.closest('figure'))).toBe(false);
  });
});

describe('command help', () => {
  const EXIT_NAMES = ['EXIT_OK', 'EXIT_FINDINGS', 'EXIT_ERROR'];
  const shownCommands = () =>
    pages.filter((page) => /^docs\/cli[./]/.test(page)).flatMap((page) => {
      const source = readFileSync(join(REPO, page.replace(/^docs\/(.+)html$/, 'docs/user-guide/$1md')), 'utf8');
      return [...source.matchAll(/^#+ (tg .+)\n\n```tg-help\n(.+)\n```$/gm)].map(([, title, line]) => ({ page, title: title!, anchor: title!.toLowerCase().replaceAll(' ', '-'), line: line! }));
    });

  // @tg: verifies:: [[openspec:website#Command help from the command line#Every command documented]]
  // @lat: [[tests/website#Every command documented]]
  it('has one section for every command and sub-command', () => {
    expect(shownCommands().map((section) => section.line).sort()).toEqual(commandPaths(commands()).map(([path]) => `tg ${path}`).sort());
  });

  // @tg: verifies:: [[openspec:website#Command help from the command line#Same text as tg help]]
  // @lat: [[tests/website#Same text as tg help]]
  it('shows for each command what tg help prints, with its arguments', () => {
    const shown = shownCommands();
    for (const { page, title, anchor, line } of shown) {
      expect(line).toBe(title);
      const text = textOf(readPage(page).split(`id="${anchor}"`)[1]!.split(/<h[2-4]/)[0]!);
      const printed: string[] = [];
      expect(printHelp(line.split(' ').slice(1), { out: (s) => void printed.push(s), err: (s) => void printed.push(s) })).toBe(0);
      const help = printed.join('');
      const rowsOf = (part: string) => new RegExp(`^${part}:\\n((?: .*\\n)+)`, 'm').exec(help)?.[1];
      const expected = {
        Options: [rowsOf('Arguments'), rowsOf('Options')].filter((rows) => rows !== undefined),
        'See also': [rowsOf('See also')].filter((rows) => rows !== undefined),
        'Exit codes': [rowsOf('Exit codes')?.replace(/^ +(\d)/gm, (code) => `${code}(${EXIT_NAMES[Number(code)]})`)].filter((rows) => rows !== undefined),
      };
      for (const [part, rows] of Object.entries(expected)) {
        expect([line, part, text.includes(part)]).toEqual([line, part, rows.length > 0]);
        for (const own of rows) expect(text.replace(/\s/g, '')).toContain(own.replace(/\s/g, ''));
      }
    }
  });

  // @tg: verifies:: [[openspec:website#Command help from the command line#Help topics as pages]]
  // @lat: [[tests/website#Help topics as pages]]
  it('shows the help topics that have a page as tg help prints them', () => {
    const squeeze = (text: string) => text.replace(/\s/g, '');
    for (const [page, topic] of [['configuration', 'config-file'], ['finding-codes', 'diagnostics'], ['theming', 'themes']] as const) {
      const main = readPage(`docs/cli/topics/${page}.html`).split('<main')[1]!;
      const printed: string[] = [];
      expect(printHelp([topic], { out: (s) => void printed.push(s), err: (s) => void printed.push(s) })).toBe(0);
      const [listed, example] = printed.join('').split('Example:\n');
      const text = squeeze(textOf(main)).toLowerCase();
      const parts = listed!.split('\n\n').slice(1).filter((part) => part.trim());
      // A title is a heading, and what it says in brackets a sentence below it.
      for (const part of parts) expect(text).toContain(squeeze(part.replace(/^(.*) \((.*)\):\n(?= {3})/, '$1$2.').replace(/^(\S.*):\n(?= {3})/, '$1')).toLowerCase());
      expect(main.match(/<h2/g)).toHaveLength(parts.filter((part) => /^\S.*:\n {3}/.test(part)).length);
      if (example) expect(text).toContain(squeeze(example).toLowerCase());
    }
  });

  // @tg: verifies:: [[openspec:website#Command help from the command line#Links to help topics]]
  // @lat: [[tests/website#Links to help topics]]
  it('links each mention of a help topic to its page', () => {
    const topics = { 'config-file': 'configuration', diagnostics: 'finding-codes', themes: 'theming' };
    const links = new Set<string>();
    for (const page of new Set(shownCommands().map((section) => section.page)).add('docs/cli.html')) {
      for (const code of openPage(page).document.querySelectorAll('.command-help code')) {
        const topic = /^tg help (\S+)$/.exec(code.textContent!)?.[1] ?? (page === 'docs/cli/help.html' ? code.textContent! : '');
        if (!Object.hasOwn(topics, topic)) continue;
        const href = code.parentElement!.getAttribute('href');
        expect([page, topic, href && target(page, href)!.file]).toEqual([page, topic, `docs/cli/topics/${topics[topic as keyof typeof topics]}.html`]);
        links.add(`${page} ${topic}`);
      }
    }
    expect([...links]).toEqual(expect.arrayContaining(['docs/cli.html themes', 'docs/cli/check.html diagnostics', 'docs/cli/help.html config-file', 'docs/cli/help.html themes']));
  });

  // @tg: verifies:: [[openspec:website#Command help from the command line#Exit codes on Commands]]
  // @lat: [[tests/website#Exit codes on Commands]]
  it('lists on Commands what each exit code means', () => {
    const { document } = openPage('docs/cli.html');
    const section = readPage('docs/cli.html').split('id="exit-codes"')[1]!.split('<h2')[0]!;
    expect(section).not.toContain('<details');
    const rows = [...document.querySelectorAll('#exit-codes ~ .command-help')].find((help) => help.textContent!.includes('EXIT_OK'))!.querySelectorAll('tr');
    expect([...rows].map((row) => row.cells[0]!.textContent)).toEqual(Object.entries(EXIT_NAMES).map(([code, name]) => `${code} (${name})`));
    for (const row of rows) expect(row.cells[1]!.textContent).not.toBe('');
    expect(() => exitCodesHtml('0 success\n3 something else')).toThrow('"3 something else" does not start with an exit code of tg');
  });

  // @tg: verifies:: [[openspec:website#Command help from the command line#Commands in tables]]
  // @lat: [[tests/website#Commands in tables]]
  it('shows the commands of a table of commands in their color', () => {
    const marked = (path: string) => [...openPage(path).document.querySelectorAll('.doc td a code.cli-command')].map((code) => code.textContent);
    expect(marked('docs/cli.html').sort()).toEqual(commands().map(({ name }) => `tg ${name}`).sort());
    expect(marked('docs/writes.html')).toEqual([]);
    const styles = readPage('assets/style.css');
    for (const name of ['cli-command', 'diagnostic-code']) expect(styles).toMatch(new RegExp(`\\.${name} \\{ color: var\\(--code-`));
  });

  // @tg: verifies:: [[openspec:website#Command help from the command line#Order of the parts]]
  // @lat: [[tests/website#Order of the parts]]
  it('starts with the usage and ends with the folded exit codes', () => {
    const { document } = openPage('docs/cli/check.html');
    const section: Element[] = [];
    for (let at = document.getElementById('tg-check')!.nextElementSibling; at && at.tagName !== 'H2'; at = at.nextElementSibling) section.push(at);
    const [intro, details, tables, ...rest] = section;
    expect(rest).toEqual([]);
    expect([...intro!.children].map((part) => part.tagName)).toEqual(['PRE', 'P', 'P']);
    expect(details!.textContent).toContain('require-code-mention');
    expect([...tables!.querySelectorAll('strong')].map((title) => title.textContent)).toEqual(['Options', 'See also', 'Exit codes']);
    const exitCodes = tables!.lastElementChild as HTMLDetailsElement;
    expect([exitCodes.tagName, exitCodes.open]).toEqual(['DETAILS', false]);
    expect([...exitCodes.querySelectorAll('td:first-child')].map((cell) => cell.textContent)).toEqual(['0 (EXIT_OK)', '1 (EXIT_FINDINGS)', '2 (EXIT_ERROR)']);
  });

  // @tg: verifies:: [[openspec:website#Command help from the command line#From the usage to an option]]
  // @lat: [[tests/website#From the usage to an option]]
  it('leads from each argument and option in the usage to its row', () => {
    const shown = [...new Set(shownCommands().map(({ page }) => page))].map((page) => openPage(page).document);
    const links = shown.flatMap((document) => [...document.querySelectorAll<HTMLAnchorElement>('.command-help pre a')].map((link) => ({ link, row: document.getElementById(link.hash.slice(1)) })));
    expect(links.length).toBeGreaterThan(0);
    expect(links.filter(({ row }) => row?.tagName !== 'TR').map(({ link }) => link.hash)).toEqual([]);

    const { document } = openPage('docs/cli/check.html');
    const click = (id: string) => document.querySelector<HTMLAnchorElement>(`a[href="#${id}"]`)!.click();
    const lit = () => [...document.querySelectorAll('tr.hit')].map((row) => row.id);
    click('tg-check-arg-scope');
    expect(lit()).toEqual(['tg-check-arg-scope']);
    click('tg-check--json');
    expect(lit()).toEqual(['tg-check--json']);
    expect(document.activeElement!.id).toBe('tg-check--json');
  });

  // @tg: verifies:: [[openspec:website#Command help from the command line#Mouse over an option]]
  // @lat: [[tests/website#Mouse over an option]]
  it('marks the name of the option the mouse is over', () => {
    const { window, document } = openPage('docs/cli/check.html');
    const link = document.querySelector('a[href="#tg-check--json"]')!;
    const mouse = (type: string) => link.dispatchEvent(new window.MouseEvent(type) as unknown as Event);
    const marked = () => [...document.querySelectorAll('.pointed')].map((name) => [name.closest('tr')!.id, name.textContent]);
    mouse('mouseenter');
    expect(marked()).toEqual([['tg-check--json', '--json[=<format>]']]);
    mouse('mouseleave');
    expect(marked()).toEqual([]);
  });

  // @tg: verifies:: [[openspec:website#Command help from the command line#Unknown command]]
  // @lat: [[tests/website#Unknown command]]
  it('fails on a page that names a command tg does not have', () => {
    expect(() => helpHtml('tg serch')).toThrow('"tg serch" is not a tg command');
    expect(() => helpHtml('tg ontology chek')).toThrow('not a tg command');
  });
});
