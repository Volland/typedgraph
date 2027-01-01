// How the website renders Markdown: articles/, docs/user-guide/ and site/src/content/.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { satteri } from '@astrojs/markdown-satteri';
import { parse } from 'yaml';
import { helpHtml } from './.generated/cli-help.mjs'; // made by build.mjs
import { shikiConfig } from './highlight.mjs';

const ROOT = new URL('../', import.meta.url);
const GUIDE = 'docs/user-guide/';
const SITE = 'https://typedgraph.org/';

/** The page each article and text page is published at, by file; articles without a `page` are not published. */
function publishedPages() {
  const pages = new Map();
  for (const folder of ['articles/', 'site/src/content/pages/']) {
    for (const file of readdirSync(new URL(folder, ROOT)).filter((f) => f.endsWith('.md'))) {
      const frontmatter = /^---\n([^]*?)\n---\n/.exec(readFileSync(new URL(folder + file, ROOT), 'utf8'));
      const page = frontmatter && parse(frontmatter[1]).page;
      if (page) pages.set(folder + file, `${page}.html`);
    }
  }
  return pages;
}

/**
 * Links in Markdown work on GitHub too: they name the Markdown file, or the full address of a page that has none.
 * On the website both lead to the page with a relative link, so a local copy of the website does not lead to the published one.
 */
// @tg: implements:: [[openspec:website#Links reach their target]] {confidence: partial, note: "links in Markdown; the tests in site/test check all others"}
const pageLinks = () => {
  const pages = publishedPages();
  const pageOf = (file) => (file.startsWith(GUIDE) ? `docs/${file.slice(GUIDE.length, -3)}.html` : pages.get(file));
  return {
    name: 'page-links',
    link(node, ctx) {
      if (!ctx.fileURL) return;
      const [, path, anchor = ''] = /^([^#]*)(#.*)?$/.exec(node.url);
      const isFile = path.endsWith('.md') && !/^(?:\/|[a-z][a-z+.-]*:)/i.test(path);
      if (!isFile && !path.startsWith(SITE)) return;
      const inRepository = (url) => decodeURIComponent(url.href.slice(ROOT.href.length));
      const file = isFile && new URL(path, ctx.fileURL);
      const to = file ? existsSync(file) && pageOf(inRepository(file)) : path.slice(SITE.length);
      if (to === false || to === undefined) throw new Error(`${ctx.fileURL.pathname}: ${node.url} is not a page of the website`);
      const from = posix.dirname(pageOf(inRepository(ctx.fileURL)) ?? 'index.html');
      ctx.setProperty(node, 'url', (posix.relative(from, to) || '.') + (to === '' || to.endsWith('/') ? '/' : '') + anchor);
    },
  };
};

/** A ```` ```tg-help ```` block names a command, and the page shows its help there: usage and summary in place of the block, the tables after the text that follows it. */
const commandHelp = {
  name: 'command-help',
  code(node, ctx) {
    if (node.lang !== 'tg-help') return;
    const { intro, tables } = helpHtml(node.value);
    const { children } = ctx.parent(node);
    const from = ctx.indexOf(node);
    const heading = children.findIndex((child, i) => i > from && child.type === 'heading');
    const last = children[(heading < 0 ? children.length : heading) - 1];
    if (last === children[from]) return { raw: `${intro}\n\n${tables}` };
    ctx.insertAfter(last, { raw: tables });
    return { raw: intro };
  },
};

const isBlank = (node) => node.type === 'text' && !node.value.trim();
/** The <em> of a paragraph that holds nothing else, or null. */
const onlyEmphasis = (node) => (node?.type === 'element' && node.tagName === 'p' && node.children.length === 1 && node.children[0].tagName === 'em' ? node.children[0] : null);
const isRule = (node) => node?.type === 'element' && node.tagName === 'hr';

/** An emphasized paragraph right after the title is the standfirst, and one at the very end a note. Rules that set them off are dropped. */
const standfirstAndNote = () => ({
  name: 'standfirst-and-note',
  after(root, ctx) {
    const blocks = root.children.filter((node) => !isBlank(node));
    if (blocks[0]?.tagName !== 'h1') return;
    const standfirst = onlyEmphasis(blocks[1]);
    if (standfirst) {
      ctx.setField(blocks[1], 'children', standfirst.children);
      ctx.setProperty(blocks[1], 'className', ['standfirst']);
      if (isRule(blocks[2])) ctx.removeNode(blocks[2]);
    }
    const last = blocks.length - 1;
    if (last > 1 && onlyEmphasis(blocks[last])) {
      ctx.setProperty(blocks[last], 'className', ['note']);
      if (isRule(blocks[last - 1]) && last > 3) ctx.removeNode(blocks[last - 1]);
    }
  },
});

/** Markdown tables always have a heading row; one whose cells are all empty is left out of the page. */
const emptyTableHeads = {
  name: 'empty-table-heads',
  element: {
    filter: ['thead'],
    visit(node, ctx) {
      if (!ctx.textContent(node).trim()) ctx.removeNode(node);
    },
  },
};

// @tg: implements:: [[openspec:website#Text pages written in Markdown]] {confidence: partial, note: "rendering; the layout and the routes are in site/src", reviewed: "fp:abfda50c6958"}
export const markdown = {
  syntaxHighlight: 'shiki',
  shikiConfig,
  processor: satteri({
    mdastPlugins: [pageLinks, commandHelp],
    hastPlugins: [standfirstAndNote, emptyTableHeads],
    // `{#anchor}` after a heading. Not `attributes`, which would also read braces after code and emphasis in ordinary text.
    features: { smartPunctuation: false, headingAttributes: true },
  }),
};
