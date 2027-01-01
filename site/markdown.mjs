// How the website renders Markdown: articles/, docs/user-guide/ and site/src/content/.
import { readdirSync, readFileSync } from 'node:fs';
import { satteri } from '@astrojs/markdown-satteri';
import { parse } from 'yaml';
import { helpHtml } from './.generated/cli-help.mjs'; // made by build.mjs
import { shikiConfig } from './highlight.mjs';

const ARTICLES = new URL('../articles/', import.meta.url);

/** The page each article is published at, by file name; articles without a `page` are not published. */
function articlePages() {
  const pages = new Map();
  for (const file of readdirSync(ARTICLES).filter((f) => f.endsWith('.md'))) {
    const frontmatter = /^---\n([^]*?)\n---\n/.exec(readFileSync(new URL(file, ARTICLES), 'utf8'));
    const page = frontmatter && parse(frontmatter[1]).page;
    if (page) pages.set(file, `${page}.html`);
  }
  return pages;
}

/** Links between articles name the Markdown file, so they work on GitHub too; on the website they lead to the page. */
// @tg: implements:: [[openspec:website#Links reach their target]] {confidence: partial, note: "links between articles; the tests in site/test check all others"}
const articleLinks = () => {
  const pages = articlePages();
  return {
    name: 'article-links',
    link(node, ctx) {
      const [, file, anchor] = /^([^/:#]+\.md)(#.*)?$/.exec(node.url) ?? [];
      if (!file) return;
      if (!pages.has(file)) throw new Error(`${ctx.fileURL?.pathname ?? 'Markdown'}: ${node.url} is not a published article`);
      ctx.setProperty(node, 'url', pages.get(file) + (anchor ?? ''));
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

// @tg: implements:: [[openspec:website#Text pages written in Markdown]] {confidence: partial, note: "rendering; the layout and the routes are in site/src", reviewed: "fp:630a0cc19973"}
export const markdown = {
  syntaxHighlight: 'shiki',
  shikiConfig,
  processor: satteri({
    mdastPlugins: [articleLinks, commandHelp],
    hastPlugins: [standfirstAndNote, emptyTableHeads],
    // `{#anchor}` after a heading. Not `attributes`, which would also read braces after code and emphasis in ordinary text.
    features: { smartPunctuation: false, headingAttributes: true },
  }),
};
