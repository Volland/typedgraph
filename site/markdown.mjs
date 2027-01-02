// How the website renders Markdown: articles/, docs/user-guide/, docs/query-cheatsheet/ and site/src/content/.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { satteri } from '@astrojs/markdown-satteri';
import { parse } from 'yaml';
import { exitCodesHtml, helpHtml } from './.generated/cli-help.mjs'; // made by build.mjs
import { inlineCode, shikiConfig } from './highlight.mjs';

const ROOT = new URL('../', import.meta.url);
const GUIDE = 'docs/user-guide/';
const CHEAT_SHEET = 'docs/query-cheatsheet/cheatsheet.md';
const SITE = 'https://typedgraph.org/';

/** The page each article and text page is published at, by file; articles without a `page` are not published. */
function publishedPages() {
  const pages = new Map([[CHEAT_SHEET, 'query-cheatsheet.html']]);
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

/** A ```` ```tg-help ```` block names a command, and the page shows its help there: usage and summary in place of the block, the tables after the text that follows it. A ```` ```tg-exit-codes ```` block lists what the codes mean in general. */
const commandHelp = {
  name: 'command-help',
  code(node, ctx) {
    if (node.lang === 'tg-exit-codes') return { raw: exitCodesHtml(node.value) };
    if (node.lang !== 'tg-help') return;
    const from = posix.dirname(fileURLToPath(ctx.fileURL).split(`/${GUIDE}`)[1]);
    const withLinks = (html) => html.replace(/href="docs:([^"]+)"/g, (_, page) => `href="${posix.relative(from, page)}.html"`);
    const { intro, tables } = Object.fromEntries(Object.entries(helpHtml(node.value)).map(([part, html]) => [part, withLinks(html)]));
    const { children } = ctx.parent(node);
    const at = ctx.indexOf(node);
    const heading = children.findIndex((child, i) => i > at && child.type === 'heading');
    const last = children[(heading < 0 ? children.length : heading) - 1];
    if (last === children[at]) return { raw: `${intro}\n\n${tables}` };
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

/** In a table cell with nothing but links to commands, such as `tg check`, they look like the command does in its help. */
const commandLinks = {
  name: 'command-links',
  element: {
    filter: ['td'],
    visit(node, ctx) {
      if (!/^tg(?: [a-z-]+)+(?:, tg(?: [a-z-]+)+)*$/.test(ctx.textContent(node))) return;
      for (const link of node.children) if (link.tagName === 'a' && link.children[0]?.tagName === 'code') ctx.setProperty(link.children[0], 'className', ['cli-command']);
    },
  },
};

const element = (tagName, className, children, properties = {}) => ({ type: 'element', tagName, properties: { ...(className && { className }), ...properties }, children });
const isHeading = (node, tagName) => node.type === 'element' && node.tagName === tagName;

/** Splits nodes into those before the first heading of a level, and one list per heading that starts with it. */
function sections(nodes, tagName) {
  const starts = nodes.flatMap((node, i) => (isHeading(node, tagName) ? [i] : []));
  return [nodes.slice(0, starts[0] ?? nodes.length), ...starts.map((start, i) => nodes.slice(start, starts[i + 1]))];
}

/** Colors the code in running text, which on the cheat sheet is mostly parts of queries. Blocks have their colors already. */
function colored(node) {
  if (node.type !== 'element' || node.tagName === 'pre') return node;
  if (node.tagName !== 'code') return { ...node, children: node.children.map(colored) };
  const code = node.children.map((child) => child.value).join('');
  return { ...node, children: inlineCode(code).map(({ content, color }) => (color ? element('span', undefined, [{ type: 'text', value: content }], { style: `color:${color}` }) : { type: 'text', value: content })) };
}

/** Marks the cells of each table column that holds only code, or "any" before it, so the column gets the background of code. Plain names there, if it is the first column, and under "Properties" have the color of names, like the keys of YAML. */
function markCodeColumns(table) {
  const cells = (row) => row.children.filter((node) => node.tagName === 'td');
  const rows = (node) => (node.tagName === 'tr' ? [node] : (node.children ?? []).flatMap(rows));
  const withoutCode = (node) => (node.tagName === 'code' ? '' : (node.value ?? node.children?.map(withoutCode).join('') ?? ''));
  const body = rows(table).map(cells).filter((row) => row.length);
  const codeOnly = body[0].map((_, column) => body.every((row) => /^(?:[\s,]|any\s)*$/.test(withoutCode(row[column]))));
  const text = (node) => node.value ?? node.children?.map(text).join('') ?? '';
  const heads = rows(table)[0].children.filter((node) => node.tagName === 'th').map(text);
  const named = (node) => (node.tagName === 'code' && /^\w+$/.test(node.children[0].value) ? { ...node, children: [element('span', undefined, node.children, { style: 'color:var(--code-name)' })] } : node);
  const mark = (node) => {
    if (node.tagName === 'tr') {
      const row = cells(node);
      return {
        ...node,
        children: node.children.map((cell) => {
          const column = row.indexOf(cell);
          const names = (codeOnly[column] && column === 0) || heads[column] === 'Properties';
          const properties = codeOnly[column] ? { ...cell.properties, className: ['code-only'] } : cell.properties;
          return { ...cell, properties, children: names ? cell.children.map(named) : cell.children };
        }),
      };
    }
    return node.children ? { ...node, children: node.children.map(mark) } : node;
  };
  return mark(table);
}

/** On the cheat sheet each `##` section is a box, as wide as the class on its heading says, and `###` sections stand side by side in it. */
// @tg: implements:: [[openspec:website#Query cheat sheet from Markdown]] {confidence: partial, note: "the boxes; site/src/pages/query-cheatsheet.astro is the page"}
export const cheatSheet = () => ({
  name: 'cheat-sheet',
  after(root, ctx) {
    if (!ctx.fileURL?.href.endsWith(CHEAT_SHEET)) return;
    const nodes = root.children.filter((node) => !isBlank(node));
    const end = nodes.findLastIndex(isRule);
    const [intro, ...boxes] = sections(nodes.slice(0, end < 0 ? nodes.length : end), 'h2');
    const scrolling = (node) => (isHeading(node, 'table') ? element('div', ['table-scroll'], [markCodeColumns(node)]) : node);
    const cards = boxes.map(([heading, ...content]) => {
      const width = ['full-width', 'half-width'].filter((name) => [heading.properties.className ?? []].flat().includes(name));
      if (width.length !== 1) throw new Error(`${CHEAT_SHEET}: "${ctx.textContent(heading)}" needs the class .full-width or .half-width`);
      const [text, ...parts] = sections(content.map(colored).map(scrolling), 'h3');
      const title = element('h2', undefined, heading.children, { id: heading.properties.id });
      return element('div', ['cheat-card', ...width], [title, ...text, ...(parts.length ? [element('div', ['recipe-grid'], parts.map((part) => element('div', undefined, part)))] : [])]);
    });
    const links = boxes.map(([heading]) => element('a', undefined, heading.children, { href: `#${heading.properties.id}` }));
    ctx.setField(root, 'children', [
      ...intro,
      element('nav', ['cheat-jump'], links, { ariaLabel: 'On this page' }),
      element('section', ['cheat-grid'], cards),
      ...(end < 0 ? [] : [element('div', ['next'], nodes.slice(end + 1))]),
    ]);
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

// @tg: implements:: [[openspec:website#Text pages written in Markdown]] {confidence: partial, note: "rendering; the layout and the routes are in site/src", reviewed: "fp:f63a037f6c40"}
/**
 * Astro keeps rendered Markdown between builds and renders a file again when it or the configuration changes.
 * This makes what else decides how a file looks part of the configuration: these modules, the commands' help and which pages exist.
 */
function cacheKey() {
  const hash = createHash('sha256');
  for (const file of ['site/markdown.mjs', 'site/highlight.mjs', 'site/.generated/cli-help.mjs']) hash.update(readFileSync(new URL(file, ROOT)));
  const guide = readdirSync(new URL(GUIDE, ROOT), { recursive: true }).sort();
  return hash.update(JSON.stringify([...publishedPages(), ...guide])).digest('hex');
}

export const markdown = {
  syntaxHighlight: 'shiki',
  shikiConfig,
  processor: satteri({
    mdastPlugins: [pageLinks, commandHelp],
    hastPlugins: [standfirstAndNote, emptyTableHeads, commandLinks, cheatSheet],
    // `{#anchor .class}` after a heading. Not `attributes`, which would also read braces after code and emphasis in ordinary text.
    features: { smartPunctuation: false, headingAttributes: true },
  }),
};
markdown.processor.options.cacheKey = cacheKey();
