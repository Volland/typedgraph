// Syntax highlighting of the website's code, and the file names of its blocks.
import { createHighlighter } from 'shiki';

// What tg adds to Markdown and to code comments: edge lines, links, embeds and query blocks.
const typedGraph = {
  name: 'typed-graph',
  scopeName: 'text.typed-graph',
  patterns: [{ include: '#comment' }, { include: '#query' }, { include: '#embed' }, { include: '#edge' }, { include: '#marker' }, { include: '#link' }, { include: '#properties' }],
  repository: {
    comment: { begin: '^//(?=\\s@(?:tg|lat):)', end: '$', name: 'comment', patterns: [{ include: '#edge' }, { include: '#marker' }, { include: '#link' }, { include: '#properties' }] },
    query: { begin: '^(\\s*)(```)(graph-query)\\s*$', end: '^\\s*(```)\\s*$', beginCaptures: { 2: { name: 'punctuation' }, 3: { name: 'keyword' } }, endCaptures: { 1: { name: 'punctuation' } }, contentName: 'source.graph-query', patterns: [{ include: 'source.graph-query' }] },
    embed: {
      begin: '(\\{\\{)(edge)(:)',
      end: '\\}\\}',
      beginCaptures: { 1: { name: 'punctuation' }, 2: { name: 'keyword' }, 3: { name: 'punctuation' } },
      endCaptures: { 0: { name: 'punctuation' } },
      patterns: [
        { match: '\\s--([\\w]+)->', captures: { 0: { name: 'tg.negative' } } },
        { match: '\\s-\\+?[\\w]+->', name: 'keyword' },
        { match: '\\s(\\.)\\s+([\\w-]+)', captures: { 1: { name: 'punctuation' }, 2: { name: 'tg.property' } } },
      ],
    },
    edge: {
      patterns: [
        { match: '(?<![\\w:])(-[\\w]+)(::)(?=\\s|$)', captures: { 1: { name: 'tg.negative' }, 2: { name: 'punctuation' } } },
        { match: '(?<![\\w:])(\\+?[\\w]+)(::)(?=\\s|$)', captures: { 1: { name: 'keyword' }, 2: { name: 'punctuation' } } },
      ],
    },
    marker: { match: '(?<=(?://|#)\\s)@(?:tg|lat):', name: 'tg.property' },
    link: { match: '(\\[\\[)([^\\]\\n]+)(\\]\\])', captures: { 1: { name: 'punctuation' }, 2: { name: 'tg.link' }, 3: { name: 'punctuation' } } },
    properties: {
      begin: '(?<=\\]\\]\\s?)\\{',
      end: '\\}',
      beginCaptures: { 0: { name: 'punctuation' } },
      endCaptures: { 0: { name: 'punctuation' } },
      patterns: [
        { match: '([\\w-]+)\\s*(:)', captures: { 1: { name: 'tg.property' }, 2: { name: 'punctuation' } } },
        { match: '"[^"\\n]*"', name: 'string' },
        { match: '\\b(?:\\d[\\d.-]*|true|false)(?=\\s*[,}\\]])', name: 'constant' },
        { match: '[\\[\\],]', name: 'punctuation' },
        { match: '[^\\s,}\\[\\]][^,}\\]\\n]*', name: 'string' },
      ],
    },
  },
  injectTo: ['text.html.markdown', 'source.ts', 'source.js', 'text.asciidoc', 'text.session'],
  injectionSelector: 'L:text.html.markdown - meta.embedded, L:comment.line, L:text.asciidoc',
};

/** A graph-query block: optional `option: value` lines, then Cypher. */
const graphQuery = {
  name: 'graph-query',
  scopeName: 'source.graph-query',
  embeddedLangs: ['cypher'],
  patterns: [{ match: '^\\s*((?:view|columns|backend|limit|title|layout|(?:node|edge)(?:\\.[\\w-]+)?))(:)\\s+(.*)$', captures: { 1: { name: 'tg.property' }, 2: { name: 'punctuation' }, 3: { name: 'string' } } }, { include: 'source.cypher' }],
};

/** What Cypher's own grammar lacks. Injected, because it reads the braces of `{path: {{path}}}` as maps. */
const cypherExtras = {
  name: 'cypher-extras',
  scopeName: 'source.cypher.extras',
  injectTo: ['source.cypher', 'source.graph-query', 'text.html.markdown', 'source.shell', 'text.session'],
  injectionSelector: 'L:source.cypher - string - comment, L:source.graph-query - string - comment',
  patterns: [
    { match: '\\{\\{\\s*(?:[\\w.]+(?:\\.\\*)?|…)\\s*\\}\\}|\\$(?:\\w+|<\\w+>|…)', name: 'tg.property' },
    { match: '\\b(?:keys|properties)(?=\\()', name: 'support.function' },
    { match: '\\b(?:OPTIONAL|STARTS|ENDS)\\b', name: 'keyword' },
  ],
};

/** The query in `tg cypher "…"` on a command line. */
const tgCypher = {
  name: 'tg-cypher',
  scopeName: 'source.shell.tg-cypher',
  embeddedLangs: ['cypher'],
  injectTo: ['source.shell', 'text.session'],
  injectionSelector: 'L:source.shell - string - comment',
  patterns: [{ begin: '(?<=\\btg cypher )(["\'])', end: '\\1', beginCaptures: { 0: { name: 'string' } }, endCaptures: { 0: { name: 'string' } }, contentName: 'source.cypher', patterns: [{ include: 'source.cypher' }] }],
};

/** A terminal: commands after `$`, which may span lines, and their output with what tg prints or a file holds. */
const session = {
  name: 'session',
  scopeName: 'text.session',
  embeddedLangs: ['shellscript', 'typescript', 'typed-graph'],
  patterns: [
    { begin: '^(\\$) ', end: '(?<!\\\\)$', beginCaptures: { 1: { name: 'punctuation' } }, contentName: 'source.shell', patterns: [{ include: 'source.shell#typical_statements' }, { include: 'source.shell' }] },
    { match: '^# .*$', name: 'comment' },
    { begin: '^(?=// |export |function )', end: '$', contentName: 'source.ts', patterns: [{ include: 'source.ts' }] },
    { begin: '(</?)([a-z][\\w-]*)', end: '>', beginCaptures: { 1: { name: 'punctuation' }, 2: { name: 'entity.name.tag' } }, endCaptures: { 0: { name: 'punctuation' } }, patterns: [{ match: '[\\w-]+(?==)', name: 'tg.property' }, { match: '"[^"\\n]*"', name: 'string' }] },
    { include: 'text.typed-graph' },
  ],
};

// Colors are the style sheet's, so blocks follow the light and the dark theme.
const color = (scope, name) => ({ scope, settings: { foreground: `var(--${name})` } });
const theme = {
  name: 'site',
  type: 'light',
  fg: 'var(--text)',
  bg: 'var(--code-bg)',
  settings: [
    { settings: { foreground: 'var(--text)', background: 'var(--code-bg)' } },
    color(['comment', 'punctuation', 'keyword.operator', 'meta.brace'], 'muted'),
    color(['keyword', 'storage'], 'accent'),
    color(['entity.name.function', 'support.function', 'markup.underline.link', 'tg.link'], 'code-link'),
    color(['entity.name.tag', 'support.type.property-name', 'variable.parameter', 'variable.other.assignment', 'punctuation.support.type.property-name', 'tg.property'], 'code-name'),
    color(['string', 'punctuation.definition.string'], 'code-string'),
    color(['constant', 'support.type.primitive'], 'code-number'),
    color(['tg.negative'], 'code-negative'),
    { scope: ['markup.heading', 'entity.name.section'], settings: { foreground: 'var(--text)', fontStyle: 'bold' } },
  ],
};

/** ```` ```markdown title="People/Alice.md" ```` puts the file name on top of the block. */
const fileName = {
  name: 'file-name',
  root(root) {
    const title = /(?:^|\s)title="([^"]+)"/.exec(this.options.meta?.__raw ?? '')?.[1];
    if (!title) return;
    const caption = { type: 'element', tagName: 'figcaption', properties: {}, children: [{ type: 'text', value: title }] };
    root.children = [{ type: 'element', tagName: 'figure', properties: { class: 'code-file' }, children: [caption, ...root.children] }];
  },
};

// @tg: implements:: [[openspec:website#Readable code blocks]] {reviewed: "fp:3a3d84819be9"}
export const shikiConfig = { langs: ['yaml', 'cypher', cypherExtras, graphQuery, typedGraph, tgCypher, 'shellscript', 'markdown', 'typescript', 'asciidoc'], theme, transformers: [fileName] };

const highlighter = await createHighlighter({ langs: [...shikiConfig.langs, session], themes: [theme] });

/** The HTML of a code block outside Markdown. */
export function codeBlock(code, lang, style) {
  const plain = {
    pre(node) {
      node.properties = { style, tabindex: '0', 'data-language': lang };
      // Like the plain blocks beside it: a `code` inside would make the text smaller.
      node.children = node.children[0].children;
    },
  };
  return highlighter.codeToHtml(code, { lang, theme: 'site', transformers: [plain] });
}

/** Paths, ids, flags and names such as `graph-query`, which would be read as operators and numbers. */
const isName = (code) => /^(?:[^"]*[/#]|--|\w+-\w|\w+:\w)/.test(code);

/** The parts of a query or an edge line in running text, each with its color; ordinary text has none. */
export function inlineCode(code) {
  if (isName(code)) return [{ content: code }];
  const { tokens } = highlighter.codeToTokens(code, { lang: code.includes(':: ') ? 'typed-graph' : 'graph-query', theme: 'site' });
  return tokens[0].map(({ content, color }) => ({ content, color: color === theme.fg ? undefined : color }));
}
