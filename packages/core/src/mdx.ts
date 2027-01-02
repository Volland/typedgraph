import { edgeLine, LINK_EDGE_TYPE, type Diagnostic, type ParsedEdge } from './edges/parse.js';
import { noteFormat } from './notes.js';
import { frontmatterClose } from './schema/frontmatter.js';

/** A tag at some offset: where it ends, its name, and whether it opens, closes or stands alone. */
interface Tag {
  end: number;
  name: string;
  kind: 'open' | 'close' | 'single';
  /** Its `id` attribute, when that is a plain string. */
  id: string | null;
}

/** A JSX element with an `id` that starts its line; lines are 1-based and inclusive. */
export interface MdxElement {
  id: string;
  name: string;
  startLine: number;
  endLine: number;
}

/** What an MDX page holds besides its Markdown. */
export interface MdxParts {
  /** The Markdown of the page without any comment, lines kept. */
  markdown: string;
  /** Line ranges of the `import` and `export` blocks, 1-based and inclusive. */
  esm: [number, number][];
  elements: MdxElement[];
}

const TAG_START = /<(\/?)\s*((?:[\p{L}_$][\p{L}\p{N}_$.:-]*)?)/uy;
const FENCE_OPEN = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)*(`{3,}(?=[^`]*$)|~{3,})/;
const ESM = /^(?:import|export)[ \t{*]/;
/** Start of a comment tg reads: an `@tg:` comment or the evidence block of `tg harvest`. */
const TG_COMMENT = /^\s*(?:@tg\b|tg:evidence\b)/;
/** A property block after a link, which MDX reads as an expression. */
const MASKED_PROPS = /(?:\]\]|\))\s*\{\s*(?:["']?[\p{L}_][\p{L}\p{N}_-]*["']?\s*:|\}|$)/u;

/** End of the string, template or comment that starts at `i`, or `i` when none does. */
function skipLiteral(text: string, i: number): number {
  const c = text[i];
  if (c === '/' && text[i + 1] === '*') {
    const end = text.indexOf('*/', i + 2);
    return end === -1 ? i : end + 2;
  }
  // `https://` in JSX text is no comment.
  if (c === '/' && text[i + 1] === '/' && text[i - 1] !== ':') {
    const end = text.indexOf('\n', i);
    return end === -1 ? text.length : end;
  }
  if (c === '"' || c === "'") {
    // An apostrophe in JSX text (`don't`) starts no string, and a string stays on its line.
    if (c === "'" && /[\p{L}\p{N}]/u.test(text[i - 1] ?? '')) return i;
    for (let j = i + 1; j < text.length && text[j] !== '\n'; j++) {
      if (text[j] === '\\') j++;
      else if (text[j] === c) return j + 1;
    }
    return i;
  }
  if (c === '`') {
    for (let j = i + 1; j < text.length; j++) {
      if (text[j] === '\\') j++;
      else if (text[j] === '`') return j + 1;
      else if (text[j] === '$' && text[j + 1] === '{') {
        const end = skipBraces(text, j + 1);
        if (end === -1) return i;
        j = end - 1;
      }
    }
  }
  return i;
}

/** Offset after the `}` that closes the `{` at `i`, or -1. */
function skipBraces(text: string, i: number): number {
  let depth = 0;
  for (let j = i; j < text.length; ) {
    const end = skipLiteral(text, j);
    if (end > j) {
      j = end;
      continue;
    }
    if (text[j] === '{') depth++;
    else if (text[j] === '}' && --depth === 0) return j + 1;
    j++;
  }
  return -1;
}

/** The JSX tag at `i`, over several lines when its attributes are, or null when the `<` starts none. */
function readTag(text: string, i: number): Tag | null {
  TAG_START.lastIndex = i;
  const m = TAG_START.exec(text);
  if (!m) return null;
  const name = m[2]!;
  let id: string | null = null;
  const attrs = TAG_START.lastIndex;
  const isId = (at: number) => /\sid\s*=\s*$/.test(text.slice(attrs, at));
  for (let j = TAG_START.lastIndex; j < text.length; ) {
    const c = text[j]!;
    if (c === '>') return { end: j + 1, name, kind: m[1] ? 'close' : 'open', id };
    // `<>` and `</>` have no name and take no attributes.
    if (!name) return null;
    if (c === '/' && text[j + 1] === '>') return { end: j + 2, name, kind: 'single', id };
    if (c === '{') {
      const from = j;
      j = skipBraces(text, j);
      if (j === -1) return null;
      if (isId(from)) id = /^\{\s*(["'`])([^"'`$\\\n]+)\1\s*\}$/.exec(text.slice(from, j))?.[2] ?? null;
    } else if (c === '"' || c === "'") {
      const from = j;
      j = text.indexOf(c, j + 1) + 1;
      if (j === 0) return null;
      if (isId(from)) id = text.slice(from + 1, j - 1).trim() || null;
    } else if (/[\s\p{L}\p{N}_$:.=-]/u.test(c)) j++;
    else return null;
  }
  return null;
}

/**
 * End of the ESM block that starts at `i`: the first blank line outside brackets, strings and comments. A block whose
 * brackets this light reader cannot balance ends at the first blank line, so it never swallows the page.
 */
function skipEsm(text: string, i: number): number {
  const blank = /\n[ \t\r]*(?=\n|$)/g;
  blank.lastIndex = i;
  const first = blank.exec(text)?.index ?? text.length;
  let depth = 0;
  for (let j = i; j < text.length; ) {
    const end = skipLiteral(text, j);
    if (end > j) {
      j = end;
      continue;
    }
    const c = text[j]!;
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (c === '\n' && depth <= 0 && /^\n[ \t\r]*(?:\n|$)/.test(text.slice(j, j + 200))) return j;
    j++;
  }
  return depth <= 0 ? text.length : first;
}

/**
 * An MDX file as the Markdown its readers see: `import` and `export` blocks, JSX tags and `{expressions}` are taken
 * out, the Markdown between tags stays, and an `@tg:` comment in the MDX form becomes the HTML comment
 * `<!-- @tg: … -->`, which MDX cannot hold. Escaped braces (`\{`) lose their backslash, as in the rendered page, so an edge line can carry
 * properties. Every line keeps its number; columns may move. Frontmatter, code and HTML comments stay as written.
 *
 * A light reader, not an MDX compiler: a tag or brace that nothing closes is kept as text. Not idempotent, so each
 * reader applies it once, to the text of the file.
 */
// @tg: implements:: [[openspec:tg-cli#MDX syntax in notes]] {confidence: partial}
// @tg: implements:: [[openspec:tg-cli#Edge properties and comments in MDX notes]] {confidence: partial}
export function mdxToMarkdown(text: string): string {
  return convert(text, null);
}

/** The parts of an MDX page an annotation can belong to, found by the same reader as its Markdown. */
export function mdxParts(text: string): MdxParts {
  const parts: MdxParts = { markdown: '', esm: [], elements: [] };
  parts.markdown = convert(text, parts);
  return parts;
}

function convert(text: string, parts: MdxParts | null): string {
  const lines = text.split('\n');
  const close = frontmatterClose(lines);
  const out: string[] = lines.slice(0, close + 1);
  const n = text.length;
  let i = out.reduce((sum, l) => sum + l.length + 1, 0);
  /** Open JSX elements, with the indentation of what they wrap. */
  const open: { name: string; indent: number | null; element: MdxElement | null }[] = [];
  let fence: string | null = null;
  let buf = '';
  /** Length of `buf` when the first tag or expression was taken out of the line, or -1. */
  let cut = -1;

  const flush = () => {
    let line = buf;
    if (cut !== -1) {
      line = line.trimEnd();
      // Text after a tag on its line is inline in MDX: it starts no heading and is no edge line.
      const heading = /^\s*(?=#{1,6}(?:\s|$))/.exec(line);
      if (heading && cut <= heading[0].length) line = `${heading[0]}\\${line.slice(heading[0].length)}`;
      const edge = edgeLine(line);
      const link = edge ? line.indexOf('[', edge.valueStart) : -1;
      if (link !== -1 && cut <= link) line = line.replace('::', ': :');
    }
    out.push(line);
    buf = '';
    cut = -1;
  };
  const drop = (from: number, to: number, instead = '') => {
    if (cut === -1) cut = buf.length;
    buf += instead;
    for (let j = text.indexOf('\n', from); j !== -1 && j < to; j = text.indexOf('\n', j + 1)) {
      flush();
      cut = 0;
    }
  };

  while (i < n) {
    // At the start of a line: `import` and `export` open a block where a paragraph could start.
    const prev = out[out.length - 1];
    if (fence === null && ESM.test(text.slice(i, i + 8)) && (out.length === close + 1 || !prev!.trim() || /^#{1,6}\s|-->\s*$/.test(prev!))) {
      const end = skipEsm(text, i);
      const from = out.length + 1;
      drop(i, end);
      parts?.esm.push([from, out.length + 1]);
      i = end;
    }
    let eol = text.indexOf('\n', i);
    if (eol === -1) eol = n;
    let line = text.slice(i, eol);
    const inside = open[open.length - 1];
    if (inside && line.trim()) {
      // MDX has no indented code, so what a tag wraps is read as if it stood at the margin.
      const indent = /^[ \t]*/.exec(line)![0].length;
      if (inside.indent === null && !line.startsWith('</', indent)) inside.indent = indent;
      const strip = Math.min(indent, inside.indent ?? 0);
      i += strip;
      line = line.slice(strip);
    }
    const f: string | undefined = fence === null ? FENCE_OPEN.exec(line)?.[1] : undefined;
    if (fence !== null || f) {
      if (f) fence = f;
      else if (new RegExp(`^[\\s>]*\\${fence![0]}{${fence!.length},}\\s*$`).test(line)) fence = null;
      out.push(line);
      i = eol + 1;
      continue;
    }

    while (i < n && text[i] !== '\n') {
      const c = text[i]!;
      if (c === '\\' && i + 1 < n && text[i + 1] !== '\n') {
        buf += text[i + 1] === '{' || text[i + 1] === '}' ? text[i + 1] : text.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (c === '`') {
        const run = /^`+/.exec(text.slice(i))![0];
        const rest = text.slice(i + run.length);
        const end = new RegExp(`(?<!\`)${run}(?!\`)|\\n[ \\t\\r]*\\n`).exec(rest);
        const stop = end && !end[0].startsWith('\n') ? i + run.length + end.index + run.length : i + run.length;
        for (const [k, part] of text.slice(i, stop).split('\n').entries()) {
          if (k > 0) flush();
          buf += part;
        }
        i = stop;
        continue;
      }
      if (c === '{') {
        const end = skipBraces(text, i);
        if (end !== -1) {
          const comment = /^\{\s*\/\*([\s\S]*?)\*\/\s*\}$/.exec(text.slice(i, end));
          if (!parts && comment && TG_COMMENT.test(comment[1]!)) {
            for (const [k, part] of `<!--${comment[1]!}-->`.split('\n').entries()) {
              if (k > 0) flush();
              buf += part;
            }
          } else drop(i, end);
          i = end;
          continue;
        }
      }
      if (c === '<') {
        const end = text.startsWith('<!--', i) ? text.indexOf('-->', i) : -1;
        if (end !== -1) {
          // Not MDX, but Docusaurus accepts HTML comments in its pages.
          if (parts) {
            drop(i, end + 3);
            i = end + 3;
            continue;
          }
          for (const [k, part] of text.slice(i, end + 3).split('\n').entries()) {
            if (k > 0) flush();
            buf += part;
          }
          i = end + 3;
          continue;
        }
        const tag = readTag(text, i);
        if (tag) {
          const line = out.length + 1;
          const starts = !text.slice(text.lastIndexOf('\n', i - 1) + 1, i).trim();
          const element = tag.id !== null && starts ? { id: tag.id, name: tag.name, startLine: line, endLine: line + (text.slice(i, tag.end).match(/\n/g)?.length ?? 0) } : null;
          if (element) parts?.elements.push(element);
          if (tag.kind === 'open') open.push({ name: tag.name, indent: null, element });
          else if (tag.kind === 'close') {
            const at = open.map((o) => o.name).lastIndexOf(tag.name);
            const closed = open[at]?.element;
            if (closed) closed.endLine = line;
            if (at !== -1) open.length = at;
          }
          drop(i, tag.end, tag.kind === 'single' ? ' ' : '');
          i = tag.end;
          continue;
        }
      }
      buf += c;
      i++;
    }
    flush();
    i++;
  }
  if (text.endsWith('\n') || out.length < lines.length) out.push('');
  return out.slice(0, lines.length).join('\n');
}

/** The text of a note as Markdown readers take it: MDX converted, everything else as written. */
export function noteMarkdown(path: string, text: string): string {
  return noteFormat(path) === 'mdx' ? mdxToMarkdown(text) : text;
}

/** Edge lines of an MDX note whose `{…}` is JavaScript to MDX: the edge is read, its properties are not. */
// @tg: implements:: [[openspec:tg-cli#Edge properties and comments in MDX notes]] {confidence: partial}
export function mdxPropsDiagnostics(path: string, text: string, markdown: string, edges: readonly ParsedEdge[]): Diagnostic[] {
  const lines = text.split(/\r?\n/);
  const read = markdown.split(/\r?\n/);
  // A block inside a comment is still there after the conversion, and is read.
  const masked = (n: number) => MASKED_PROPS.test(lines[n] ?? '') && !MASKED_PROPS.test(read[n] ?? '');
  const at = new Set(edges.filter((e) => e.type !== LINK_EDGE_TYPE && masked(e.line)).map((e) => e.line));
  return [...at].map((line) => ({ path, line, column: lines[line]!.search(MASKED_PROPS), code: 'mdx-edge-props', message: 'MDX reads `{…}` after an edge as JavaScript, so its properties are not read; write the braces as `\\{` and `\\}`' }));
}
