import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import css from 'highlight.js/lib/languages/css';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import { escapeHtml, unescapeHtml } from './escape.js';
import type { LinkTargets } from './markdown.js';

for (const [name, language] of Object.entries({ bash, c, cpp, css, go, java, javascript, json, python, rust, sql, typescript, xml, yaml })) hljs.registerLanguage(name, language);
hljs.registerAliases(['mts', 'cts'], { languageName: 'typescript' });

/** Past this size, text is shown plain: coloring it would hold up the page. */
const MAX_COLORED = 400_000;

/** The lines of a source file as HTML, colored when its language is known. The text itself is always escaped. */
// @tg: implements:: [[openspec:explorer#Colored code]]
// @tg: implements:: [[explorer#Colors by highlight.js]]
// @lat: [[explorer#Colors by highlight.js]]
export function highlightLines(text: string, path: string): string[] {
  const language = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  if (text.length > MAX_COLORED || !hljs.getLanguage(language)) return text.split(/\r?\n/).map(escapeHtml);
  const html = hljs.highlight(text.replace(/\r\n/g, '\n'), { language, ignoreIllegals: true }).value;
  // A comment or string can span lines: close its tags at the end of each and open them again on the next.
  const open: string[] = [];
  return html.split('\n').map((line) => {
    const start = open.join('');
    for (const [tag] of line.matchAll(/<span [^>]*>|<\/span>/g)) {
      if (tag === '</span>') open.pop();
      else open.push(tag);
    }
    return start + line + '</span>'.repeat(open.length);
  });
}

/**
 * The `[[links]]` in the comments of source lines, which come as HTML. Code is left alone, as `[[` has other meanings there.
 * Where a language is not known there are no comments to see, so that only the `annotated` lines have links.
 */
// @tg: implements:: [[openspec:explorer#Links in comments]]
// @tg: implements:: [[explorer#Links of comments only]]
// @lat: [[explorer#Links of comments only]]
export function linkComments(lines: string[], targets: LinkTargets, annotated: ReadonlySet<number>): string[] {
  return lines.map((line, i) => {
    if (!line.includes('[[')) return line;
    const open: boolean[] = [];
    return line.replace(/<span class="([^"]*)">|<\/span>|\[\[([^[\]|<>]+)((?:\|[^[\]<>]+)?)\]\]/g, (all, kind: string | undefined, target: string | undefined, alias: string) => {
      if (target === undefined) {
        if (kind === undefined) open.pop();
        else open.push(kind.includes('comment'));
        return all;
      }
      const href = open.includes(true) || annotated.has(i + 1) ? targets.wiki(unescapeHtml(target).trim())?.href : null;
      return href ? `[[<a href="${escapeHtml(href)}">${target}${alias}</a>]]` : all;
    });
  });
}

const span = (kind: string, text: string): string => `<span class="md-${kind}">${escapeHtml(text)}</span>`;

/** The lines of a Markdown file as HTML: the text as written, lightly colored, with its links working. */
// @tg: implements:: [[openspec:explorer#Markdown view]] {confidence: partial}
export function markdownLines(text: string, targets: LinkTargets): string[] {
  const link = (href: string | null, shown: string, external = false): string => (href ? `<a href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noreferrer"' : ''}>${escapeHtml(shown)}</a>` : escapeHtml(shown));
  const inline = (s: string): string => {
    const TOKEN = /(`+)(?!`).+?\1(?!`)|\*\*[^*]+\*\*|\[\[([^[\]|]+)(\|[^[\]]+)?\]\]|\[([^[\]]+)\]\(([^()\s]+)\)|https?:\/\/[^\s<>()`]+|<!--.*?-->|([-+]?[\p{L}_][\p{L}\p{N}_-]*::)(?=\s*\[\[)/gu;
    let out = '';
    let at = 0;
    for (const m of s.matchAll(TOKEN)) {
      out += escapeHtml(s.slice(at, m.index));
      at = m.index + m[0].length;
      if (m[2] !== undefined) out += `${span('mark', '[[')}${link(targets.wiki(m[2].trim())?.href ?? null, m[2] + (m[3] ?? ''))}${span('mark', ']]')}`;
      else if (m[4] !== undefined) {
        const web = /^https?:\/\//i.test(m[5]!);
        const href = web ? m[5]! : /^[a-z][a-z0-9+.-]*:|^\/\/|^#/i.test(m[5]!) ? null : targets.relative(m[5]!);
        out += `${span('mark', '[')}${link(href, m[4], web)}${span('mark', `](${m[5]})`)}`;
      } else if (m[6] !== undefined) out += span('edge', m[6]);
      else if (m[1]) out += span('code', m[0]);
      else if (m[0].startsWith('**')) out += span('strong', m[0]);
      else if (m[0].startsWith('<!--')) out += span('mark', m[0]);
      else out += link(m[0], m[0], true);
    }
    return out + escapeHtml(s.slice(at));
  };
  /** The properties of an edge or the attributes of an element: the values stand out. */
  const values = (s: string): string => s.split(/("[^"]*")/).map((t) => (t.startsWith('"') ? `<span class="md-code">${inline(t)}</span>` : t && span('mark', t))).join('');
  const body = (s: string): string => {
    const edge = /^([-+]?[\p{L}_][\p{L}\p{N}_-]*::\s*\[\[[^[\]]+\]\])(\s*\{.*\}\s*)$/u.exec(s);
    return edge ? inline(edge[1]!) + values(edge[2]!) : inline(s);
  };
  let fence: string | null = null;
  /** The lines of the fenced code that is being read, colored; null when its language is not known. */
  let code: string[] | null = null;
  let frontmatter = false;
  const lines = text.split(/\r?\n/);
  return lines.map((line, i) => {
    if (i === 0 && line === '---') {
      frontmatter = true;
      return span('mark', line);
    }
    if (frontmatter) {
      if (line === '---') frontmatter = false;
      return span('mark', line);
    }
    const f = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (f && f[0] === fence[0] && f.length >= fence.length) fence = null;
      else if (code) return code.shift() ?? '';
      return span('code', line);
    }
    if (f) {
      fence = f;
      const language = /^\s*[`~]+\s*([\w+#-]+)/.exec(line)?.[1]?.toLowerCase();
      const close = lines.findIndex((l, n) => n > i && new RegExp(`^\\s*${f[0]}{${f.length},}`).test(l));
      code = language && hljs.getLanguage(language) ? highlightLines(lines.slice(i + 1, close < 0 ? undefined : close).join('\n'), `.${language}`) : null;
      return span('code', line);
    }
    if (/^#{1,6}\s/.test(line)) return `<span class="md-head">${inline(line)}</span>`;
    if (/^\s*<\/?[a-z][\w-]*(?:\s+[\w-]+="[^"]*")*\s*\/?>\s*$/.test(line)) return values(line);
    const item = /^(\s*(?:[-*+]|\d+[.)]|>)\s+)(.*)$/.exec(line);
    return item ? span('mark', item[1]!) + body(item[2]!) : body(line);
  });
}
