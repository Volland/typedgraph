/**
 * Text edits for `tg record` and `tg link`. They only ever insert lines: a new section at the end of a file, or one
 * edge line inside a section. Nothing that is already there moves or changes, so a diff is a review of exactly what
 * was added.
 */

import { edgeLine } from '../edges/parse.js';

/** True for a typed edge list line, `- type:: …` or `- -type:: …`, with any edge type an edge line can carry. */
export const isEdgeListLine = (line: string): boolean => /^\s*[-*+]\s+$/.test(edgeLine(line)?.prefix ?? '');
const HEADING = /^\s{0,3}(#{1,6})\s+\S/;
const FENCE = /^\s*(`{3,}|~{3,})/;
const OPEN_ELEMENT = /^\s*<([a-z][\w-]*)\b[^>]*>\s*$/;
const CLOSE_ELEMENT = /^\s*<\/([a-z][\w-]*)>\s*$/;

/** Whether a line reads as a typed edge line or a heading: what a summary may not contain. */
export const isEdgeOrHeadingLine = (line: string): boolean => isEdgeListLine(line) || HEADING.test(line);

/** Insert lines after 1-based line `after` (0 means at the top), keeping the file's final newline. */
export function insertLines(text: string, after: number, lines: readonly string[]): string {
  const all = text.split('\n');
  const hasFinal = text.endsWith('\n');
  if (hasFinal) all.pop();
  all.splice(after, 0, ...lines);
  return `${all.join('\n')}${hasFinal || !text ? '\n' : ''}`;
}

/**
 * Where one more edge line goes in a section whose heading is on line `start` and whose own body (child sections
 * excluded) ends on line `end`: after its last edge line outside code fences and elements, else after its leading
 * paragraph (with a blank line before the list), else right after the heading.
 */
export function edgeInsertion(text: string, start: number, end: number, edgeLine: string): { after: number; lines: string[] } {
  const lines = text.split('\n');
  let fence: string | null = null;
  let depth = 0;
  let lastEdge = 0;
  let paraStart = 0;
  let paraEnd = 0;
  let comment = false;
  for (let n = start + 1; n <= Math.min(end, lines.length); n++) {
    const line = lines[n - 1]!;
    const f = FENCE.exec(line);
    if (fence) {
      if (f && f[1]![0] === fence[0] && f[1]!.length >= fence.length) fence = null;
      continue;
    }
    if (f) {
      fence = f[1]!;
      continue;
    }
    // Edge lines inside an HTML comment, such as an evidence block, are not the section's edge list.
    if (comment) {
      if (line.includes('-->')) comment = false;
      continue;
    }
    if (/^\s*<!--/.test(line)) {
      comment = !line.slice(line.indexOf('<!--') + 4).includes('-->');
      if (paraStart && !paraEnd) paraEnd = n - 1;
      continue;
    }
    if (OPEN_ELEMENT.test(line)) depth++;
    else if (CLOSE_ELEMENT.test(line)) depth = Math.max(0, depth - 1);
    else if (depth === 0 && isEdgeListLine(line)) lastEdge = n;
    if (!paraStart && line.trim() && depth === 0 && !OPEN_ELEMENT.test(line)) paraStart = n;
    if (paraStart && !paraEnd && !line.trim()) paraEnd = n - 1;
  }
  if (lastEdge) return { after: lastEdge, lines: [edgeLine] };
  if (paraStart) {
    const pe = paraEnd || Math.min(end, lines.length);
    // The paragraph may run to the file's end, whose last split element is the empty string after the newline.
    let last = pe;
    while (last > paraStart && !lines[last - 1]!.trim()) last--;
    return { after: last, lines: ['', edgeLine] };
  }
  return { after: start, lines: ['', edgeLine] };
}

/** Append a block at the end of a file, separated from what is there by one blank line. */
export function appendBlock(text: string, block: string): string {
  const base = text.replace(/\s*$/, '');
  return `${base}${base ? '\n\n' : ''}${block.replace(/\s*$/, '')}\n`;
}

/**
 * A type's template note shaped into the body of a section at `depth`: frontmatter, the `#` title and the lead text
 * before the first heading dropped (the summary takes its place), edge lines dropped (the caller adds the filled
 * ones), headings demoted below the section and `{{title}}` filled. Empty when nothing is left.
 */
export function shapeTemplate(template: string, title: string, depth: number): string {
  let body = template.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  const lines = body.split(/\r?\n/);
  const first = lines.findIndex((l) => HEADING.test(l) && HEADING.exec(l)![1]!.length >= 2);
  if (first === -1) return '';
  let fence: string | null = null;
  const out: string[] = [];
  for (const line of lines.slice(first)) {
    const f = FENCE.exec(line);
    if (fence) {
      if (f && f[1]![0] === fence[0] && f[1]!.length >= fence.length) fence = null;
      out.push(line);
      continue;
    }
    if (f) fence = f[1]!;
    if (!fence && isEdgeListLine(line)) continue;
    const h = HEADING.exec(line);
    if (!fence && h) {
      const level = Math.min(6, h[1]!.length + depth - 1);
      out.push(`${'#'.repeat(level)}${line.trimStart().slice(h[1]!.length)}`);
      continue;
    }
    out.push(line);
  }
  body = out.join('\n').replaceAll('{{title}}', title);
  return body.replace(/\n{3,}/g, '\n\n').trim();
}

/** A new section: heading, summary as its leading paragraph, edge lines, then the body. */
export function sectionBlock(depth: number, title: string, summary: string, edgeLines: readonly string[], body: string): string {
  const parts = [`${'#'.repeat(depth)} ${title}`, summary.trim()];
  if (edgeLines.length) parts.push(edgeLines.join('\n'));
  if (body.trim()) parts.push(body.trim());
  return parts.join('\n\n');
}

/** The file a type's sections go in when none exists: the type in lower case, plural (`decisions`, `policies`). */
export function pluralFileStem(type: string): string {
  const t = type.toLowerCase();
  if (/[^aeiou]y$/.test(t)) return `${t.slice(0, -1)}ies`;
  if (/(s|x|ch|sh)$/.test(t)) return `${t}es`;
  return `${t}s`;
}

/** Whether `after` holds every line of `before` in the same order: the append-only guarantee. */
export function keepsEveryLine(before: string, after: string): boolean {
  const b = after.split('\n');
  let j = 0;
  for (const line of before.split('\n')) {
    while (j < b.length && b[j] !== line) j++;
    if (j === b.length) return false;
    j++;
  }
  return true;
}

/** The first and last lines of a section's evidence block; `tg record` and `tg link` write session edges only inside. */
export const EVIDENCE_BLOCK_OPEN = '<!-- tg:evidence';
export const EVIDENCE_BLOCK_CLOSE = '-->';
const EVIDENCE_OPEN_LINE = /^\s*<!--\s*tg:evidence\b/;

/** An evidence block holding the given edge lines, as a section's text carries it. */
export function evidenceBlock(edgeLines: readonly string[]): string {
  return [EVIDENCE_BLOCK_OPEN, ...edgeLines, EVIDENCE_BLOCK_CLOSE].join('\n');
}

/**
 * Where one more evidence line goes in a section (heading on line `start`, own body ending on line `end`): before
 * the close of its evidence block, else in a new block after its edge list or leading paragraph.
 */
// @tg: implements:: [[openspec:tg-sessions#Evidence writes]]
export function evidenceInsertion(text: string, start: number, end: number, edgeLine: string): { after: number; lines: string[] } {
  const lines = text.split('\n');
  const last = Math.min(end, lines.length);
  for (let n = start + 1; n <= last; n++) {
    if (!EVIDENCE_OPEN_LINE.test(lines[n - 1]!)) continue;
    // A block that closes on its own open line gets a new block instead; the multi-line form is what tg writes.
    if (lines[n - 1]!.includes('-->')) break;
    for (let m = n + 1; m <= last; m++) if (lines[m - 1]!.trim().startsWith('-->') || lines[m - 1]!.trimEnd().endsWith('-->')) return { after: m - 1, lines: [edgeLine] };
    break;
  }
  const at = edgeInsertion(text, start, end, edgeLine).after;
  const next = lines[at];
  return { after: at, lines: ['', EVIDENCE_BLOCK_OPEN, edgeLine, EVIDENCE_BLOCK_CLOSE, ...(next !== undefined && next.trim() ? [''] : [])] };
}
