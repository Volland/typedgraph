// Syntax highlighting and file names of the code blocks in Markdown pages.

// What tg adds to Markdown and to code comments: edge lines, links, embeds and query blocks.
const typedGraph = {
  name: 'typed-graph',
  scopeName: 'text.typed-graph',
  patterns: [{ include: '#comment' }, { include: '#query' }, { include: '#embed' }, { include: '#edge' }, { include: '#marker' }, { include: '#link' }, { include: '#properties' }],
  repository: {
    comment: { begin: '^//(?=\\s@(?:tg|lat):)', end: '$', name: 'comment', patterns: [{ include: '#edge' }, { include: '#marker' }, { include: '#link' }, { include: '#properties' }] },
    query: { begin: '^(\\s*)(```)(graph-query)\\s*$', end: '^\\s*(```)\\s*$', beginCaptures: { 2: { name: 'punctuation' }, 3: { name: 'keyword' } }, endCaptures: { 1: { name: 'punctuation' } }, patterns: [{ include: 'source.graph-query' }] },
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
  injectTo: ['text.html.markdown', 'source.ts', 'source.js', 'text.asciidoc'],
  injectionSelector: 'L:text.html.markdown - meta.embedded, L:comment.line, L:text.asciidoc',
};

/** A graph-query block: optional `option: value` lines, then Cypher. */
const graphQuery = {
  name: 'graph-query',
  scopeName: 'source.graph-query',
  embeddedLangs: ['cypher'],
  patterns: [{ match: '^\\s*((?:view|columns|backend|limit|title|layout|(?:node|edge)(?:\\.[\\w-]+)?))(:)\\s+(.*)$', captures: { 1: { name: 'tg.property' }, 2: { name: 'punctuation' }, 3: { name: 'string' } } }, { match: '\\{\\{[\\w.]+\\}\\}', name: 'tg.property' }, { include: 'source.cypher' }],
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

// @tg: implements:: [[openspec:website#Readable code blocks]]
export const shikiConfig = { langs: ['yaml', 'cypher', graphQuery, typedGraph, 'markdown', 'typescript', 'asciidoc'], theme, transformers: [fileName] };
