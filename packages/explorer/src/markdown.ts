import { Marked, type Tokens } from 'marked';

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ENTITIES[c]!);

export interface LinkTargets {
  /** The page a `[[wiki link]]` leads to, with the text to show when it has no alias; null when it leads nowhere. */
  wiki(target: string): { href: string; title: string; code: boolean } | null;
  /** The page a relative Markdown link leads to; null when the explorer does not show that file. */
  relative(href: string): string | null;
}

const anchor = (href: string, inner: string, external = false): string => `<a href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noreferrer"' : ''}>${inner}</a>`;

/**
 * Render project text. HTML in it is shown as text, links lead only to web pages and to the explorer's own pages, and
 * images become links, so a page never loads anything from elsewhere.
 */
// @tg: implements:: [[openspec:explorer#Safe pages]]
// @tg: implements:: [[explorer#Project text never runs]]
// @lat: [[explorer#Project text never runs]]
export function renderMarkdown(text: string, targets: LinkTargets): string {
  const link = (href: string, inner: string): string => {
    if (/^https?:\/\//i.test(href)) return anchor(href, inner, true);
    if (/^[a-z][a-z0-9+.-]*:|^\/\/|^#/i.test(href)) return `<span class="dead">${inner}</span>`;
    const own = targets.relative(href);
    return own ? anchor(own, inner) : `<span class="dead">${inner}</span>`;
  };
  const md = new Marked({
    gfm: true,
    renderer: {
      html: ({ text: raw, block }: Tokens.HTML | Tokens.Tag) => (block ? `<p class="raw">${escapeHtml(raw.trimEnd())}</p>` : escapeHtml(raw)),
      link({ href, tokens }: Tokens.Link) {
        return link(href, this.parser.parseInline(tokens));
      },
      image: ({ href, text: alt }: Tokens.Image) => link(href, `[image${alt ? `: ${escapeHtml(alt)}` : ''}]`),
      code: ({ text: code }: Tokens.Code) => `<pre tabindex="0"><code>${escapeHtml(code)}</code></pre>`,
    },
    extensions: [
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
          if (!to) return `<span class="dead" title="No page for this link">${escapeHtml(alias ?? target)}</span>`;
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
          return m ? { type: 'edge', raw: m[0], label: `${m[1] === '-' ? 'not ' : ''}${m[2]!.replace(/_/g, ' ')}` } : undefined;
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
          return m ? { type: 'props', raw: m[0] } : undefined;
        },
        renderer: (token) => `<span class="props">${escapeHtml(token.raw.slice(1, -1).trim())}</span>`,
      },
    ],
  });
  return md.parse(text, { async: false });
}
