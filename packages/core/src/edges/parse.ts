import type { StyledPart } from '../styling.js';
import { parseProps, PropsSyntaxError, type Props, type PropValue } from './props.js';
import { frontmatterClose, isDrawingText } from '../schema/frontmatter.js';

export type Sign = 1 | -1;

export interface ParsedEdge {
  /** Edge type with any sign prefix stripped. */
  type: string;
  sign: Sign;
  /** Link path as written, without `#subpath` or `|alias`. */
  target: string;
  subpath: string | null;
  alias: string | null;
  props: Props;
  /** Zero-based line number in the note. */
  line: number;
  /** Nearest preceding heading text, or null at top level. */
  heading: string | null;
  /** True for an edge read from a `<!-- tg:evidence` block. */
  evidence?: true;
  /** True for an edge read from a Markdown comment that opens with `@tg:`, which rendered Markdown does not show. */
  hidden?: true;
  /** True for an edge from a code annotation in a page that is a note too; its line counts from 1, as in code. */
  code?: true;
}

export interface Diagnostic {
  path: string | null;
  line: number;
  column: number;
  message: string;
  /** Stable finding code such as `edge-syntax` or a TGS diagnostic name; see `severityOf`. */
  code?: string;
  /** `message` as styled pieces, for colored output; absent for plain messages. Never serialized by the CLI. */
  messageParts?: StyledPart[];
}

export interface ParseResult {
  edges: ParsedEdge[];
  diagnostics: Diagnostic[];
}

export interface ParseOptions {
  /** Also turn plain links in prose into untyped `links_to` edges, as OKF consumers read them. */
  linkEdges?: boolean;
  /**
   * Also turn links in frontmatter property values into edges typed by the property name, so
   * `requirement: "[[Login]]"` reads as `requirement:: [[Login]]`. See `frontmatterEdges`.
   */
  frontmatterEdges?: boolean;
}

/** Edge type given to plain links when link edges are on. */
export const LINK_EDGE_TYPE = 'links_to';

/**
 * Characters of an edge type name on an edge line, as Dataview reads the key of a full-line inline field: letters,
 * digits, `_`, `-`, `/`, whitespace, and emoji (pictographs with their modifiers, joiners, variation selectors,
 * keycaps, flags and tags).
 */
const KEY_CHARS = '\\p{L}\\p{N}_\\-/\\s\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\p{Regional_Indicator}\\u200D\\uFE0F\\u20E3\\u{E0020}-\\u{E007F}';
// Anything but a letter, digit or `_` before the key (`**`, `> `, emoji) is markup and dropped, as Dataview drops it;
// so is a run of `*`, `~` or `` ` `` after it.
const EDGE_KEY = new RegExp('^[^\\p{L}\\p{N}_]*([' + KEY_CHARS + ']+)[_*~\\u0060]*$', 'u');
// List markers and blockquotes before an edge line, any number and in any order.
const LINE_PREFIX = /^\s*(?:(?:[-*+]|\d+[.)])\s+|>\s*)*/u;
// A task's checkbox: Dataview reads no full-line field in a task, and neither does tg.
const TASK_BOX = /^\[.?\]/u;

/** An edge line taken apart: the list or quote prefix, the sign, the edge type and the value after `::`. */
export interface EdgeLine {
  prefix: string;
  sign: '' | '+' | '-';
  type: string;
  value: string;
  /** Column where `value` starts. */
  valueStart: number;
}

/**
 * The edge line in `line`, or null: an optional list or quote prefix, an optional sign, then a key and `::`, where the
 * key is anything Dataview accepts as the key of a full-line inline field. The key is the text before the first `::`;
 * markup around it (`**knows**`, `_knows_`) and the whitespace before `::` are dropped, and the rest must be letters,
 * digits, `_`, `-`, `/`, spaces or emoji. A leading `-` or `+` is tg's sign; Dataview would drop it as markup.
 */
// @lat: [[edge-syntax#Edge type names]]
// @tg: implements:: [[openspec:edge-parsing#Edge type names on edge lines]]
export function edgeLine(line: string): EdgeLine | null {
  const prefix = LINE_PREFIX.exec(line)![0];
  const rest = line.slice(prefix.length);
  if (TASK_BOX.test(rest)) return null;
  const sep = rest.indexOf('::');
  if (sep < 0) return null;
  let key = rest.slice(0, sep).trim();
  const sign = key[0] === '-' || key[0] === '+' ? (key[0] as '-' | '+') : '';
  if (sign) key = key.slice(1);
  const m = EDGE_KEY.exec(key);
  const type = m?.[1]!.trim();
  if (!type) return null;
  const after = rest.slice(sep + 2);
  const value = after.trimStart();
  return { prefix, sign, type, value, valueStart: line.length - value.length };
}

/** True when an edge line can carry `name` as its type, so `name:: [[X]]` is an edge of that type. */
export function isEdgeTypeName(name: string): boolean {
  if (name !== name.trim() || /[\r\n]/.test(name)) return false;
  const l = edgeLine(`${name}:: x`);
  return l !== null && l.sign === '' && l.prefix === '' && l.type === name;
}
const LINK = /\[\[([^\]|#]*)(?:#([^\]|]*))?(?:\|([^\]]*))?\]\]/y;
// `[text](dest)` or `[text](<dest with spaces>)`, with an optional title.
const MD_LINK = /\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*(<[^>\n]*>|[^)\s]*)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/y;
const PROSE_LINK = /(!?)(?:\[\[([^\]|#\r\n]*)(?:#([^\]|\r\n]*))?(?:\|([^\]\r\n]*))?\]\]|\[((?:[^[\]\r\n]|\[[^\]\r\n]*\])*)\]\(\s*(<[^>\n]*>|[^)\s]*)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\))/g;
const INLINE_CODE = /(`+)(?!`)([\s\S]*?[^`])\1(?!`)/g;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
// A fence opens with three or more backticks or tildes, a backtick one with no backtick after them.
const FENCE = /^\s*(`{3,}(?=[^`]*$)|~{3,})(.*)$/;
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const COMMENT_OPEN = /^\s*<!--/;
/** The HTML comment whose edge lines tg reads: `<!-- tg:evidence`, which `lat check` and Markdown renderers ignore. */
export const EVIDENCE_OPEN = /^\s*<!--\s*tg:evidence\b/;
/** A comment tg reads as if its edge lines stood in the text. */
const HIDDEN_OPEN = /^ {0,3}<!--\s*@tg:/;

/**
 * Extract typed, signed edges from a note body.
 *
 * Recognized form: `[+-]?type:: [[Target]] {props}`, where `type` is any key Dataview accepts for a full-line
 * inline field ({@link edgeLine}); several comma-separated links share the type and props. Lines in fenced code or frontmatter are skipped.
 */
// @lat: [[edge-syntax#Inline edge form]]
// @tg: implements:: [[openspec:edge-parsing#Inline edge form]] {reviewed: "fp:15c924b04082"}
// @tg: implements:: [[openspec:edge-parsing#Edges in tg comments]]
// @tg: implements:: [[openspec:edge-parsing#Links in property values]] {reviewed: "fp:15c924b04082"}
// @tg: implements:: [[openspec:edge-parsing#Malformed property blocks]] {reviewed: "fp:15c924b04082"}
// @tg: implements:: [[openspec:edge-parsing#Markdown link targets]] {reviewed: "fp:15c924b04082"}
// @tg: implements:: [[openspec:edge-parsing#Non-edge text is ignored]] {reviewed: "fp:15c924b04082"}
// @tg: implements:: [[openspec:edge-parsing#Sign prefix]] {reviewed: "fp:15c924b04082"}
// @tg: implements:: [[openspec:edge-parsing#Source heading is recorded]] {reviewed: "fp:15c924b04082"}
// @tg: implements:: [[openspec:edge-parsing#Weight is independent of sign]] {reviewed: "fp:15c924b04082"}
export function parseEdges(text: string, path: string | null = null, options: ParseOptions = {}): ParseResult {
  const edges: ParsedEdge[] = [];
  const diagnostics: Diagnostic[] = [];
  const lines = text.split(/\r?\n/);

  let fence: string | null = null;
  let heading: string | null = null;
  let start = 0;
  // Inside an HTML comment: 'evidence' for a `<!-- tg:evidence` block and 'hidden' for a `<!-- @tg:` comment, whose
  // edge lines are read; 'other' otherwise.
  let comment: 'evidence' | 'hidden' | 'other' | null = null;

  // A drawing's text is drawn, not stated: nothing in it is an edge.
  if (isDrawingText(text)) return { edges, diagnostics: [] };

  // Skip YAML frontmatter.
  const fmClose = frontmatterClose(lines);
  if (fmClose > 0) start = fmClose + 1;

  for (let n = start; n < lines.length; n++) {
    const line = lines[n]!;

    const f = FENCE.exec(line);
    if (f) {
      // Only a run of the same character, at least as long and with nothing after it, closes: a longer fence can show a shorter one.
      if (fence === null) fence = f[1]!;
      else if (f[1]![0] === fence[0] && f[1]!.length >= fence.length && !f[2]!.trim()) fence = null;
      continue;
    }
    if (fence !== null) continue;

    // Links in HTML comments are ignored, as lat.md ignores them, except the edge lines of an evidence block or an `@tg:` comment.
    let body = line;
    if (comment === null && COMMENT_OPEN.test(line)) {
      const open = EVIDENCE_OPEN.test(line) ? EVIDENCE_OPEN : HIDDEN_OPEN.test(line) ? HIDDEN_OPEN : COMMENT_OPEN;
      comment = open === EVIDENCE_OPEN ? 'evidence' : open === HIDDEN_OPEN ? 'hidden' : 'other';
      body = line.replace(open, '');
    }
    if (comment !== null) {
      const close = body.indexOf('-->');
      const inside = close === -1 ? body : body.slice(0, close);
      const kind = comment;
      if (close !== -1) comment = null;
      if (kind === 'other') continue;
      const m = edgeLine(inside);
      const links = m ? scanLinks(m.value, path) : null;
      if (!m || !links || links.links.length === 0) continue;
      const value = m.value;
      let props: Props = {};
      const rest = value.slice(links.end).trimStart();
      if (rest.startsWith('{')) {
        try {
          props = parseProps(rest).props;
        } catch (err) {
          if (!(err instanceof PropsSyntaxError)) throw err;
          diagnostics.push({ path, line: n, column: line.indexOf(rest) + err.offset, message: `Malformed edge property block: ${err.message}`, code: 'edge-syntax' });
        }
      }
      for (const link of links.links) edges.push({ type: m.type, sign: m.sign === '-' ? -1 : 1, ...link, props: { ...props }, line: n, heading, ...(kind === 'evidence' ? { evidence: true as const } : { hidden: true as const }) });
      continue;
    }

    const h = HEADING.exec(line);
    if (h) {
      heading = h[2]!;
      continue;
    }

    const m = edgeLine(line);
    const links = m ? scanLinks(m.value, path) : null;
    if (!m || !links || links.links.length === 0) {
      if (options.linkEdges) edges.push(...proseLinks(line, path, n, heading));
      continue;
    }

    const { sign: signChar, type, value, valueStart } = m;

    let props: Props = {};
    let rest = value.slice(links.end).trimStart();
    if (rest.startsWith('{')) {
      const restOffset = value.length - rest.length;
      try {
        props = parseProps(rest).props;
      } catch (err) {
        if (!(err instanceof PropsSyntaxError)) throw err;
        diagnostics.push({
          path,
          line: n,
          column: valueStart + restOffset + err.offset,
          message: `Malformed edge property block: ${err.message}`,
          code: 'edge-syntax',
        });
      }
    }

    // @lat: [[edge-syntax#Sign]]
    const sign: Sign = signChar === '-' ? -1 : 1;
    for (const link of links.links) {
      edges.push({ type, sign, ...link, props: { ...props }, line: n, heading });
    }
  }

  return { edges, diagnostics };
}

type LinkParts = Pick<ParsedEdge, 'target' | 'subpath' | 'alias'>;

function scanLinks(value: string, path: string | null): {
  links: LinkParts[];
  end: number;
} {
  const links: LinkParts[] = [];
  let i = 0;
  for (;;) {
    while (value[i] === ' ' || value[i] === '\t') i++;
    LINK.lastIndex = i;
    MD_LINK.lastIndex = i;
    const m = LINK.exec(value);
    if (m) {
      const target = m[1]!.trim();
      if (target) links.push({ target, subpath: m[2]?.trim() || null, alias: m[3]?.trim() || null });
      i = LINK.lastIndex;
    } else {
      const md = MD_LINK.exec(value);
      if (!md) break;
      const link = markdownTarget(md[2]!, path);
      if (link) links.push({ ...link, alias: md[1]!.trim() || null });
      i = MD_LINK.lastIndex;
    }
    let j = i;
    while (value[j] === ' ' || value[j] === '\t') j++;
    if (value[j] !== ',') break;
    i = j + 1;
  }
  return { links, end: i };
}

/** Properties whose links never become edges: Obsidian's own and the note's type. */
export const FRONTMATTER_EDGE_SKIP: ReadonlySet<string> = new Set(['tags', 'aliases', 'cssclasses', 'type', 'types']);

/**
 * Edges for the links in a note's frontmatter: each property whose value is, or lists, a wikilink
 * or markdown link yields one edge per link, typed by the property name and recorded at line 0
 * with no heading. Values without links (text, numbers, `[[]]` placeholders) yield nothing, and
 * so do `tags`, `aliases`, `cssclasses`, `type` and `types`.
 *
 * A mapping in the value, or in its list, is an edge with properties: its `_` key, or failing that
 * the key named like the property, holds the target link or links, and every other key is an edge
 * property. A mapping with neither key is ordinary data and yields nothing. A target that holds no
 * link, and an edge property whose value is a mapping, are reported to `diagnostics` and skipped.
 */
// @lat: [[edge-syntax#Frontmatter edges]]
// @tg: implements:: [[openspec:edge-parsing#Frontmatter link edges]]
export function frontmatterEdges(frontmatter: Record<string, unknown> | null | undefined, path: string | null = null, diagnostics: Diagnostic[] = []): ParsedEdge[] {
  const edges: ParsedEdge[] = [];
  for (const [type, value] of Object.entries(frontmatter ?? {})) {
    if (FRONTMATTER_EDGE_SKIP.has(type)) continue;
    for (const v of Array.isArray(value) ? value.flat(Infinity) : [value]) {
      if (typeof v === 'string') {
        for (const link of scanLinks(v, path).links) edges.push({ type, sign: 1, ...link, props: {}, line: 0, heading: null });
      } else if (isMapping(v)) {
        edges.push(...frontmatterEdgeEntry(type, v, path, diagnostics));
      }
    }
  }
  return edges;
}

const isMapping = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date);

/** The edges of one frontmatter mapping such as `{works_at: "[[Acme]]", role: engineer}`, all sharing its properties. */
// @lat: [[edge-syntax#Frontmatter edges#Edge properties in frontmatter]]
// @tg: implements:: [[openspec:edge-parsing#Frontmatter edge properties]]
function frontmatterEdgeEntry(type: string, entry: Record<string, unknown>, path: string | null, diagnostics: Diagnostic[]): ParsedEdge[] {
  const report = (message: string) => diagnostics.push({ path, line: 0, column: 0, message, code: 'edge-syntax' });
  // `_` names the target even when a property shares the edge type's name.
  const targetKey = '_' in entry ? '_' : type in entry ? type : null;
  // Without one it is an ordinary structured property, such as a schema note's `edgeTypes`.
  if (targetKey === null) return [];
  const raw = entry[targetKey];
  const links = (Array.isArray(raw) ? raw.flat(Infinity) : [raw]).flatMap((t) => (typeof t === 'string' ? scanLinks(t, path).links : []));
  if (!links.length) {
    report(`Frontmatter edge '${type}' has no link in \`${targetKey}\`; it declares no edge`);
    return [];
  }
  const props: Props = {};
  for (const [key, value] of Object.entries(entry)) {
    if (key === targetKey || value === undefined) continue;
    const prop = propValue(value);
    if (prop === undefined) report(`Frontmatter edge '${type}' property '${key}' is a mapping; edge properties hold text, numbers, booleans and lists, so it is dropped`);
    else props[key] = prop;
  }
  return links.map((link) => ({ type, sign: 1 as Sign, ...link, props: { ...props }, line: 0, heading: null }));
}

/** A YAML value as an edge property value; undefined for mappings, which edge properties cannot hold. */
function propValue(v: unknown): PropValue | undefined {
  if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? String(v) : v.toISOString().replace(/T00:00:00\.000Z$/, '');
  if (Array.isArray(v)) {
    const out: PropValue[] = [];
    for (const item of v) {
      const p = propValue(item);
      if (p === undefined) return undefined;
      out.push(p);
    }
    return out;
  }
  return undefined;
}

/**
 * Normalize a markdown link destination to a vault path with `.md`: percent
 * escapes decoded, `#anchor` split off, `./` and `../` resolved against the
 * source note's folder, a leading `/` meaning the vault root. Null for URLs
 * with a scheme, pure anchors and links to files that are not notes.
 */
// @lat: [[edge-syntax#Markdown link targets]]
// @tg: implements:: [[openspec:edge-parsing#Markdown link targets]]
export function markdownTarget(dest: string, sourcePath: string | null): { target: string; subpath: string | null } | null {
  let raw = dest.trim();
  if (raw.startsWith('<') && raw.endsWith('>')) raw = raw.slice(1, -1).trim();
  if (!raw || SCHEME.test(raw)) return null;
  const hash = raw.indexOf('#');
  const pathPart = hash === -1 ? raw : raw.slice(0, hash);
  const anchor = hash === -1 ? null : raw.slice(hash + 1);
  if (!pathPart || pathPart.endsWith('/')) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathPart);
  } catch {
    decoded = pathPart;
  }
  const base = decoded.slice(decoded.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  if (dot > 0 && !['.md', '.mdx', '.adoc'].includes(base.slice(dot).toLowerCase())) return null;
  const segments: string[] = [];
  if (!decoded.startsWith('/') && sourcePath?.includes('/')) segments.push(...sourcePath.slice(0, sourcePath.lastIndexOf('/')).split('/'));
  for (const seg of decoded.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') segments.pop();
    else segments.push(seg);
  }
  if (!segments.length) return null;
  const target = segments.join('/');
  let sub: string | null = null;
  if (anchor) {
    try {
      sub = decodeURIComponent(anchor).trim() || null;
    } catch {
      sub = anchor.trim() || null;
    }
  }
  return { target: dot > 0 ? target : `${target}.md`, subpath: sub };
}

/** Plain wikilinks and markdown links to notes in a prose line, as untyped edges; images and code spans are skipped. */
// @lat: [[graph-model#Plain link edges]]
// @tg: implements:: [[openspec:graph-model#Plain link edges]]
function proseLinks(line: string, path: string | null, n: number, heading: string | null): ParsedEdge[] {
  const text = line.replace(INLINE_CODE, (c) => ' '.repeat(c.length));
  const out: ParsedEdge[] = [];
  for (const m of text.matchAll(PROSE_LINK)) {
    if (m[1]) continue;
    let link: LinkParts | null = null;
    if (m[5] === undefined) {
      const target = m[2]?.trim();
      if (target) link = { target, subpath: m[3]?.trim() || null, alias: m[4]?.trim() || null };
    } else {
      const t = markdownTarget(m[6]!, path);
      if (t) link = { ...t, alias: m[5].trim() || null };
    }
    if (link) out.push({ type: LINK_EDGE_TYPE, sign: 1, ...link, props: {}, line: n, heading });
  }
  return out;
}
