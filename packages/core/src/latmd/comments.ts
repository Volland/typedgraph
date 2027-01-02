import { frontmatterClose } from '../schema/frontmatter.js';

/** An HTML comment that opens with `@tg:`. */
export interface TgComment {
  /** 1-based lines of the comment. */
  line: number;
  endLine: number;
  /** Text after `-->` on its last line. */
  tail: string;
  closed: boolean;
}

// As in parseEdges: a backtick fence has no backtick after it, so ```code``` at the start of a line opens nothing.
const FENCE = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/;
const COMMENT = /^ {0,3}<!--/;
const TG = /^\s*@tg:\s*/;

/** The `<!-- @tg: … -->` comments of a Markdown text that start a line outside fenced code and frontmatter. */
export function tgComments(text: string): TgComment[] {
  if (!text.includes('@tg:')) return [];
  const lines = text.split(/\r?\n/);
  const out: TgComment[] = [];
  let fence: string | null = null;
  for (let n = Math.max(0, frontmatterClose(lines) + 1); n < lines.length; n++) {
    const line = lines[n]!;
    const f = FENCE.exec(line)?.[1];
    if (fence) {
      if (f && f[0] === fence[0] && f.length >= fence.length && !line.trim().replace(/^[`~]+/, '')) fence = null;
      continue;
    }
    if (f) {
      fence = f;
      continue;
    }
    if (!COMMENT.test(line)) continue;
    const start = n;
    const from = line.indexOf('<!--') + 4;
    while (n < lines.length && !lines[n]!.slice(n === start ? from : 0).includes('-->')) n++;
    const closed = n < lines.length;
    if (!closed) n = lines.length - 1;
    const inside = [line.slice(from), ...lines.slice(start + 1, n + 1)].join('\n');
    const close = inside.indexOf('-->');
    if (TG.test(closed ? inside.slice(0, close) : inside)) out.push({ line: start + 1, endLine: n + 1, tail: closed ? inside.slice(close + 3).trim() : '', closed });
  }
  return out;
}

/**
 * The text with its closed `<!-- @tg: … -->` comments blanked, line for line, for readers of prose: an edge in a comment
 * is no part of what a requirement or an element says. Text after the `-->` stays.
 */
export function withoutTgComments(text: string): string {
  const comments = tgComments(text).filter((c) => c.closed);
  if (!comments.length) return text;
  const lines = text.split(/\r?\n/);
  for (const c of comments) {
    for (let n = c.line; n <= c.endLine; n++) lines[n - 1] = '';
    lines[c.endLine - 1] = c.tail;
  }
  return lines.join('\n');
}
