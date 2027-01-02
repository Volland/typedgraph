import { parseEdges, parseProps, scanElements, type ElementOccurrence, type ParsedEdge, type Props } from '@typedgraph/core';
import { Marked, type Token, type Tokens } from 'marked';
import { capital, describeProps, edgeLabel, edgesOnly } from './edges.js';
import { escapeHtml } from './escape.js';
import { highlightLines } from './highlight.mjs';
import { iconHtml, type IconName, type Meaning } from './icons.js';

export interface LinkTargets {
  /** The page a `[[wiki link]]` leads to, with the text to show when it has no alias; null when it leads nowhere. */
  wiki(target: string): { href: string; title: string; code: boolean; icon: Meaning } | null;
  /** The page a relative Markdown link leads to; null when the explorer does not show that file. */
  relative(href: string): string | null;
  /** Lower-case tags of the elements that the project's types declare. */
  elements?: ReadonlySet<string>;
  /** The address of an element by its id; without it, elements have no link to themselves. */
  element?: ((id: string) => string) | undefined;
}

interface EdgeRow { icon: Meaning | null; label: string; negative: boolean; to: Token[]; facts: string; notes: Token[][] }

/** Elements that are the lines of one example or test, shown as rows instead of boxes. */
const ROWS = new Set(['given', 'when', 'then', 'input', 'output']);
const GOOD = new Set(['chosen', 'good']);
const BAD = new Set(['rejected', 'bad']);
const OUTCOMES: Partial<Record<string, IconName>> = { chosen: 'circle-check', rejected: 'circle-dashed' };

/** An element in words: `Rejected` for an option, `Good consequence`, else its tag, with the other attributes as facts. */
function describeElement(tag: string, attrs: Record<string, string>): { label: string; icon: IconName | null; tone: string; id: string | null; facts: string } {
  const { id = '', ...rest } = attrs;
  const name = capital(tag.toLowerCase().replace(/[_-]/g, tag.includes('_') ? ' ' : '-'));
  const key = { option: 'outcome', consequence: 'kind' }[tag.toLowerCase()];
  const state = (key && rest[key]?.trim()) || '';
  if (key) delete rest[key];
  const label = !state ? name : key === 'kind' && state !== 'risk' ? `${capital(state)} ${name.toLowerCase()}` : capital(state);
  const { facts, notes } = describeProps(rest as Props);
  return { label, icon: (key === 'outcome' && OUTCOMES[state]) || null, tone: GOOD.has(state) ? 'good' : BAD.has(state) ? 'bad' : '', id: id.trim() || null, facts: [...facts, ...notes].join(', ') };
}

/** Lines without the indentation they share, which would make them code. */
function dedent(text: string): string {
  const lines = text.split('\n');
  const own = Math.min(...lines.slice(1).filter((l) => l.trim()).map((l) => /^ */.exec(l)![0].length));
  return Number.isFinite(own) ? lines.map((l, i) => (i ? l.slice(own) : l.trimStart())).join('\n') : text.trimStart();
}

/** A property block in words; as written when it is not one. */
function propsText(block: string): string {
  try {
    const { facts, notes } = describeProps(parseProps(block).props);
    return [...facts, ...notes].join(', ');
  } catch {
    return block.slice(1, -1).trim();
  }
}

const EVIDENCE = /^ {0,3}<!--\s*tg:evidence\b[\s\S]*?-->[^\S\n]*(?:\n|$)/;

/** Where the paragraph that `src` starts with ends because a line begins something else; -1 when none does. */
function inParagraph(src: string, begins: (rest: string) => boolean): number {
  for (let i = src.indexOf('\n'); i >= 0 && !/^\s*\n/.test(src.slice(i + 1, i + 200)); i = src.indexOf('\n', i + 1)) if (begins(src.slice(i + 1))) return i + 1;
  return -1;
}

const anchor = (href: string, inner: string, external = false): string => `<a href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noreferrer"' : ''}>${inner}</a>`;

/**
 * Render project text. HTML in it is shown as text, links lead only to web pages and to the explorer's own pages, and
 * images become links, so a page never loads anything from elsewhere.
 */
// @tg: implements:: [[openspec:explorer#Safe pages]] {reviewed: "fp:45521e21db2a"}
// @tg: implements:: [[explorer#Project text never runs]] {reviewed: "fp:45521e21db2a"}
// @lat: [[explorer#Project text never runs]]
// @tg: implements:: [[openspec:explorer#Typed parts of a section]]
// @tg: implements:: [[openspec:explorer#Links to elements]] {confidence: partial}
// @tg: implements:: [[explorer#Typed parts follow the ontology]] {reviewed: "fp:45521e21db2a"}
export function renderMarkdown(text: string, targets: LinkTargets): string {
  const link = (href: string, inner: string): string => {
    if (/^https?:\/\//i.test(href)) return anchor(href, inner, true);
    if (/^[a-z][a-z0-9+.-]*:|^\/\/|^#/i.test(href)) return `<span class="dead">${inner}</span>`;
    const own = targets.relative(href);
    return own ? anchor(own, inner) : `<span class="dead">${inner}</span>`;
  };
  /** The element that `src` starts with, if the page shows it as one. */
  const element = (src: string): ElementOccurrence | null => {
    const e = /^ {0,3}<[A-Za-z]/.test(src) ? scanElements(src)[0] : undefined;
    return e && e.line === 1 && !e.unclosed && (e.attrs.id?.trim() || targets.elements?.has(e.tag.toLowerCase())) ? e : null;
  };
  const md = new Marked({
    gfm: true,
    renderer: {
      html: ({ text: raw, block, ...token }: Tokens.HTML | Tokens.Tag) => ('alternatives' in token ? '<h2>Alternatives</h2>\n' : block ? `<p class="raw">${escapeHtml(raw.trimEnd())}</p>` : escapeHtml(raw)),
      link({ href, tokens }: Tokens.Link) {
        return link(href, this.parser.parseInline(tokens));
      },
      image: ({ href, text: alt }: Tokens.Image) => link(href, `[image${alt ? `: ${escapeHtml(alt)}` : ''}]`),
      // `web/copy.ts` copies the text of the block around a button.
      code: ({ text: code, lang }: Tokens.Code) => `<div class="block"><button type="button" class="copy" aria-label="Copy">${iconHtml('copy')}<span class="unseen" aria-live="polite">Copy</span></button><pre tabindex="0"><code>${highlightLines(code, `.${/^[\w+#-]*/.exec(lang ?? '')![0]}`).join('\n')}</code></pre></div>\n`,
    },
    extensions: [
      {
        // A part that the project's types declare, or that has an address, such as `<option id="redis" outcome="rejected">`.
        name: 'element',
        level: 'block',
        start: (src) => inParagraph(src, (rest) => !!element(rest)),
        tokenizer(src) {
          const e = element(src);
          if (!e) return undefined;
          const raw = src.split('\n').slice(0, e.endLine).join('\n');
          return { type: 'element', raw, tag: e.tag.toLowerCase(), ...describeElement(e.tag, e.attrs), row: ROWS.has(e.tag.toLowerCase()), tokens: this.lexer.blockTokens(dedent(e.text), []) };
        },
        renderer(token) {
          const { tag, label, icon, tone, id, facts, row } = token as unknown as ReturnType<typeof describeElement> & { tag: string; row: boolean };
          const head = `<span class="out">${icon ? iconHtml(icon) : ''}${escapeHtml(label)}${id ? ` <code>${escapeHtml(id)}</code>` : ''}</span>${id && targets.element ? `<a class="hash" href="${escapeHtml(targets.element(id))}" aria-label="Link to ${escapeHtml(`${tag} ${id}`)}">${iconHtml('hash')}</a>` : ''}${facts ? ` <span class="props">${escapeHtml(facts)}</span>` : ''}`;
          const body = this.parser.parse(token.tokens ?? []);
          return `<section${id ? ` id="^${escapeHtml(id)}"` : ''} class="el${row ? ' row' : ''}${tone ? ` ${tone}` : ''}" aria-label="${escapeHtml(id ? `${label} ${id}` : label)}">${row ? `<div>${head}</div><div>${body}</div>` : `<p>${head}</p>${body}`}</section>\n`;
        },
      },
      {
        // Lines that hold nothing but an edge, and the comment with the evidence for a section.
        name: 'edges',
        level: 'block',
        start: (src) => inParagraph(src, (rest) => EVIDENCE.test(rest) || !!edgesOnly(rest.split('\n', 1)[0]!)),
        tokenizer(src) {
          // In a list with other items an edge stays an item.
          if (!this.lexer.state.top) return undefined;
          const comment = EVIDENCE.exec(src)?.[0];
          const edges: ParsedEdge[] = comment ? parseEdges(comment).edges : [];
          let raw = comment ?? '';
          if (!comment) {
            const lines = src.split('\n');
            for (let i = 0, found: ParsedEdge[] | null; i < lines.length; i++) {
              if (!lines[i]!.trim()) continue;
              found = edgesOnly(lines[i]!);
              if (!found) break;
              edges.push(...found);
              raw = lines.slice(0, i + 1).join('\n');
            }
          }
          if (!edges.length) return undefined;
          const rows = edges.map((e): EdgeRow => {
            const target = `${e.target}${e.subpath ? `#${e.subpath}` : ''}`;
            const { facts, notes } = describeProps(e.props);
            return { icon: targets.wiki(target)?.icon ?? null, label: edgeLabel(e.sign, e.type), negative: e.sign < 0, to: this.lexer.inlineTokens(`[[${target}${e.alias ? `|${e.alias}` : ''}]]`, []), facts: facts.join(', '), notes: notes.map((n) => this.lexer.inlineTokens(n, [])) };
          });
          return { type: 'edges', raw, rows };
        },
        renderer(token) {
          const rows = (token as unknown as { rows: EdgeRow[] }).rows.map((r) => `<li><span class="edge${r.negative ? ' against' : ''}">${escapeHtml(r.label)}</span><div>${r.icon ? iconHtml(r.icon.icon, r.icon.label) : ''}<strong>${this.parser.parseInline(r.to)}</strong>${r.facts ? ` <span class="props">${escapeHtml(r.facts)}</span>` : ''}${r.notes.map((n) => `<p>${this.parser.parseInline(n)}</p>`).join('')}</div></li>`);
          return `<ul class="edges" aria-label="Links from this section">${rows.join('')}</ul>\n`;
        },
      },
      {
        name: 'wiki',
        level: 'inline',
        start: (src) => src.indexOf('[['),
        tokenizer(src) {
          const m = /^\[\[([^[\]|]+?)\\?(?:\|([^[\]]+))?\]\]/.exec(src);
          return m ? { type: 'wiki', raw: m[0], target: m[1]!.trim(), alias: m[2]?.trim() } : undefined;
        },
        renderer(token) {
          const { target, alias } = token as unknown as { target: string; alias?: string };
          const to = targets.wiki(target);
          // A session lives on its author's machine, so no page is missing.
          if (!to && target.startsWith('session:')) return `<code>${escapeHtml(alias ?? target)}</code>`;
          // A link that leads nowhere: the role allows the description, which the page also shows as a tooltip.
          if (!to) return `<span class="dead" role="link" aria-disabled="true" aria-description="No page for this link">${escapeHtml(alias ?? target)}</span>`;
          const title = escapeHtml(alias ?? to.title);
          return anchor(to.href, to.code && !alias ? `<code>${title}</code>` : title);
        },
      },
      {
        // `motivated_by::` at the start of a line or list item.
        name: 'edge',
        level: 'inline',
        start: (src) => src.search(/[-+]?[\p{L}_][\p{L}\p{N}_-]*::\s*\[\[/u),
        tokenizer(src) {
          const m = /^([-+]?)([\p{L}_][\p{L}\p{N}_-]*)::(?=\s*\[\[)/u.exec(src);
          return m ? { type: 'edge', raw: m[0], label: edgeLabel(m[1] === '-' ? -1 : 1, m[2]!) } : undefined;
        },
        renderer: (token) => `<span class="edge">${escapeHtml(String(token.label))}</span>`,
      },
      {
        // The properties of an edge, `{since: "2.3"}`.
        name: 'props',
        level: 'inline',
        start: (src) => src.search(/\{\s*[\w-]+:\s/),
        tokenizer(src) {
          const m = /^\{\s*[\w-]+:\s[^{}\n]*\}/.exec(src);
          return m ? { type: 'props', raw: m[0], text: propsText(m[0]) } : undefined;
        },
        renderer: (token) => `<span class="props">${escapeHtml(String(token.text))}</span>`,
      },
    ],
  });
  const tokens = md.lexer(text);
  // Options that were not chosen are introduced by a heading.
  const first = tokens.findIndex((t) => t.type === 'element' && t.tag === 'option');
  if (first >= 0 && tokens.some((t) => t.type === 'element' && t.tag === 'option' && t.tone !== 'good')) tokens.splice(first, 0, { type: 'html', block: true, raw: '', text: '', alternatives: true });
  return md.parser(tokens);
}
